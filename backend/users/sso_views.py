"""Real OIDC/OAuth2 single sign-on login for company accounts.

The flow uses the authorization code grant:
1. Start builds the identity provider URL and stores a one-time state value.
2. Callback validates state, exchanges the code, reads the email from userinfo,
   matches an active user in the company, and redirects to the web app with a
   one-time login code.
3. Exchange swaps that one-time code for JWT access and refresh tokens.
"""
import secrets
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponseRedirect
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Enterprise, User
from .security import get_client_ip, ip_allowlist_allows

SSO_STATE_TTL = 600
SSO_LOGIN_CODE_TTL = 120


def _redirect_error(message):
    return HttpResponseRedirect(
        f"{settings.FRONTEND_URL}/login?{urlencode({'sso_error': message})}"
    )


def _endpoints(enterprise, request):
    """Resolve provider endpoints and client credentials from company settings."""
    meta = enterprise.sso_metadata if isinstance(enterprise.sso_metadata, dict) else {}
    provider = (enterprise.sso_provider or '').upper()
    client_id = str(meta.get('client_id') or '').strip()
    client_secret = str(meta.get('client_secret') or '').strip()
    issuer = str(meta.get('issuer') or '').rstrip('/')
    authorize_url = str(meta.get('authorize_url') or '').strip()
    token_url = str(meta.get('token_url') or '').strip()
    userinfo_url = str(meta.get('userinfo_url') or '').strip()

    if provider == 'GOOGLE':
        base = 'https://accounts.google.com/o/oauth2/v2/auth'
        authorize_url = authorize_url or base
        token_url = token_url or 'https://oauth2.googleapis.com/token'
        userinfo_url = userinfo_url or 'https://openidconnect.googleapis.com/v1/userinfo'
    elif provider == 'AZURE':
        tenant = str(meta.get('tenant_id') or '').strip()
        if not tenant and issuer:
            parts = [part for part in issuer.split('/') if part]
            if 'microsoftonline.com' in issuer and len(parts) >= 3:
                tenant = parts[1] if parts[0] == 'https:' else parts[0]
        if not tenant and not (authorize_url and token_url and userinfo_url):
            return None, 'Azure SSO needs a tenant_id or full endpoint URLs in SSO metadata.'
        base = f'https://login.microsoftonline.com/{tenant}/oauth2/v2.0' if tenant else ''
        if base:
            authorize_url = authorize_url or f'{base}/authorize'
            token_url = token_url or f'{base}/token'
            userinfo_url = userinfo_url or 'https://graph.microsoft.com/oidc/userinfo'
    elif provider == 'OKTA':
        if issuer:
            authorize_url = authorize_url or f'{issuer}/v1/authorize'
            token_url = token_url or f'{issuer}/v1/token'
            userinfo_url = userinfo_url or f'{issuer}/v1/userinfo'

    if not client_id or not authorize_url or not token_url or not userinfo_url:
        return None, (
            'SSO is not fully configured. Add client_id, client_secret, issuer or '
            'authorize_url/token_url/userinfo_url to the SSO metadata.'
        )

    redirect_uri = str(meta.get('redirect_uri') or '').strip()
    if not redirect_uri:
        redirect_uri = request.build_absolute_uri('/api/users/sso/callback/')

    return {
        'provider': provider,
        'client_id': client_id,
        'client_secret': client_secret,
        'authorize_url': authorize_url,
        'token_url': token_url,
        'userinfo_url': userinfo_url,
        'redirect_uri': redirect_uri,
        'scope': str(meta.get('scope') or 'openid email profile').strip(),
    }, None


def _find_enterprise(identifier):
    identifier = (identifier or '').strip().lower()
    if not identifier:
        return None
    domain = identifier.rsplit('@', 1)[1] if '@' in identifier else identifier
    domain = domain.strip()
    if not domain:
        return None
    enterprise = Enterprise.objects.filter(domain__iexact=domain).first()
    if enterprise is None:
        enterprise = Enterprise.objects.filter(custom_domain__iexact=domain).first()
    return enterprise


