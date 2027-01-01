from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from .models import User, TeamInvite, Team, OAuthConnection, UserSession
from projects.models import Project, done_status_values
from django.core.exceptions import ValidationError

class UserSerializer(serializers.ModelSerializer):
    role = serializers.CharField()
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'role', 'permissions', 'profile_image',
            'bio', 'is_active', 'department', 'job_title', 'email_notifications',
            'push_notifications', 'digest_enabled', 'task_updates_only',
            'is_2fa_enabled', 'enforce_ip_whitelist', 'ip_whitelist',
            'failed_login_attempts', 'account_locked_until', 'last_login_ip'
        ]
        read_only_fields = ['failed_login_attempts', 'account_locked_until', 'last_login_ip']

    def get_permissions(self, obj):
        if obj.role == 'ADMIN':
            return ['all_access']
        if obj.role == 'MANAGER':
            return ['manage_projects', 'manage_team']
        return ['view_assigned']

class DirectoryUserSerializer(serializers.ModelSerializer):
    """Public teammate row. Never exposes security settings or login history."""

    role = serializers.CharField()
    permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'role', 'permissions', 'profile_image',
            'bio', 'is_active', 'department', 'job_title',
        ]

    def get_permissions(self, obj):
        if obj.role == 'ADMIN':
            return ['all_access']
        if obj.role == 'MANAGER':
            return ['manage_projects', 'manage_team']
        return ['view_assigned']


class TwoFactorTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Issue tokens only after the account's TOTP code checks out."""

    def validate(self, attrs):
        try:
            data = super().validate(attrs)
        except AuthenticationFailed:
            raise AuthenticationFailed('Username or password is incorrect.', code='no_active_account')
        if not self.user.is_2fa_enabled:
            return data

        payload = getattr(self, 'initial_data', {}) or {}
        code = (
            payload.get('otp')
            or payload.get('totp_code')
            or payload.get('otp_token')
        )
        if not code:
            raise AuthenticationFailed(
                'A 2FA code is required for this account.', code='2fa_required'
            )
        if not self.user.verify_otp(str(code).strip()):
            raise AuthenticationFailed('Invalid 2FA code.', code='2fa_invalid')
        return data


class UserUpdateSerializer(serializers.ModelSerializer):
    role = serializers.CharField(required=False)

    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'role', 'is_active', 'profile_image', 'bio', 'department', 'job_title', 'email_notifications', 'push_notifications', 'digest_enabled', 'task_updates_only']
        read_only_fields = ['username', 'email']

    def update(self, instance, validated_data):
        # Role is just a string now
        return super().update(instance, validated_data)

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)
    role = serializers.CharField(required=False, default='EMPLOYEE', allow_blank=True)
    token = serializers.CharField(write_only=True, required=False, allow_blank=True)
    
    class Meta:
        model = User
        fields = ['username', 'email', 'password', 'role', 'token']
        
    def create(self, validated_data):
        token = validated_data.pop('token', None)
        # Never trust a role sent by the client. Only a valid invite can set
        # the role; everyone else starts as EMPLOYEE.
        validated_data.pop('role', None)
        role_name = 'EMPLOYEE'
        input_email = validated_data['email']
        valid_roles = {choice[0] for choice in User.ROLE_CHOICES}

        invite = None
        if token:
            from .models import TeamInvite
            invite = TeamInvite.objects.filter(
                token=token, status='PENDING', email__iexact=input_email,
            ).select_related('invited_by__enterprise').first()
            if invite is not None and invite.role in valid_roles:
                role_name = invite.role

        # If this is the first user, make them an ADMIN
        if not User.objects.exists():
            role_name = 'ADMIN'

        enterprise = None
        if invite is not None and invite.invited_by is not None:
            enterprise = invite.invited_by.enterprise

        user = User.objects.create_user(
            username=validated_data['username'],
            email=input_email,
            password=validated_data['password'],
            role=role_name,
            enterprise=enterprise,
            bio='',  # Provide default empty bio to satisfy DB constraint
            otp_secret=''  # Provide default empty otp_secret to satisfy DB constraint
        )

        if invite is not None:
            invite.status = 'ACCEPTED'
            invite.save(update_fields=['status'])

        return user

