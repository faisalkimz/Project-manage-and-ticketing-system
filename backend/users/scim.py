from django.db.models import Q

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import permissions, status

from .models import User
from .permissions import is_admin


def _user_to_scim(user):
    return {
        "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
        "id": str(user.id),
        "userName": user.username,
        "name": {
            "givenName": user.first_name or "",
            "familyName": user.last_name or "",
        },
        "emails": [{"value": user.email, "primary": True}],
        "active": user.is_active,
        "title": user.job_title or "",
    }


def _visible_users(user):
    """Users visible to this admin within their own company (or all for superusers)."""
    if getattr(user, "is_superuser", False):
        return User.objects.all()
    if user.enterprise_id:
        return User.objects.filter(enterprise_id=user.enterprise_id)
    return User.objects.filter(enterprise__isnull=True)


def _get_scoped_user(user, pk):
    try:
        return _visible_users(user).get(pk=pk)
    except User.DoesNotExist:
        return None


class SCIMUsersView(APIView):
    """SCIM 2.0 Users provisioning endpoint (List & Create)."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        if not is_admin(request.user):
            return Response({'detail': 'Admin role required'}, status=status.HTTP_403_FORBIDDEN)
        users = _visible_users(request.user).order_by('id')
        resources = [_user_to_scim(u) for u in users]
        return Response({
            "schemas": ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
            "totalResults": len(resources),
            "Resources": resources,
        })

    def post(self, request):
        if not is_admin(request.user):
            return Response({'detail': 'Admin role required'}, status=status.HTTP_403_FORBIDDEN)
        username = request.data.get('userName')
        if not username:
            return Response({'detail': 'userName is required'}, status=status.HTTP_400_BAD_REQUEST)

        # Never let a company admin hijack or overwrite a user in another company.
        existing = User.objects.filter(username=username).first()
        if existing is not None and not _visible_users(request.user).filter(pk=existing.pk).exists():
            return Response({'detail': 'userName already exists in another company.'}, status=status.HTTP_409_CONFLICT)

        emails = request.data.get('emails') or []
        email = emails[0].get('value') if emails and isinstance(emails[0], dict) else f"{username}@example.com"
        name = request.data.get('name') or {}

        if existing is not None:
            # Re-provision within the same company scope.
            existing.email = email or existing.email
            existing.first_name = name.get('givenName', existing.first_name)
            existing.last_name = name.get('familyName', existing.last_name)
            if 'active' in request.data:
                existing.is_active = bool(request.data.get('active'))
            existing.save()
            return Response(_user_to_scim(existing), status=status.HTTP_200_OK)

        user = User.objects.create(
            username=username,
            email=email,
            first_name=name.get('givenName', ''),
            last_name=name.get('familyName', ''),
            is_active=request.data.get('active', True),
            role='MEMBER',
            bio='',
            otp_secret='',
            enterprise=request.user.enterprise,
        )
        return Response(_user_to_scim(user), status=status.HTTP_201_CREATED)


class SCIMUserDetailView(APIView):
    """SCIM 2.0 User detail endpoint (GET, PATCH, DELETE)."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        if not is_admin(request.user):
            return Response({'detail': 'Admin role required'}, status=status.HTTP_403_FORBIDDEN)
        user = _get_scoped_user(request.user, pk)
        if user is None:
            return Response({'detail': 'Not found'}, status=status.HTTP_404_NOT_FOUND)
        return Response(_user_to_scim(user))

    def patch(self, request, pk):
        if not is_admin(request.user):
            return Response({'detail': 'Admin role required'}, status=status.HTTP_403_FORBIDDEN)
        user = _get_scoped_user(request.user, pk)
        if user is None:
            return Response({'detail': 'Not found'}, status=status.HTTP_404_NOT_FOUND)
        if 'active' in request.data:
            user.is_active = bool(request.data['active'])
        if 'title' in request.data:
            user.job_title = request.data['title']
        user.save()
        return Response(_user_to_scim(user))

    def delete(self, request, pk):
        if not is_admin(request.user):
            return Response({'detail': 'Admin role required'}, status=status.HTTP_403_FORBIDDEN)
        user = _get_scoped_user(request.user, pk)
        if user is None:
            return Response({'detail': 'Not found'}, status=status.HTTP_404_NOT_FOUND)
        # Prevent deactivating the last active admin in the company.
        if user.role == 'ADMIN' and user.is_active:
            peers = User.objects.filter(role='ADMIN', is_active=True).exclude(id=user.id)
            if user.enterprise_id:
                peers = peers.filter(enterprise_id=user.enterprise_id)
            else:
                peers = peers.filter(enterprise__isnull=True)
            if not peers.exists():
                return Response({'detail': 'At least one active admin must remain in the company.'}, status=status.HTTP_400_BAD_REQUEST)
        user.is_active = False
        user.save(update_fields=['is_active'])
        return Response(status=status.HTTP_204_NO_CONTENT)
