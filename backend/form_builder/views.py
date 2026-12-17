import json

from django.db.models import Q
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import AuthenticationFailed, NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from users.authentication import IPAllowlistJWTAuthentication
from users.permissions import is_guest
from users.utils import user_has_role

from .access import forms_for
from .models import Form
from .serializers import FormSerializer, FormSubmissionSerializer
from .services import clean_answers, create_submission
from .throttles import PublicFormThrottle


class FormViewSet(viewsets.ModelViewSet):
    queryset = Form.objects.all()
    serializer_class = FormSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return forms_for(self.request.user).select_related('project', 'created_by')

    def _assert_can_manage(self, form):
        user = self.request.user
        if user.is_superuser or form.created_by_id == user.id:
            return
        if user_has_role(user, 'ADMIN') and form.enterprise_id == user.enterprise_id:
            return
        raise PermissionDenied('You can only change forms you created or your company owns.')

    def perform_create(self, serializer):
        if is_guest(self.request.user):
            raise PermissionDenied('Guests cannot create forms.')
        serializer.save(
            created_by=self.request.user,
            enterprise=self.request.user.enterprise,
        )

    def perform_update(self, serializer):
        if is_guest(self.request.user):
            raise PermissionDenied('Guests cannot change forms.')
        self._assert_can_manage(self.get_object())
        serializer.save()

    def perform_destroy(self, instance):
        self._assert_can_manage(instance)
        instance.delete()

    @action(detail=True, methods=['get'])
    def submissions(self, request, pk=None):
        form = self.get_object()
        submissions = form.submissions.select_related(
            'task', 'ticket', 'submitted_by',
        ).prefetch_related('uploads')
        return Response(FormSubmissionSerializer(
            submissions, many=True, context={'request': request},
        ).data)


class OptionalJWTAuthentication(IPAllowlistJWTAuthentication):
    """Use a token when it is valid; ignore an expired or bad one."""

    def authenticate(self, request):
        try:
            return super().authenticate(request)
        except (AuthenticationFailed, PermissionDenied):
            return None


class PublicFormView(APIView):
    """Open endpoints for a form's share link. No sign-in is needed."""

    authentication_classes = [OptionalJWTAuthentication]
    permission_classes = [permissions.AllowAny]
    throttle_classes = [PublicFormThrottle]

    def _get_form(self, token):
        form = Form.objects.filter(
            public_token=token, is_active=True,
        ).select_related('project', 'created_by').first()
        if form is None:
            raise NotFound('Form not found or closed.')
        return form

    def get(self, request, token):
        form = self._get_form(token)
        return Response({
            'name': form.name,
            'description': form.description,
            'target_type': form.target_type,
            'fields': form.fields,
        })

    def _answers(self, request):
        raw = request.data
        payload = raw.get('data') if hasattr(raw, 'get') else None
        if isinstance(payload, dict):
            return payload
        if isinstance(payload, str):
            try:
                parsed = json.loads(payload)
            except ValueError:
                return {}
            return parsed if isinstance(parsed, dict) else {}
        if isinstance(raw, dict):
            return raw
        return {}

    def post(self, request, token):
        form = self._get_form(token)
        answers = self._answers(request)
        cleaned, uploads = clean_answers(form, answers, request.FILES)
        user = request.user if getattr(request.user, 'is_authenticated', False) else None
        submission = create_submission(form, cleaned, user, uploads=uploads)

        payload = {'id': submission.id, 'created_at': submission.created_at}
        if submission.task_id:
            payload.update({'kind': 'TASK', 'task_id': submission.task_id})
        if submission.ticket_id:
            payload.update({
                'kind': 'TICKET',
                'ticket_id': submission.ticket_id,
                'ticket_number': submission.ticket.ticket_number,
            })
        return Response(payload, status=status.HTTP_201_CREATED)
