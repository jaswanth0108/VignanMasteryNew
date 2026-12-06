from django.db.models import Q
from rest_framework import mixins, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.models import User
from accounts.permissions import get_user_department, is_authenticated_user
from feedback.models import FeedbackAccessLog, FeedbackEntry
from feedback.serializers import FeedbackEntrySerializer


class FeedbackEntryViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """Feedback submission and RBAC-scoped retrieval with mandatory access logging."""

    serializer_class = FeedbackEntrySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        if not is_authenticated_user(user):
            return FeedbackEntry.objects.none()

        if user.role == User.Role.TEACHER:
            raise PermissionDenied(
                "Teachers do not have access to student-identifying confidential feedback."
            )

        qs = FeedbackEntry.objects.select_related(
            "student",
            "department",
            "target_teacher",
            "target_teacher__user",
            "target_subject",
        )

        if user.role in (User.Role.ADMIN, User.Role.PRINCIPAL):
            scoped = qs
        elif user.role == User.Role.HOD:
            hod_dept = get_user_department(user)
            if hod_dept is None:
                scoped = qs.none()
            else:
                scoped = qs.filter(
                    Q(department=hod_dept)
                    | Q(target_teacher__department=hod_dept)
                    | Q(target_subject__department=hod_dept)
                ).distinct()
        else:
            # STUDENT: only own non-anonymous feedback history
            scoped = qs.filter(student=user, is_anonymous=False)

        category = self.request.query_params.get("category")
        if category:
            scoped = scoped.filter(category=category)
        department = self.request.query_params.get("department")
        if department:
            scoped = scoped.filter(department_id=department)
        is_anonymous = self.request.query_params.get("is_anonymous")
        if is_anonymous is not None:
            lowered = is_anonymous.strip().lower()
            if lowered in ("true", "1"):
                scoped = scoped.filter(is_anonymous=True)
            elif lowered in ("false", "0"):
                scoped = scoped.filter(is_anonymous=False)
        target_teacher = self.request.query_params.get("target_teacher")
        if target_teacher:
            scoped = scoped.filter(target_teacher_id=target_teacher)
        target_subject = self.request.query_params.get("target_subject")
        if target_subject:
            scoped = scoped.filter(target_subject_id=target_subject)
        return scoped

    def _log_access(self, request, extra: dict | None = None):
        filters = {k: v for k, v in request.query_params.items()}
        if extra:
            filters.update(extra)
        FeedbackAccessLog.objects.create(user=request.user, filters=filters)

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        self._log_access(request, {"action": "list"})
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        self._log_access(request, {"action": "retrieve", "entry_id": instance.id})
        serializer = self.get_serializer(instance)
        return Response(serializer.data)

    def perform_create(self, serializer):
        user = self.request.user
        if not is_authenticated_user(user) or user.role != User.Role.STUDENT:
            raise PermissionDenied("Only students may submit feedback.")
        serializer.save()
