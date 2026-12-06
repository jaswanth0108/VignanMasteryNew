from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import connection
from django.db.models import Count
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import (
    IsAdmin,
    IsTeacherOrAbove,
    scope_departments_queryset,
)
from audit.services import log_audit
from exams.models import Exam, ExamAttempt
from institution.models import Department, SystemConfig
from institution.serializers import (
    AssignHODSerializer,
    DepartmentSerializer,
    SystemConfigSerializer,
)
from judge.models import CodeSubmission
from notifications.models import EmailDeliveryLog
from questionbank.models import Question

User = get_user_model()


class DepartmentViewSet(viewsets.ModelViewSet):
    """Department CRUD (Admin writes; Teacher/HOD/Principal/Admin read scoped)."""

    serializer_class = DepartmentSerializer
    queryset = Department.objects.select_related("hod").all()
    pagination_class = None

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy", "assign_hod"}:
            return [IsAdmin()]
        return [IsTeacherOrAbove()]

    def get_queryset(self):
        return scope_departments_queryset(self.request.user, super().get_queryset())

    def perform_create(self, serializer):
        dept = serializer.save()
        log_audit(
            actor=self.request.user,
            action="DEPARTMENT_CREATED",
            target_type="Department",
            target_id=dept.pk,
            details={"code": dept.code, "name": dept.name},
            request=self.request,
        )

    def perform_update(self, serializer):
        dept = serializer.save()
        log_audit(
            actor=self.request.user,
            action="DEPARTMENT_UPDATED",
            target_type="Department",
            target_id=dept.pk,
            details={"code": dept.code, "name": dept.name},
            request=self.request,
        )

    def perform_destroy(self, instance):
        dept_id = instance.pk
        code = instance.code
        instance.delete()
        log_audit(
            actor=self.request.user,
            action="DEPARTMENT_DELETED",
            target_type="Department",
            target_id=dept_id,
            details={"code": code},
            request=self.request,
        )

    @action(detail=True, methods=["post"], url_path="assign-hod")
    def assign_hod(self, request, pk=None):
        """Assign or clear the HOD for a department (Admin only)."""
        department = self.get_object()
        serializer = AssignHODSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        hod_user = serializer.validated_data["hod_id"]
        previous_hod_id = department.hod_id
        department.hod = hod_user
        department.save(update_fields=["hod"])

        log_audit(
            actor=request.user,
            action="DEPARTMENT_HOD_ASSIGNED",
            target_type="Department",
            target_id=department.pk,
            details={
                "code": department.code,
                "previous_hod_id": previous_hod_id,
                "new_hod_id": hod_user.id if hod_user else None,
            },
            request=request,
        )
        return Response(DepartmentSerializer(department).data, status=status.HTTP_200_OK)


