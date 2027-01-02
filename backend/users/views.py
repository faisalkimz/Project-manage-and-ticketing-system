from rest_framework import generics, permissions, status, filters, viewsets, serializers
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.decorators import action
from rest_framework.views import APIView
from rest_framework.exceptions import (
    AuthenticationFailed, PermissionDenied, ValidationError,
)
from rest_framework.response import Response
from django.db.models import Q
from rest_framework_simplejwt.views import TokenObtainPairView
from .serializers import (
    UserSerializer, DirectoryUserSerializer, RegisterSerializer,
    TeamInviteSerializer, TeamSerializer,
    UserUpdateSerializer, OAuthConnectionSerializer, UserSessionSerializer,
    TwoFactorTokenObtainPairSerializer, ApiTokenSerializer,
)
from .models import User, TeamInvite, Team, OAuthConnection, UserSession, ApiToken
from .directory import people_you_can_reach
from .permissions import is_admin, is_guest
from .utils import user_role_in
from .security import get_client_ip, ip_allowlist_allows
from django.conf import settings
from django.core.cache import cache
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode

# Role model removed, using CharField

SOCIAL_2FA_MAX_FAILURES = 5
SOCIAL_2FA_FAILURE_WINDOW = 15 * 60  # seconds


def _social_2fa_locked_response():
    response = Response(
        {'error': 'Too many invalid 2FA codes. Try again later.', 'code': '2fa_locked'},
        status=status.HTTP_429_TOO_MANY_REQUESTS,
    )
    response['Retry-After'] = str(SOCIAL_2FA_FAILURE_WINDOW)
    return response