class TeamProjectSerializer(serializers.ModelSerializer):
    task_stats = serializers.SerializerMethodField()
    
    class Meta:
        model = Project
        fields = ['id', 'name', 'description', 'background_color', 'task_stats']

    def get_task_stats(self, obj):
        tasks = obj.tasks.all()
        total = tasks.count()
        done = tasks.filter(status__in=done_status_values(obj)).count()
        percentage = (done / total * 100) if total > 0 else 0
        return {
            'total': total,
            'done': done,
            'percentage': round(percentage, 1)
        }

class TeamSerializer(serializers.ModelSerializer):
    member_count = serializers.IntegerField(source='members.count', read_only=True)
    lead_name = serializers.CharField(source='lead.username', read_only=True)
    members_details = DirectoryUserSerializer(source='members', many=True, read_only=True)
    projects_details = TeamProjectSerializer(source='projects', many=True, read_only=True)

    class Meta:
        model = Team
        fields = ['id', 'name', 'description', 'members', 'lead', 'member_count', 'lead_name', 'members_details', 'projects_details', 'created_at']
        extra_kwargs = {
            'members': {'required': False, 'allow_empty': True},
            'lead': {'read_only': True}
        }

class TeamInviteSerializer(serializers.ModelSerializer):
    invited_by_username = serializers.CharField(source='invited_by.username', read_only=True)
    role_name = serializers.CharField(source='role', read_only=True)

    class Meta:
        model = TeamInvite
        # Never return the invite token in list responses.
        fields = [
            'id', 'email', 'role', 'role_name', 'invited_by',
            'invited_by_username', 'status', 'created_at',
        ]
        read_only_fields = ['invited_by', 'status', 'created_at', 'role']

class ApiTokenSerializer(serializers.ModelSerializer):
    token = serializers.SerializerMethodField()

    class Meta:
        from .models import ApiToken
        model = ApiToken
        fields = ['id', 'name', 'prefix', 'token', 'created_at', 'last_used_at']
        read_only_fields = fields

    def get_token(self, obj):
        # Set only on the instance returned by ApiToken.issue(). Lists omit it.
        return getattr(obj, '_raw_token', None)


class OAuthConnectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = OAuthConnection
        fields = ['id', 'provider', 'provider_user_id', 'created_at']
        read_only_fields = ['id', 'created_at']


class WorkspaceSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(required=False, allow_blank=True)
    owner_details = serializers.SerializerMethodField()
    members_details = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()
    project_count = serializers.SerializerMethodField()
    is_owner = serializers.SerializerMethodField()

    class Meta:
        from .models import Workspace
        model = Workspace
        fields = [
            'id', 'name', 'slug', 'description', 'owner', 'members',
            'owner_details', 'members_details', 'member_count', 'project_count',
            'is_owner', 'is_archived', 'archived_at', 'created_at',
        ]
        read_only_fields = ['owner', 'is_archived', 'archived_at', 'created_at']

    def _user_row(self, user):
        return {
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'role': user.role,
            'department': user.department,
        }

    def get_owner_details(self, obj):
        return self._user_row(obj.owner) if obj.owner else None

    def get_members_details(self, obj):
        return [self._user_row(member) for member in obj.members.all()]

    def get_member_count(self, obj):
        return obj.members.count()

    def get_project_count(self, obj):
        return obj.projects.count()

    def get_is_owner(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return False
        return request.user.is_superuser or obj.owner_id == request.user.id

    def create(self, validated_data):
        from django.utils.text import slugify
        from .models import Workspace

        if not validated_data.get('slug'):
            base = slugify(validated_data.get('name', '')) or 'workspace'
            candidate = base
            suffix = 2
            while Workspace.objects.filter(slug=candidate).exists():
                candidate = f'{base}-{suffix}'
                suffix += 1
            validated_data['slug'] = candidate
        return super().create(validated_data)


class UserSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserSession
        fields = ['id', 'session_key', 'ip_address', 'user_agent', 'device_type', 'created_at', 'last_activity', 'is_active']
        read_only_fields = ['id', 'created_at', 'last_activity']