class SystemConfigView(APIView):
    """Read or update singleton SystemConfig (Admin only)."""

    permission_classes = [IsAdmin]

    def get(self, request):
        config = SystemConfig.get_solo()
        return Response(SystemConfigSerializer(config).data, status=status.HTTP_200_OK)

    def patch(self, request):
        config = SystemConfig.get_solo()
        serializer = SystemConfigSerializer(config, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_audit(
            actor=request.user,
            action="SYSTEM_CONFIG_UPDATED",
            target_type="SystemConfig",
            target_id=config.pk,
            details=serializer.validated_data,
            request=request,
        )
        return Response(serializer.data, status=status.HTTP_200_OK)


class DetailedHealthView(APIView):
    """Admin-only detailed system health, compiler queue, and delivery metrics."""

    permission_classes = [IsAdmin]

    def get(self, request):
        db_engine = settings.DATABASES["default"]["ENGINE"]
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
            db_status = {"status": "ok", "engine": db_engine}
        except Exception as exc:
            db_status = {"status": "error", "engine": db_engine, "detail": str(exc)}

        config = SystemConfig.get_solo()

        sub_counts_raw = dict(
            CodeSubmission.objects.values_list("status").annotate(c=Count("id"))
        )
        error_statuses = (
            CodeSubmission.Status.COMPILE_ERROR,
            CodeSubmission.Status.RUNTIME_ERROR,
            CodeSubmission.Status.TIME_LIMIT_EXCEEDED,
            CodeSubmission.Status.MEMORY_LIMIT_EXCEEDED,
            CodeSubmission.Status.INTERNAL_ERROR,
        )
        code_submissions = {
            "queued": sub_counts_raw.get(CodeSubmission.Status.QUEUED, 0),
            "running": sub_counts_raw.get(CodeSubmission.Status.RUNNING, 0),
            "accepted": sub_counts_raw.get(CodeSubmission.Status.ACCEPTED, 0),
            "error": sum(sub_counts_raw.get(s, 0) for s in error_statuses),
            "wrong_answer": sub_counts_raw.get(CodeSubmission.Status.WRONG_ANSWER, 0),
            "total": sum(sub_counts_raw.values()),
        }

        email_counts_raw = dict(
            EmailDeliveryLog.objects.values_list("status").annotate(c=Count("id"))
        )
        email_delivery = {
            "queued": email_counts_raw.get(EmailDeliveryLog.Status.QUEUED, 0),
            "sent": email_counts_raw.get(EmailDeliveryLog.Status.SENT, 0),
            "failed": email_counts_raw.get(EmailDeliveryLog.Status.FAILED, 0),
            "total": sum(email_counts_raw.values()),
        }

        active_attempts = ExamAttempt.objects.filter(
            status=ExamAttempt.Status.IN_PROGRESS
        ).count()

        return Response(
            {
                "status": "ok" if db_status["status"] == "ok" else "degraded",
                "timestamp": timezone.now().isoformat(),
                "db": db_status,
                "system_config": {
                    "demo_mode": config.demo_mode,
                    "enable_ocr": config.enable_ocr,
                    "attendance_provider": config.attendance_provider,
                    "leaderboard_tie_break": config.leaderboard_tie_break,
                    "leaderboard_display_policy": config.leaderboard_display_policy,
                    "college_name": config.college_name,
                },
                "judge0": {
                    "mode": settings.JUDGE0_MODE,
                    "url": settings.JUDGE0_URL,
                    "auth_configured": bool(settings.JUDGE0_AUTH_TOKEN),
                },
                "code_submissions": code_submissions,
                "exam_attempts": {"active": active_attempts},
                "email_delivery": email_delivery,
            },
            status=status.HTTP_200_OK,
        )


class BackupTriggerView(APIView):
    """Admin-only endpoint to record an audit-logged backup metadata snapshot."""

    permission_classes = [IsAdmin]

    def post(self, request):
        snapshot = {
            "timestamp": timezone.now().isoformat(),
            "db_engine": settings.DATABASES["default"]["ENGINE"],
            "counts": {
                "users": User.objects.count(),
                "departments": Department.objects.count(),
                "exams": Exam.objects.count(),
                "questions": Question.objects.count(),
            },
            "status": "snapshot_created",
        }
        log_audit(
            actor=request.user,
            action="SYSTEM_BACKUP_TRIGGERED",
            target_type="System",
            target_id=None,
            details=snapshot,
            request=request,
        )
        return Response(snapshot, status=status.HTTP_201_CREATED)

    def put(self, request):
        config = SystemConfig.get_solo()
        serializer = SystemConfigSerializer(config, data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_audit(
            actor=request.user,
            action="SYSTEM_CONFIG_UPDATED",
            target_type="SystemConfig",
            target_id=config.pk,
            details=serializer.validated_data,
            request=request,
        )
        return Response(serializer.data, status=status.HTTP_200_OK)


class DetailedHealthView(APIView):
    """Admin-only detailed system health, compiler queue, and delivery metrics."""

    permission_classes = [IsAdmin]

    def get(self, request):
        db_engine = settings.DATABASES["default"]["ENGINE"]
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
            db_status = {"status": "ok", "engine": db_engine}
        except Exception as exc:
            db_status = {"status": "error", "engine": db_engine, "detail": str(exc)}

        config = SystemConfig.get_solo()

        sub_counts_raw = dict(
            CodeSubmission.objects.values_list("status").annotate(c=Count("id"))
        )
        error_statuses = (
            CodeSubmission.Status.COMPILE_ERROR,
            CodeSubmission.Status.RUNTIME_ERROR,
            CodeSubmission.Status.TIME_LIMIT_EXCEEDED,
            CodeSubmission.Status.MEMORY_LIMIT_EXCEEDED,
            CodeSubmission.Status.INTERNAL_ERROR,
        )
        code_submissions = {
            "queued": sub_counts_raw.get(CodeSubmission.Status.QUEUED, 0),
            "running": sub_counts_raw.get(CodeSubmission.Status.RUNNING, 0),
            "accepted": sub_counts_raw.get(CodeSubmission.Status.ACCEPTED, 0),
            "error": sum(sub_counts_raw.get(s, 0) for s in error_statuses),
            "wrong_answer": sub_counts_raw.get(CodeSubmission.Status.WRONG_ANSWER, 0),
            "total": sum(sub_counts_raw.values()),
        }

        email_counts_raw = dict(
            EmailDeliveryLog.objects.values_list("status").annotate(c=Count("id"))
        )
        email_delivery = {
            "queued": email_counts_raw.get(EmailDeliveryLog.Status.QUEUED, 0),
            "sent": email_counts_raw.get(EmailDeliveryLog.Status.SENT, 0),
            "failed": email_counts_raw.get(EmailDeliveryLog.Status.FAILED, 0),
            "total": sum(email_counts_raw.values()),
        }

        active_attempts = ExamAttempt.objects.filter(
            status=ExamAttempt.Status.IN_PROGRESS
        ).count()

        return Response(
            {
                "status": "ok" if db_status["status"] == "ok" else "degraded",
                "timestamp": timezone.now().isoformat(),
                "db": db_status,
                "system_config": {
                    "demo_mode": config.demo_mode,
                    "enable_ocr": config.enable_ocr,
                    "attendance_provider": config.attendance_provider,
                    "leaderboard_tie_break": config.leaderboard_tie_break,
                    "leaderboard_display_policy": config.leaderboard_display_policy,
                    "college_name": config.college_name,
                },
                "judge0": {
                    "mode": settings.JUDGE0_MODE,
                    "url": settings.JUDGE0_URL,
                    "auth_configured": bool(settings.JUDGE0_AUTH_TOKEN),
                },
                "code_submissions": code_submissions,
                "exam_attempts": {"active": active_attempts},
                "email_delivery": email_delivery,
            },
            status=status.HTTP_200_OK,
        )


class BackupTriggerView(APIView):
    """Admin-only endpoint to record an audit-logged backup metadata snapshot."""

    permission_classes = [IsAdmin]

    def post(self, request):
        snapshot = {
            "timestamp": timezone.now().isoformat(),
            "db_engine": settings.DATABASES["default"]["ENGINE"],
            "counts": {
                "users": User.objects.count(),
                "departments": Department.objects.count(),
                "exams": Exam.objects.count(),
                "questions": Question.objects.count(),
            },
            "status": "snapshot_created",
        }
        log_audit(
            actor=request.user,
            action="SYSTEM_BACKUP_TRIGGERED",
            target_type="System",
            target_id=None,
            details=snapshot,
            request=request,
        )
        return Response(snapshot, status=status.HTTP_201_CREATED)