class LoginView(TokenObtainPairView):
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()
    serializer_class = TwoFactorTokenObtainPairSerializer

    def post(self, request, *args, **kwargs):
        from django.utils import timezone
        import uuid
        username = request.data.get('username')
        user = User.objects.filter(username=username).first()

        # Check account lockout
        if user and user.account_locked_until:
            if user.account_locked_until > timezone.now():
                diff_minutes = max(1, int((user.account_locked_until - timezone.now()).total_seconds() / 60))
                return Response(
                    {"detail": f"Account is temporarily locked due to multiple failed login attempts. Please try again in {diff_minutes} minute(s)."},
                    status=status.HTTP_403_FORBIDDEN
                )
            else:
                user.account_locked_until = None
                user.failed_login_attempts = 0
                user.save(update_fields=['account_locked_until', 'failed_login_attempts'])

        # Enforce the same IP allowlists as social and token login.
        if user:
            client_ip = get_client_ip(request)
            if not ip_allowlist_allows(user, client_ip):
                return Response(
                    {"detail": f"Access denied: IP {client_ip} is not in your authorized IP whitelist."},
                    status=status.HTTP_403_FORBIDDEN
                )

        try:
            response = super().post(request, *args, **kwargs)
        except Exception as e:
            if user:
                user.failed_login_attempts += 1
                if user.failed_login_attempts >= 5:
                    user.account_locked_until = timezone.now() + timezone.timedelta(minutes=15)
                user.save(update_fields=['failed_login_attempts', 'account_locked_until'])
            codes = getattr(e, 'get_codes', None)
            code = codes() if callable(codes) else None
            if code in ('2fa_required', '2fa_invalid'):
                return Response(
                    {'detail': str(e.detail), 'code': code},
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            raise e

        if response.status_code == status.HTTP_200_OK and user:
            user.failed_login_attempts = 0
            user.account_locked_until = None

            client_ip = get_client_ip(request)
            ua = request.META.get('HTTP_USER_AGENT', 'Unknown Browser')
            user.last_login_ip = client_ip
            user.save(update_fields=['failed_login_attempts', 'account_locked_until', 'last_login_ip'])

            device_type = 'mobile' if any(m in ua for m in ['Mobile', 'Android', 'iPhone']) else 'desktop'
            UserSession.objects.create(
                user=user,
                session_key=str(uuid.uuid4())[:40],
                ip_address=client_ip,
                user_agent=ua,
                device_type=device_type,
                is_active=True
            )

        return response

class TeamViewSet(viewsets.ModelViewSet):
    queryset = Team.objects.all()
    serializer_class = TeamSerializer
    permission_classes = (permissions.IsAuthenticated,)

    def get_queryset(self):
        """Teams are internal to a company, never a global directory.

        A team is visible when the user is on it (lead or member) or, for
        accounts that belong to an enterprise, when the team belongs to that
        same enterprise. Teams created by unrelated accounts stay invisible.
        """
        from django.db.models import Q

        user = self.request.user
        scope = Q(members=user) | Q(lead=user)
        if user.enterprise_id:
            scope |= Q(enterprise_id=user.enterprise_id)
        return Team.objects.filter(scope).distinct()

    def _assert_not_guest(self):
        if is_guest(self.request.user):
            raise PermissionDenied('Guests are read-only.')

    def _assert_members_shareable(self, serializer):
        user = self.request.user
        if user.is_superuser:
            return
        members = serializer.validated_data.get('members')
        if members is None:
            return
        allowed = set(
            people_you_can_reach(user).values_list('id', flat=True)
        )
        if any(member.pk not in allowed for member in members):
            raise PermissionDenied(
                'You can only add people from your company to this team.'
            )

    def _can_manage_team(self, team):
        user = self.request.user
        if user.is_superuser or team.lead_id == user.id:
            return True
        if not (is_admin(user) or user_role_in(user, ('MANAGER', 'PROJECT_MANAGER'))):
            return False
        if user.enterprise_id:
            return team.enterprise_id == user.enterprise_id
        return not team.enterprise_id

    def _visible_members(self, team):
        """Team members the caller may see. Never crosses a company border."""
        user = self.request.user
        members = team.members.all()
        if not user.is_superuser and user.enterprise_id:
            members = members.filter(enterprise_id=user.enterprise_id)
        return members

    def perform_create(self, serializer):
        self._assert_not_guest()
        self._assert_members_shareable(serializer)
        # New teams are created inside the creator's company.
        team = serializer.save(lead=self.request.user, enterprise=self.request.user.enterprise)
        team.members.add(self.request.user)

    def perform_update(self, serializer):
        self._assert_not_guest()
        team = self.get_object()
        if not self._can_manage_team(team):
            raise PermissionDenied(
                'Only the team lead, a manager or an admin can change this team.'
            )
        self._assert_members_shareable(serializer)
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_not_guest()
        if not self._can_manage_team(instance):
            raise PermissionDenied(
                'Only the team lead, a manager or an admin can delete this team.'
            )
        instance.delete()

    @action(detail=True, methods=['get'])
    def activity(self, request, pk=None):
        from activity.models import AuditLog

        team = self.get_object()
        members = self._visible_members(team)
        logs = AuditLog.objects.filter(
            user__in=members,
        ).select_related('user').order_by('-timestamp')[:50]
        return Response([
            {
                'user': log.user.username if log.user else 'System',
                'action': log.action,
                'timestamp': log.timestamp,
                'details': log.details or {},
                'object': str(log.content_object) if log.content_object else '',
            }
            for log in logs
        ])

    @action(detail=True, methods=['get'])
    def workload(self, request, pk=None):
        team = self.get_object()
        from projects.models import Task, annotate_task_done
        from django.db.models import Count, Sum
        
        members = self._visible_members(team)
        distribution = []
        for member in members:
            tasks = Task.objects.filter(assigned_to=member)
            stats = tasks.aggregate(
                total_tasks=Count('id'),
                total_points=Sum('story_points'),
            )
            open_stats = annotate_task_done(tasks).filter(
                is_done_status=False
            ).aggregate(
                open_tasks=Count('id'),
                open_points=Sum('story_points'),
            )
            distribution.append({
                'user_id': member.id,
                'username': member.username,
                'total_tasks': stats['total_tasks'],
                'total_points': stats['total_points'] or 0,
                'open_tasks': open_stats['open_tasks'],
                'open_points': open_stats['open_points'] or 0,
            })
        
        return Response(distribution)

INVITE_ROLE_ALIASES = {
    'DEVELOPER': 'MEMBER',
    'PROJECT_MANAGER': 'MANAGER',
}


def _normalise_invite_role(value):
    role = str(value or 'EMPLOYEE').strip().upper()
    role = INVITE_ROLE_ALIASES.get(role, role)
    valid = {choice[0] for choice in User.ROLE_CHOICES}
    return role if role in valid else None


class TeamInviteViewSet(viewsets.ModelViewSet):
    queryset = TeamInvite.objects.all()
    serializer_class = TeamInviteSerializer
    permission_classes = (permissions.IsAuthenticated,)

    def _assert_can_invite(self, role_name):
        user = self.request.user
        if is_guest(user):
            raise PermissionDenied('Guests cannot send invitations.')
        role = _normalise_invite_role(role_name)
        if role is None:
            raise ValidationError({'role_name': 'Choose a valid role.'})
        if role in ('ADMIN', 'MANAGER') and not (user.is_superuser or is_admin(user)):
            raise PermissionDenied('Only an admin can invite an admin or manager.')
        return role

    def _assert_can_manage(self, invite):
        user = self.request.user
        if user.is_superuser or invite.invited_by_id == user.id:
            return
        if is_admin(user) or user_role_in(user, ('MANAGER', 'PROJECT_MANAGER')):
            same_company = (
                invite.invited_by.enterprise_id == user.enterprise_id
                if user.enterprise_id else invite.invited_by.enterprise_id is None
            )
            if same_company:
                return
        raise PermissionDenied(
            'You can only change invitations you sent or your company manages.'
        )

    def perform_create(self, serializer):
        role_name = self._assert_can_invite(
            self.request.data.get('role_name', 'EMPLOYEE')
        )
        email = serializer.validated_data.get('email')
        # Do not send a second pending invite to the same address.
        if TeamInvite.objects.filter(email=email, status='PENDING').exists():
            raise serializers.ValidationError(
                {'email': 'A pending invitation already exists for this email.'}
            )
        import uuid
        # Token is read-only on the serializer, so generate it here.
        invite = serializer.save(invited_by=self.request.user, role=role_name, token=str(uuid.uuid4()))

        # Send invitation email
        join_link = f"{settings.FRONTEND_URL}/invite/accept?token={invite.token}"
        try:
            send_mail(
                subject='Invitation to Join Mbabali PMS',
                message=f'You have been invited to join Mbabali PMS.\n\nRole: {role_name}\n\nClick the link to join:\n{join_link}',
                from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@kimz-pms.local'),
                recipient_list=[invite.email],
                fail_silently=False
            )
        except Exception as exc:
            invite.delete()
            raise serializers.ValidationError(
                {'detail': f'Could not send the invitation email: {exc}'}
            )

    def perform_update(self, serializer):
        self._assert_can_manage(self.get_object())
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_manage(instance)
        instance.delete()

    def get_queryset(self):
        user = self.request.user
        invites = TeamInvite.objects.filter(status='PENDING')
        if user.enterprise_id:
            return invites.filter(invited_by__enterprise_id=user.enterprise_id)
        return invites.filter(invited_by=user)

class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()
    serializer_class = RegisterSerializer

    def get(self, request, *args, **kwargs):
        """
        Allow GET requests to provide information about the registration endpoint.
        """
        return Response({
            "message": "Registration endpoint. Send a POST request with username, email, and password to register.",
            "fields": ["username", "email", "password", "role", "token (optional)"]
        }, status=status.HTTP_200_OK)

class StartOrganisationView(generics.GenericAPIView):
    """Make a fresh account the admin of its own new company.

    Signup never takes a role from the client, so a new account starts as an
    EMPLOYEE. Onboarding then calls this endpoint once to create the company
    and make its founder the ADMIN. An account that already belongs to a
    company cannot use this path, so it never grants rights over existing data.
    """
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        from django.db import transaction
        from django.db.models import Q
        from django.utils.text import slugify
        from projects.models import Project
        from .models import Enterprise, Workspace

        user = request.user
        if is_guest(user):
            raise PermissionDenied('Guests cannot create an organisation.')
        name = str(request.data.get('name') or '').strip()
        if not name:
            raise ValidationError({'name': 'Enter a workspace name.'})
        if len(name) > 120:
            raise ValidationError({'name': 'Keep the workspace name under 120 characters.'})

        with transaction.atomic():
            locked = User.objects.select_for_update().get(pk=user.pk)
            if locked.enterprise_id is not None:
                return Response(
                    {'error': 'Your account already belongs to a company.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            # Only a fresh account can start a company. Existing company-less
            # teams, projects and workspaces stay outside the new company, so
            # promoting their owner would hide or strand that work.
            has_old_work = (
                Workspace.objects.filter(
                    Q(owner=locked) | Q(members=locked), enterprise__isnull=True,
                ).exists()
                or Team.objects.filter(
                    Q(lead=locked) | Q(members=locked), enterprise__isnull=True,
                ).exists()
                or Project.all_objects.filter(
                    Q(created_by=locked) | Q(members=locked),
                ).filter(
                    Q(team__isnull=True) | Q(team__enterprise__isnull=True),
                ).exists()
            )
            if has_old_work:
                return Response(
                    {
                        'error': (
                            'This account already has teams, projects or workspaces '
                            'outside a company. It cannot start a new company.'
                        ),
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            base = slugify(name) or 'org'
            email_domain = (
                locked.email.rsplit('@', 1)[-1].strip().lower()
                if '@' in (locked.email or '') else ''
            )
            candidates = [email_domain, f'{base}-{locked.id}']
            domain = next(
                (
                    candidate for candidate in candidates
                    if candidate
                    and not Enterprise.objects.filter(domain__iexact=candidate).exists()
                ),
                None,
            )
            if domain is None:
                domain = f'{base}-{locked.id}.local'

            enterprise = Enterprise.objects.create(name=name, domain=domain)
            if user_role_in(locked, ('EMPLOYEE', 'MEMBER')):
                locked.role = 'ADMIN'
            locked.enterprise = enterprise
            locked.save(update_fields=['role', 'enterprise'])

            workspace = Workspace.objects.filter(
                owner=locked, name=name,
            ).order_by('id').first()
            if workspace is None:
                workspace = Workspace.objects.create(
                    name=name, slug=f'{base}-{locked.id}-{enterprise.id}',
                    owner=locked, enterprise=enterprise,
                )
                workspace.members.add(locked)

        request.user.role = locked.role
        request.user.enterprise = enterprise
        return Response(
            {
                'role': locked.role,
                'enterprise': {
                    'id': enterprise.id,
                    'name': enterprise.name,
                    'domain': enterprise.domain,
                },
                'workspace': {'id': workspace.id, 'name': workspace.name},
            },
            status=status.HTTP_201_CREATED,
        )


class UserProfileView(generics.RetrieveUpdateAPIView):
    permission_classes = (permissions.IsAuthenticated,)
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    def update(self, request, *args, **kwargs):
        # Profile editing must not become a self-promotion path.
        if {'role', 'is_active'} & set(request.data) and not request.user.is_superuser:
            raise PermissionDenied(
                'Your role and active status can only be changed by an administrator.'
            )
        return super().update(request, *args, **kwargs)

    def get_serializer_class(self):
        if self.request.method in ['PUT', 'PATCH']:
            return UserUpdateSerializer
        return UserSerializer

    def get_object(self):
        return self.request.user

class UserListView(generics.ListAPIView):
    queryset = User.objects.all()
    serializer_class = DirectoryUserSerializer
    permission_classes = (permissions.IsAuthenticated,)
    filter_backends = [filters.SearchFilter]
    search_fields = ['username', 'email', 'first_name', 'last_name']

    def get_queryset(self):
        """People directory never crosses company boundaries."""
        return people_you_can_reach(self.request.user).filter(is_active=True)

class UserDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Account management for the owner and company admins only.

    A user may read and edit their own profile. Changing somebody else's role,
    active status or existence requires an ADMIN in the same company (or a
    superuser). Admins never reach across company boundaries, and the last
    active admin cannot be demoted, deactivated or deleted.
    """

    queryset = User.objects.all()
    permission_classes = (permissions.IsAuthenticated,)

    def get_queryset(self):
        user = self.request.user
        if user.is_superuser:
            return User.objects.all()
        if is_admin(user):
            if user.enterprise_id:
                return User.objects.filter(
                    Q(enterprise_id=user.enterprise_id) | Q(id=user.id)
                ).distinct()
            return User.objects.filter(
                Q(enterprise__isnull=True) | Q(id=user.id)
            ).distinct()
        return User.objects.filter(id=user.id)

    def get_serializer_class(self):
        if self.request.method in ['PUT', 'PATCH']:
            return UserUpdateSerializer
        return UserSerializer

    def _assert_can_manage(self, target):
        actor = self.request.user
        if target.id == actor.id:
            return
        if not is_admin(actor):
            raise PermissionDenied('Only administrators can manage other accounts.')
        if actor.enterprise_id and target.enterprise_id != actor.enterprise_id:
            raise PermissionDenied('You can only manage accounts in your company.')
        if not actor.enterprise_id and target.enterprise_id:
            raise PermissionDenied('You can only manage accounts in your company.')

    def _assert_role_is_valid(self, data):
        if 'role' not in data:
            return
        valid = {choice[0] for choice in User.ROLE_CHOICES}
        if data['role'] not in valid:
            raise ValidationError({'role': f"Role must be one of {sorted(valid)}."})

    def _assert_admin_remains(self, target, role, is_active):
        """Refuse a change that would leave a company without an active admin."""
        if target.role != 'ADMIN' or (role == 'ADMIN' and is_active):
            return
        peers = User.objects.filter(role='ADMIN', is_active=True).exclude(id=target.id)
        if target.enterprise_id:
            peers = peers.filter(enterprise_id=target.enterprise_id)
        else:
            peers = peers.filter(enterprise__isnull=True)
        if not peers.exists():
            raise ValidationError(
                {'role': 'At least one active admin must remain in the company.'}
            )

    def update(self, request, *args, **kwargs):
        target = self.get_object()
        self._assert_can_manage(target)
        if target.id == request.user.id and not request.user.is_superuser:
            if 'role' in request.data or 'is_active' in request.data:
                raise PermissionDenied('You cannot change your own role or active status.')
        self._assert_role_is_valid(request.data)
        self._assert_admin_remains(
            target,
            request.data.get('role', target.role),
            request.data.get('is_active', target.is_active),
        )
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        target = self.get_object()
        if target.id == request.user.id:
            raise PermissionDenied('You cannot delete your own account.')
        self._assert_can_manage(target)
        self._assert_admin_remains(target, 'DELETED', False)
        return super().destroy(request, *args, **kwargs)

class ChangePasswordView(generics.UpdateAPIView):
    permission_classes = (permissions.IsAuthenticated,)

    def update(self, request, *args, **kwargs):
        user = self.request.user
        old_password = request.data.get("old_password")
        new_password = request.data.get("new_password")
        
        if not user.check_password(old_password):
            return Response({"old_password": ["Wrong password."]}, status=status.HTTP_400_BAD_REQUEST)
        if not new_password:
            return Response({"new_password": ["Enter a new password."]}, status=status.HTTP_400_BAD_REQUEST)
        from django.contrib.auth import password_validation
        from django.core.exceptions import ValidationError as DjangoValidationError
        try:
            password_validation.validate_password(new_password, user)
        except DjangoValidationError as exc:
            messages = list(exc.messages) if getattr(exc, 'messages', None) else [str(exc)]
            return Response({"new_password": messages}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(new_password)
        user.save()
        return Response({"status": "password set"}, status=status.HTTP_200_OK)

MAX_API_TOKENS_PER_USER = 20


class ApiTokenViewSet(viewsets.ModelViewSet):
    """A user creates, lists and revokes only their own API keys."""

    serializer_class = ApiTokenSerializer
    permission_classes = (permissions.IsAuthenticated,)
    http_method_names = ['get', 'post', 'delete', 'head', 'options']

    def get_queryset(self):
        return ApiToken.objects.filter(user=self.request.user)

    def create(self, request, *args, **kwargs):
        if is_guest(request.user):
            raise PermissionDenied('Guests cannot create API tokens.')
        name = str(request.data.get('name') or '').strip()
        if not name:
            raise ValidationError({'name': 'Enter a name for this token.'})
        if len(name) > 100:
            raise ValidationError({'name': 'Keep the name under 100 characters.'})
        active = ApiToken.objects.filter(user=request.user).count()
        if active >= MAX_API_TOKENS_PER_USER:
            raise ValidationError({
                'name': f'You can keep {MAX_API_TOKENS_PER_USER} tokens. Revoke one first.',
            })
        token = ApiToken.issue(request.user, name)
        return Response(
            ApiTokenSerializer(token).data, status=status.HTTP_201_CREATED,
        )


class OAuthConnectionsView(generics.GenericAPIView):
    permission_classes = (permissions.IsAuthenticated,)
    serializer_class = OAuthConnectionSerializer

    def get(self, request):
        connections = OAuthConnection.objects.filter(user=request.user)
        return Response(OAuthConnectionSerializer(connections, many=True).data)

    def post(self, request):
        provider = request.data.get('provider')
        if not provider:
            return Response({'error': 'provider is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        provider_user_id = request.data.get('provider_user_id', f"{provider}_{request.user.id}")
        access_token = request.data.get('access_token', 'token_demo_mode')
        scopes = request.data.get('scopes', 'read,write')

        connection, created = OAuthConnection.objects.update_or_create(
            user=request.user,
            provider=provider.lower(),
            defaults={
                'provider_user_id': provider_user_id,
                'access_token': access_token,
                'scopes': scopes
            }
        )
        return Response(OAuthConnectionSerializer(connection).data, status=status.HTTP_200_OK)

    def delete(self, request):
        provider = request.query_params.get('provider') or request.data.get('provider')
        if not provider:
            return Response({'error': 'provider is required'}, status=status.HTTP_400_BAD_REQUEST)
        deleted_count, _ = OAuthConnection.objects.filter(user=request.user, provider=provider.lower()).delete()
        return Response({'message': f'{provider} disconnected', 'deleted': deleted_count > 0})


class TwoFactorSetupView(generics.GenericAPIView):
    """Generates a TOTP secret and QR code for the authenticated user."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        import qrcode
        import io
        import base64

        user = request.user
        # A live 2FA secret must not be replaced or shown again without proof
        # of the password. Disable 2FA with the password first.
        if user.is_2fa_enabled:
            return Response(
                {'error': 'Two-factor authentication is already enabled. Disable it before setting up again.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # Generate new secret if not already set or requested
        if not user.otp_secret or request.query_params.get('regenerate') == 'true':
            user.generate_otp_secret()

        uri = user.get_totp_uri()
        img = qrcode.make(uri)
        buf = io.BytesIO()
        img.save(buf, format='PNG')
        qr_base64 = base64.b64encode(buf.getvalue()).decode('utf-8')

        return Response({
            'otp_secret': user.otp_secret,
            'totp_uri': uri,
            'qr_code': f"data:image/png;base64,{qr_base64}",
            'is_2fa_enabled': user.is_2fa_enabled
        })


class TwoFactorVerifyView(generics.GenericAPIView):
    """Verifies a 6-digit TOTP token to enable 2FA on the account."""
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        token = request.data.get('token')
        if not token:
            return Response({'error': 'Verification token is required'}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        if user.verify_otp(str(token).strip()):
            user.is_2fa_enabled = True
            user.save(update_fields=['is_2fa_enabled'])
            return Response({
                'message': 'Two-factor authentication successfully enabled!',
                'is_2fa_enabled': True
            })
        return Response({'error': 'Invalid 6-digit verification code. Please check your authenticator app.'}, status=status.HTTP_400_BAD_REQUEST)


class TwoFactorDisableView(generics.GenericAPIView):
    """Disables 2FA on the user's account after verifying current password."""
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        password = request.data.get('password')
        user = request.user
        if not user.check_password(password):
            return Response({'error': 'Incorrect password'}, status=status.HTTP_400_BAD_REQUEST)

        user.is_2fa_enabled = False
        user.otp_secret = None
        user.save(update_fields=['is_2fa_enabled', 'otp_secret'])
        return Response({
            'message': 'Two-factor authentication has been disabled.',
            'is_2fa_enabled': False
        })


class WorkspaceViewSet(viewsets.ModelViewSet):
    permission_classes = (permissions.IsAuthenticated,)

    def get_serializer_class(self):
        from .serializers import WorkspaceSerializer
        return WorkspaceSerializer

    def get_queryset(self):
        from .models import Workspace
        from django.db.models import Q
        user = self.request.user
        company_filter = Q(enterprise=user.enterprise) if user.enterprise_id else Q(enterprise__isnull=True)
        queryset = (
            Workspace.objects.filter(company_filter)
            .filter(Q(owner=user) | Q(members=user))
            .select_related('owner')
            .prefetch_related('members')
            .distinct()
            .order_by('name')
        )
        if self.action == 'list':
            include_archived = self.request.query_params.get('include_archived') in ('1', 'true', 'True')
            if not include_archived:
                queryset = queryset.filter(is_archived=False)
        return queryset

    def _can_manage(self, workspace):
        user = self.request.user
        return user.is_superuser or workspace.owner_id == user.id

    def _assert_members_shareable(self, serializer):
        """A workspace may only add people the owner can reach."""
        from users.directory import people_you_can_reach

        members = serializer.validated_data.get('members')
        if members is None:
            return
        allowed = set(
            people_you_can_reach(self.request.user).values_list('id', flat=True)
        )
        if any(member.pk not in allowed for member in members):
            raise PermissionDenied(
                'You can only add people from your company to this workspace.'
            )

    def perform_create(self, serializer):
        self._assert_members_shareable(serializer)
        ws = serializer.save(
            owner=self.request.user, enterprise=self.request.user.enterprise,
        )
        ws.members.add(self.request.user)

    def perform_update(self, serializer):
        workspace = self.get_object()
        if not self._can_manage(workspace):
            raise PermissionDenied('Only the workspace owner can change this workspace.')
        self._assert_members_shareable(serializer)
        workspace = serializer.save()
        # The owner always keeps access to their own workspace.
        if not workspace.members.filter(pk=workspace.owner_id).exists():
            workspace.members.add(workspace.owner)

    def perform_destroy(self, instance):
        if not self._can_manage(instance):
            raise PermissionDenied('Only the workspace owner can delete this workspace.')
        instance.delete()

    @action(detail=True, methods=['post'])
    def archive(self, request, pk=None):
        from django.utils import timezone

        workspace = self.get_object()
        if not self._can_manage(workspace):
            raise PermissionDenied('Only the workspace owner can archive this workspace.')
        if not workspace.is_archived:
            workspace.is_archived = True
            workspace.archived_at = timezone.now()
            workspace.save(update_fields=['is_archived', 'archived_at'])
        return Response(self.get_serializer(workspace).data)

    @action(detail=True, methods=['post'])
    def restore(self, request, pk=None):
        workspace = self.get_object()
        if not self._can_manage(workspace):
            raise PermissionDenied('Only the workspace owner can restore this workspace.')
        if workspace.is_archived:
            workspace.is_archived = False
            workspace.archived_at = None
            workspace.save(update_fields=['is_archived', 'archived_at'])
        return Response(self.get_serializer(workspace).data)


class WorkspaceExportView(APIView):
    """Download one JSON file with the workspace records the caller can read."""

    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        import json
        from django.http import HttpResponse
        from django.utils import timezone
        from activity.models import AuditLog
        from .workspace_export import build_workspace_export

        payload = build_workspace_export(request.user)
        body = json.dumps(payload, ensure_ascii=False, indent=2)
        filename = f'workspace-export-{timezone.now().date().isoformat()}.json'
        AuditLog.objects.create(
            user=request.user,
            action='EXPORT_WORKSPACE',
            details={'counts': payload['counts']},
        )
        response = HttpResponse(body, content_type='application/json')
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response


class WorkspaceImportView(APIView):
    """Import a workspace export JSON into the caller's company as new records."""

    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request):
        from activity.models import AuditLog
        from .workspace_import import WorkspaceImportError, import_workspace

        if is_guest(request.user):
            raise PermissionDenied('Guests cannot import workspace data.')
        if isinstance(request.data, list) or not isinstance(request.data, dict):
            return Response(
                {'error': 'Upload a workspace export JSON object.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            result = import_workspace(request.user, request.data)
        except WorkspaceImportError as exc:
            return Response({'error': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        AuditLog.objects.create(
            user=request.user,
            action='IMPORT_WORKSPACE',
            details={'created': result['created'], 'skipped': result['skipped']},
        )
        return Response(result, status=status.HTTP_201_CREATED)


class UserSessionView(generics.GenericAPIView):
    """List active sessions and allow revoking individual sessions or all others."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        from .serializers import UserSessionSerializer
        sessions = UserSession.objects.filter(user=request.user, is_active=True).order_by('-last_activity')
        return Response(UserSessionSerializer(sessions, many=True).data)

    def delete(self, request):
        """Revoke a specific session by id, or all others if id='others'."""
        session_id = request.query_params.get('id')
        if session_id == 'others':
            UserSession.objects.filter(user=request.user, is_active=True).exclude(
                session_key=request.query_params.get('current', '')
            ).update(is_active=False)
            return Response({'message': 'All other sessions revoked.'})
        elif session_id:
            UserSession.objects.filter(user=request.user, id=session_id).update(is_active=False)
            return Response({'message': 'Session revoked.'})
        return Response({'error': 'Provide ?id=<session_id> or ?id=others'}, status=status.HTTP_400_BAD_REQUEST)


class SecuritySettingsView(generics.GenericAPIView):
    """Get/update user security settings: IP whitelist, enforce toggle."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        from django.utils import timezone
        user = request.user
        locked = bool(user.account_locked_until and user.account_locked_until > timezone.now())
        lock_until = user.account_locked_until.isoformat() if locked else None
        client_ip = get_client_ip(request)
        return Response({
            'ip_whitelist': user.ip_whitelist,
            'enforce_ip_whitelist': user.enforce_ip_whitelist,
            'failed_login_attempts': user.failed_login_attempts,
            'account_locked': locked,
            'account_locked_until': lock_until,
            'last_login_ip': user.last_login_ip,
            'current_ip': client_ip,
        })

    def patch(self, request):
        user = request.user
        if 'ip_whitelist' in request.data:
            user.ip_whitelist = request.data['ip_whitelist']
        if 'enforce_ip_whitelist' in request.data:
            user.enforce_ip_whitelist = bool(request.data['enforce_ip_whitelist'])
        user.save(update_fields=['ip_whitelist', 'enforce_ip_whitelist'])
        return Response({'message': 'Security settings updated.', 'ip_whitelist': user.ip_whitelist, 'enforce_ip_whitelist': user.enforce_ip_whitelist})

    def post(self, request):
        """Admin-only: unlock a user account."""
        from django.utils import timezone
        user = request.user
        if request.data.get('action') == 'unlock':
            user.failed_login_attempts = 0
            user.account_locked_until = None
            user.save(update_fields=['failed_login_attempts', 'account_locked_until'])
            return Response({'message': 'Account unlocked.'})
        return Response({'error': 'Unknown action.'}, status=status.HTTP_400_BAD_REQUEST)


class SendTestEmailView(generics.GenericAPIView):
    """Send a test email to the authenticated user so delivery can be verified."""
    permission_classes = (permissions.IsAuthenticated,)

    def check_permissions(self, request):
        super().check_permissions(request)
        from .permissions import is_admin
        if not is_admin(request.user):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('Only administrators can send test emails.')

    def post(self, request):
        from django.core.mail import send_mail
        from django.conf import settings
        recipient = request.user.email
        if not recipient:
            return Response({'error': 'Your account has no email address.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            send_mail(
                subject='Kimz PMS — Test Email',
                message='This is a test email from Kimz PMS. If you received it, email delivery is working.',
                from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@kimz-pms.local'),
                recipient_list=[recipient],
                fail_silently=False,
            )
            return Response({'message': f'Test email sent to {recipient}.'})
        except Exception as exc:
            return Response({'error': f'Failed to send test email: {exc}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class PasswordResetRequestView(generics.GenericAPIView):
    """Request a password reset email (DRF, JSON, no CSRF)."""
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()

    def post(self, request):
        from django.contrib.auth.forms import PasswordResetForm
        email = (request.data.get('email') or '').strip()
        if not email:
            return Response({'error': 'Email is required.'}, status=status.HTTP_400_BAD_REQUEST)
        form = PasswordResetForm({'email': email})
        if not form.is_valid():
            # Don't leak which emails exist.
            return Response({'message': 'If an account exists for that email, a reset link has been sent.'})
        form.save(
            request=request,
            use_https=request.is_secure(),
            from_email=getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@kimz-pms.local'),
            email_template_name='registration/kimz_password_reset_email.html',
            extra_email_context={'frontend_url': getattr(settings, 'FRONTEND_URL', 'http://localhost:5173')},
        )
        return Response({'message': 'If an account exists for that email, a reset link has been sent.'})


class PasswordResetConfirmView(generics.GenericAPIView):
    """Validate a reset token (GET) or set the new password (POST)."""
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()

    def _get_user(self, uidb64):
        try:
            uid = force_str(urlsafe_base64_decode(uidb64))
            return get_user_model().objects.get(pk=uid)
        except (ValueError, TypeError, UnicodeDecodeError, OverflowError, get_user_model().DoesNotExist):
            return None

    def get(self, request, uidb64, token):
        user = self._get_user(uidb64)
        if user is None or not default_token_generator.check_token(user, token):
            return Response({'valid': False, 'error': 'Invalid or expired token.'}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'valid': True})

    def post(self, request, uidb64, token):
        user = self._get_user(uidb64)
        if user is None or not default_token_generator.check_token(user, token):
            return Response({'error': 'Invalid or expired token.'}, status=status.HTTP_400_BAD_REQUEST)
        new_password = request.data.get('new_password') or request.data.get('new_password1')
        confirm = request.data.get('confirm') or request.data.get('new_password2') or new_password
        if not new_password or new_password != confirm:
            return Response({'error': 'Passwords do not match.'}, status=status.HTTP_400_BAD_REQUEST)
        from django.contrib.auth import password_validation
        from django.core.exceptions import ValidationError as DjangoValidationError
        try:
            password_validation.validate_password(new_password, user)
        except DjangoValidationError as exc:
            errors = list(exc.messages) if getattr(exc, 'messages', None) else [str(exc)]
            return Response({'error': ' '.join(errors)}, status=status.HTTP_400_BAD_REQUEST)
        user.set_password(new_password)
        user.save()
        return Response({'message': 'Password has been reset successfully.'})


class EmailStatusView(generics.GenericAPIView):
    """Report whether email delivery is configured for production use."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        from django.conf import settings
        issues = list(getattr(settings, 'EMAIL_CONFIG_ISSUES', []))
        return Response({
            'backend': getattr(settings, 'EMAIL_BACKEND', ''),
            'configured': bool(getattr(settings, 'EMAIL_CONFIGURED', False)),
            'debug': bool(getattr(settings, 'DEBUG', False)),
            'issues': issues,
            'from_email': getattr(settings, 'DEFAULT_FROM_EMAIL', ''),
        })


class InviteAcceptView(generics.GenericAPIView):
    """Public: validate an invite token and return invite details so the register form can pre-fill."""
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()

    def get(self, request):
        token = request.query_params.get('token')
        if not token:
            return Response({'error': 'Token required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            invite = TeamInvite.objects.get(token=token, status='PENDING')
        except TeamInvite.DoesNotExist:
            return Response({'error': 'Invalid or expired invite token.'}, status=status.HTTP_404_NOT_FOUND)
        return Response({
            'email': invite.email,
            'role': invite.role,
            'invited_by': invite.invited_by.username if invite.invited_by else '',
            'token': str(invite.token),
        })

    def post(self, request):
        """Mark invite as accepted (called after successful registration)."""
        token = request.data.get('token')
        if not token:
            return Response({'error': 'Token required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            invite = TeamInvite.objects.get(token=token, status='PENDING')
            invite.status = 'ACCEPTED'
            invite.save(update_fields=['status'])
            return Response({'message': 'Invite accepted.'})
        except TeamInvite.DoesNotExist:
            return Response({'error': 'Invalid or already used token.'}, status=status.HTTP_404_NOT_FOUND)


class EnterpriseSettingsView(generics.GenericAPIView):
    """Get/update the Enterprise branding & settings for the authenticated user's org."""
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        from .models import Enterprise, Team
        user = request.user
        if not user.enterprise:
            return Response({'detail': 'No enterprise linked to your account.'}, status=status.HTTP_404_NOT_FOUND)
        e = user.enterprise
        logo_url = request.build_absolute_uri(e.logo.url) if e.logo else None
        data = {
            'id': e.id,
            'name': e.name,
            'domain': e.domain,
            'logo': logo_url,
            'primary_color': e.primary_color,
            'secondary_color': e.secondary_color,
            'custom_domain': e.custom_domain,
            'sso_enabled': e.sso_enabled,
            'sso_provider': e.sso_provider,
            'sso_metadata': e.sso_metadata or {},
            'user_count': User.objects.filter(enterprise=e).count(),
            'team_count': Team.objects.filter(enterprise=e).count(),
            'scim_endpoint': request.build_absolute_uri('/api/users/scim/v2/Users'),
        }
        # SSO metadata can hold a client secret, so members do not see it.
        if not is_admin(user):
            data.pop('sso_metadata', None)
        return Response(data)

    def patch(self, request):
        from .models import Enterprise
        import json
        user = request.user
        if not user.enterprise:
            return Response({'detail': 'No enterprise linked.'}, status=status.HTTP_404_NOT_FOUND)
        if not is_admin(user):
            raise PermissionDenied('Only an admin can change company settings.')
        e = user.enterprise
        for field in ['name', 'domain', 'primary_color', 'secondary_color', 'custom_domain', 'sso_provider']:
            if field in request.data:
                setattr(e, field, request.data[field])
        if 'sso_enabled' in request.data:
            val = request.data['sso_enabled']
            e.sso_enabled = val if isinstance(val, bool) else str(val).lower() in ('true', '1', 'yes')
        if 'sso_metadata' in request.data:
            meta = request.data['sso_metadata']
            if isinstance(meta, str):
                try:
                    meta = json.loads(meta) if meta.strip() else {}
                except ValueError:
                    meta = {'raw': meta}
            if isinstance(meta, dict):
                e.sso_metadata = meta
        if 'logo' in request.FILES:
            e.logo = request.FILES['logo']
        e.save()
        logo_url = request.build_absolute_uri(e.logo.url) if e.logo else None
        return Response({
            'message': 'Enterprise settings updated.',
            'logo': logo_url,
            'primary_color': e.primary_color,
            'secondary_color': e.secondary_color,
            'sso_metadata': e.sso_metadata or {},
        })


class SocialLoginView(generics.GenericAPIView):
    """
    Accepts a provider + access_token (from a client-side OAuth flow like Google One-Tap),
    validates the token, and returns JWT credentials for the matched or newly-created user.
    Supported providers: google, github, gitlab, slack.
    """
    permission_classes = (permissions.AllowAny,)
    authentication_classes = ()

    def post(self, request):
        from rest_framework_simplejwt.tokens import RefreshToken
        import requests as http_req

        provider = request.data.get('provider', '').lower()
        access_token = request.data.get('access_token', '')

        if not provider or not access_token:
            return Response({'error': 'provider and access_token are required.'}, status=status.HTTP_400_BAD_REQUEST)

        # --- Fetch user info from provider ---
        email, provider_user_id, username_hint = None, None, ''

        try:
            if provider == 'google':
                r = http_req.get(
                    'https://www.googleapis.com/oauth2/v3/userinfo',
                    headers={'Authorization': f'Bearer {access_token}'}, timeout=10
                )
                r.raise_for_status()
                data = r.json()
                if data.get('email_verified') is not True:
                    return Response(
                        {'error': 'The Google account email is not verified.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                email = data.get('email')
                provider_user_id = data.get('sub')
                username_hint = (data.get('name') or email or '').replace(' ', '_')[:30]

            elif provider == 'github':
                r = http_req.get(
                    'https://api.github.com/user',
                    headers={'Authorization': f'token {access_token}', 'Accept': 'application/vnd.github+json'}, timeout=10
                )
                r.raise_for_status()
                data = r.json()
                provider_user_id = str(data.get('id'))
                username_hint = data.get('login', '')
                # Only a verified primary email may match or create an account.
                re = http_req.get('https://api.github.com/user/emails', headers={'Authorization': f'token {access_token}'}, timeout=10)
                emails = re.json() if re.ok else []
                primary = next((
                    e['email'] for e in emails
                    if isinstance(e, dict) and e.get('primary') and e.get('verified')
                ), None)
                if not primary:
                    return Response(
                        {'error': 'The GitHub account has no verified primary email.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                email = primary

            elif provider == 'gitlab':
                r = http_req.get(
                    'https://gitlab.com/api/v4/user',
                    headers={'Authorization': f'Bearer {access_token}'}, timeout=10
                )
                r.raise_for_status()
                data = r.json()
                if not (data.get('confirmed_at') or data.get('email_verified') is True):
                    return Response(
                        {'error': 'The GitLab account email is not verified.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                email = data.get('email')
                provider_user_id = str(data.get('id'))
                username_hint = data.get('username', '')

            elif provider == 'slack':
                r = http_req.get(
                    'https://slack.com/api/openid.connect.userInfo',
                    headers={'Authorization': f'Bearer {access_token}'}, timeout=10
                )
                r.raise_for_status()
                data = r.json()
                if data.get('email_verified') is not True:
                    return Response(
                        {'error': 'The Slack account email is not verified.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                email = data.get('email')
                provider_user_id = data.get('sub')
                username_hint = (data.get('name') or '').replace(' ', '_')[:30]

            else:
                return Response({'error': f'Unsupported provider: {provider}'}, status=status.HTTP_400_BAD_REQUEST)

        except Exception as exc:
            return Response({'error': f'Failed to verify token with {provider}: {str(exc)}'}, status=status.HTTP_401_UNAUTHORIZED)

        if not email or not provider_user_id:
            return Response({'error': 'Could not retrieve email from provider.'}, status=status.HTTP_400_BAD_REQUEST)

        # --- Find or create user ---
        user = User.objects.filter(email=email).first()
        created = False
        if not user:
            base_username = username_hint or email.split('@')[0]
            username = base_username
            suffix = 1
            while User.objects.filter(username=username).exists():
                username = f'{base_username}{suffix}'
                suffix += 1
            import secrets
            user = User.objects.create_user(
                username=username,
                email=email,
                password=secrets.token_urlsafe(32)
            )
            created = True

        # A deactivated account must not receive tokens just because it still
        # has a working provider session.
        if not user.is_active:
            return Response(
                {'error': 'This account has been deactivated.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Enforce the same IP allowlists as password login and the API
        # middleware before any tokens or provider credentials are stored.
        client_ip = get_client_ip(request)
        if not ip_allowlist_allows(user, client_ip):
            return Response(
                {'error': 'Access denied from this IP address.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        # 2FA-enabled accounts must prove possession before any tokens exist.
        if user.is_2fa_enabled:
            cache_key = f'social-login-2fa-failures:{user.pk}'
            failures = cache.get(cache_key, 0)
            if failures >= SOCIAL_2FA_MAX_FAILURES:
                return _social_2fa_locked_response()

            code = (
                request.data.get('otp')
                or request.data.get('totp_code')
                or request.data.get('otp_token')
            )
            if not code:
                return Response(
                    {'error': 'A 2FA code is required for this account.', 'code': '2fa_required'},
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            if not user.verify_otp(str(code).strip()):
                failures += 1
                cache.set(cache_key, failures, SOCIAL_2FA_FAILURE_WINDOW)
                if failures >= SOCIAL_2FA_MAX_FAILURES:
                    return _social_2fa_locked_response()
                return Response(
                    {'error': 'Invalid 2FA code.', 'code': '2fa_invalid'},
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            cache.delete(cache_key)

        # Save/update OAuth connection
        OAuthConnection.objects.update_or_create(
            user=user, provider=provider,
            defaults={'provider_user_id': provider_user_id, 'access_token': access_token, 'scopes': 'openid email profile'}
        )

        # Issue JWT
        refresh = RefreshToken.for_user(user)
        return Response({
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'created': created,
            'user': {'id': user.id, 'username': user.username, 'email': user.email},
        }, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class SubscriptionPlanView(generics.GenericAPIView):
    """List available subscription plans and get/update the enterprise's active plan."""
    permission_classes = (permissions.IsAuthenticated,)

    def _ensure_default_plans(self):
        from .models import SubscriptionPlan
        if not SubscriptionPlan.objects.exists():
            SubscriptionPlan.objects.bulk_create([
                SubscriptionPlan(
                    name='FREE', price_monthly=0, max_users=10, max_storage_gb=5,
                    features={'ai_enabled': False, 'sso': False, 'custom_domain': False}
                ),
                SubscriptionPlan(
                    name='PRO', price_monthly=12.50, max_users=100, max_storage_gb=100,
                    features={'ai_enabled': True, 'sso': False, 'custom_domain': True}
                ),
                SubscriptionPlan(
                    name='ENTERPRISE', price_monthly=29.00, max_users=1000, max_storage_gb=1000,
                    features={'ai_enabled': True, 'sso': True, 'custom_domain': True}
                ),
            ])
        return SubscriptionPlan.objects.all().order_by('price_monthly')

    def get(self, request):
        from .models import EnterpriseSubscription
        plans = self._ensure_default_plans()
        plans_data = [
            {
                'id': p.id,
                'name': p.name,
                'price_monthly': float(p.price_monthly),
                'max_users': p.max_users,
                'max_storage_gb': p.max_storage_gb,
                'features': p.features,
            }
            for p in plans
        ]
        current_sub = None
        if request.user.enterprise:
            sub = EnterpriseSubscription.objects.filter(enterprise=request.user.enterprise).select_related('plan').first()
            if sub and sub.plan:
                current_sub = {
                    'plan_id': sub.plan.id,
                    'plan_name': sub.plan.name,
                    'price_monthly': float(sub.plan.price_monthly),
                    'is_active': sub.is_active,
                    'billing_email': sub.billing_email,
                    'start_date': sub.start_date,
                }
        return Response({'plans': plans_data, 'current_subscription': current_sub})

    def post(self, request):
        from .models import SubscriptionPlan, EnterpriseSubscription
        if not is_admin(request.user):
            raise PermissionDenied('Only an administrator can change the billing plan.')
        if not request.user.enterprise:
            return Response({'detail': 'No enterprise linked to your account.'}, status=status.HTTP_404_NOT_FOUND)
        plan_id = request.data.get('plan_id')
        try:
            plan = SubscriptionPlan.objects.get(id=plan_id)
        except SubscriptionPlan.DoesNotExist:
            return Response({'error': 'Plan not found.'}, status=status.HTTP_404_NOT_FOUND)
        sub, _ = EnterpriseSubscription.objects.update_or_create(
            enterprise=request.user.enterprise,
            defaults={
                'plan': plan,
                'is_active': True,
                'billing_email': request.data.get('billing_email') or request.user.email or 'billing@kimz-pms.local',
            }
        )
        return Response({
            'plan_id': plan.id,
            'plan_name': plan.name,
            'price_monthly': float(plan.price_monthly),
            'is_active': sub.is_active,
            'billing_email': sub.billing_email,
            'start_date': sub.start_date,
        })