class SsoStartView(APIView):
    """Return the identity provider authorization URL for a company email/domain."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def get(self, request):
        identifier = request.query_params.get('email') or request.query_params.get('domain') or ''
        enterprise = _find_enterprise(identifier)
        if enterprise is None or not enterprise.sso_enabled:
            return Response(
                {'error': 'Single sign-on is not enabled for this company domain.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        endpoints, error = _endpoints(enterprise, request)
        if error:
            return Response({'error': error}, status=status.HTTP_400_BAD_REQUEST)

        state = secrets.token_urlsafe(32)
        nonce = secrets.token_urlsafe(16)
        cache.set(
            f'sso:state:{state}',
            {
                'enterprise_id': enterprise.id,
                'redirect_uri': endpoints['redirect_uri'],
                'nonce': nonce,
            },
            SSO_STATE_TTL,
        )
        params = {
            'client_id': endpoints['client_id'],
            'redirect_uri': endpoints['redirect_uri'],
            'response_type': 'code',
            'scope': endpoints['scope'],
            'state': state,
            'nonce': nonce,
        }
        separator = '&' if '?' in endpoints['authorize_url'] else '?'
        return Response({
            'authorize_url': endpoints['authorize_url'] + separator + urlencode(params),
        })


class SsoCallbackView(APIView):
    """Handle the identity provider redirect, then hand a one-time code to the app."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def get(self, request):
        if request.query_params.get('error'):
            return _redirect_error('Sign-in was cancelled or refused by the identity provider.')
        code = request.query_params.get('code') or ''
        state = request.query_params.get('state') or ''
        if not code or not state:
            return _redirect_error('The SSO response is missing a code or state value.')

        state_key = f'sso:state:{state}'
        payload = cache.get(state_key)
        cache.delete(state_key)
        if not payload:
            return _redirect_error('SSO sign-in expired or was already used. Try again.')

        enterprise = Enterprise.objects.filter(
            pk=payload.get('enterprise_id'), sso_enabled=True,
        ).first()
        if enterprise is None:
            return _redirect_error('Single sign-on is not enabled for this company.')
        endpoints, error = _endpoints(enterprise, request)
        if error:
            return _redirect_error(error)
        endpoints['redirect_uri'] = payload.get('redirect_uri') or endpoints['redirect_uri']

        try:
            token_response = requests.post(
                endpoints['token_url'],
                data={
                    'grant_type': 'authorization_code',
                    'code': code,
                    'redirect_uri': endpoints['redirect_uri'],
                    'client_id': endpoints['client_id'],
                    'client_secret': endpoints['client_secret'],
                },
                timeout=10,
            )
            token_response.raise_for_status()
            access_token = token_response.json().get('access_token')
            if not access_token:
                return _redirect_error('The identity provider did not return an access token.')
            userinfo_response = requests.get(
                endpoints['userinfo_url'],
                headers={'Authorization': f'Bearer {access_token}'},
                timeout=10,
            )
            userinfo_response.raise_for_status()
            info = userinfo_response.json()
        except Exception:
            return _redirect_error('Could not complete sign-in with the identity provider.')

        email = str(info.get('email') or info.get('preferred_username') or '').strip()
        if '@' not in email:
            return _redirect_error('The identity provider did not return an email address.')

        user = User.objects.filter(email__iexact=email, enterprise=enterprise).first()
        if user is None:
            return _redirect_error('No account in this company matches that email address.')
        if not user.is_active:
            return _redirect_error('This account has been deactivated.')
        if not ip_allowlist_allows(user, get_client_ip(request)):
            return _redirect_error('Access denied from this IP address.')
        if user.is_2fa_enabled:
            return _redirect_error(
                'This account uses two-factor authentication. Log in with your password and code.'
            )

        login_code = secrets.token_urlsafe(32)
        cache.set(f'sso:login:{login_code}', {'user_id': user.id}, SSO_LOGIN_CODE_TTL)
        return HttpResponseRedirect(
            f"{settings.FRONTEND_URL}/sso/callback?{urlencode({'code': login_code})}"
        )


class SsoExchangeView(APIView):
    """Swap the one-time SSO login code for JWT tokens."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    def post(self, request):
        code = str(request.data.get('code') or '').strip()
        if not code:
            return Response({'error': 'A login code is required.'}, status=status.HTTP_400_BAD_REQUEST)
        key = f'sso:login:{code}'
        payload = cache.get(key)
        cache.delete(key)
        if not payload:
            return Response(
                {'error': 'This SSO login code expired or was already used.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user = User.objects.filter(pk=payload.get('user_id'), is_active=True).select_related('enterprise').first()
        if user is None or not user.enterprise_id or not user.enterprise.sso_enabled:
            return Response(
                {'error': 'SSO is not enabled for this account.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        refresh = RefreshToken.for_user(user)
        return Response({
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'user': {'id': user.id, 'username': user.username, 'email': user.email},
        })
