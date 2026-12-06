from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import TeacherSubjectAssignment
from accounts.models import User
from accounts.permissions import (
    IsAdmin,
    IsStudent,
    IsTeacherOrAbove,
    RolePermission,
    get_teacher_assigned_class_ids,
    get_user_department,
    is_admin,
    is_hod,
    is_principal,
    is_student,
    is_teacher,
)
from exams.models import Exam
from reports.models import ReportJob
from reports.services import (
    build_admin_dashboard,
    build_exam_analytics,
    build_hod_dashboard,
    build_principal_dashboard,
    build_student_dashboard,
    build_student_summary,
    build_teacher_dashboard,
    generate_exam_report_pdf,
    generate_exam_report_xlsx,
    generate_student_report_card_pdf,
)


def _resolve_target_student(request) -> User:
    """Resolve and RBAC-check the target student for summary/report-card endpoints."""
    user = request.user
    student_id_param = request.query_params.get("student_id")

    if is_student(user):
        if student_id_param and str(student_id_param) != str(user.id):
            raise PermissionDenied("Students can only view their own report card.")
        return user

    if user.role in {User.Role.TEACHER, User.Role.HOD, User.Role.PRINCIPAL, User.Role.ADMIN}:
        if not student_id_param:
            raise ValidationError({"student_id": "student_id query parameter is required."})
        try:
            student_pk = int(student_id_param)
        except (TypeError, ValueError):
            raise ValidationError({"student_id": "student_id must be a valid integer."})

        target = get_object_or_404(User, pk=student_pk, role=User.Role.STUDENT)
        if is_admin(user) or is_principal(user):
            return target

        profile = getattr(target, "student_profile", None)
        if is_hod(user):
            dept = get_user_department(user)
            if dept is None or profile is None or profile.department_id != dept.id:
                raise PermissionDenied("You cannot access students outside your department.")
            return target

        if is_teacher(user):
            class_ids = get_teacher_assigned_class_ids(user)
            if profile is None or profile.class_group_id not in class_ids:
                raise PermissionDenied("You can only access students in your assigned classes.")
            return target

    raise PermissionDenied("You do not have permission to view student reports.")


def _get_scoped_exam(request, exam_id: int) -> Exam:
    """Fetch an Exam and enforce Teacher/HOD/Principal/Admin RBAC."""
    user = request.user
    exam = get_object_or_404(Exam.objects.select_related("department", "subject"), pk=exam_id)

    if is_admin(user) or is_principal(user):
        return exam

    if is_hod(user):
        dept = get_user_department(user)
        if exam.created_by_id == user.id:
            return exam
        if dept is not None and (exam.department_id == dept.id or exam.department_id is None):
            return exam
        raise PermissionDenied("You cannot access exams outside your department.")

    if is_teacher(user):
        if exam.created_by_id == user.id:
            return exam
        if exam.subject_id is not None and TeacherSubjectAssignment.objects.filter(
            teacher__user=user,
            subject_id=exam.subject_id,
            is_active=True,
        ).exists():
            return exam
        raise PermissionDenied("You are not assigned to this exam.")

    raise PermissionDenied("You do not have permission to access exam analytics.")


def _parse_analytics_filters(request) -> dict:
    params = request.query_params
    class_group_id = None
    if params.get("class_group_id"):
        try:
            class_group_id = int(params["class_group_id"])
        except (TypeError, ValueError):
            raise ValidationError({"class_group_id": "Must be an integer."})

    section = params.get("section") or None

    min_score = None
    if params.get("min_score") not in (None, ""):
        try:
            min_score = float(params["min_score"])
        except (TypeError, ValueError):
            raise ValidationError({"min_score": "Must be a number."})

    max_score = None
    if params.get("max_score") not in (None, ""):
        try:
            max_score = float(params["max_score"])
        except (TypeError, ValueError):
            raise ValidationError({"max_score": "Must be a number."})

    return {
        "class_group_id": class_group_id,
        "section": section,
        "min_score": min_score,
        "max_score": max_score,
    }


class StudentSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        target_student = _resolve_target_student(request)
        return Response(build_student_summary(target_student))


class StudentReportCardPDFView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        target_student = _resolve_target_student(request)
        pdf_bytes = generate_student_report_card_pdf(target_student)
        ReportJob.objects.create(
            requested_by=request.user,
            report_type=ReportJob.ReportType.STUDENT_REPORT_CARD,
            format=ReportJob.Format.PDF,
            filters={"student_id": target_student.id},
            status=ReportJob.Status.COMPLETED,
        )
        profile = getattr(target_student, "student_profile", None)
        reg_no = profile.reg_no if profile else target_student.login_id
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="report_card_{reg_no}.pdf"'
        return response


class ExamAnalyticsView(APIView):
    permission_classes = [IsTeacherOrAbove]

    def get(self, request, exam_id: int):
        exam = _get_scoped_exam(request, exam_id)
        filters = _parse_analytics_filters(request)
        analytics = build_exam_analytics(exam, **filters)
        return Response(analytics)


class ExamExportView(APIView):
    permission_classes = [IsTeacherOrAbove]

    def perform_content_negotiation(self, request, force=False):
        # Bypass DRF's ?format= query param negotiation so ?format=pdf|xlsx does not 404.
        return (self.get_renderers()[0], "application/json")

    def get(self, request, exam_id: int):
        exam = _get_scoped_exam(request, exam_id)
        filters = _parse_analytics_filters(request)
        fmt = (request.query_params.get("format") or "pdf").strip().lower()
        if fmt not in {ReportJob.Format.PDF, ReportJob.Format.XLSX}:
            return Response(
                {"detail": "Invalid format. Supported values: pdf, xlsx."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        analytics = build_exam_analytics(exam, **filters)
        ReportJob.objects.create(
            requested_by=request.user,
            report_type=ReportJob.ReportType.EXAM_EXPORT,
            format=fmt,
            filters={"exam_id": exam.id, **filters},
            status=ReportJob.Status.COMPLETED,
        )

        if fmt == ReportJob.Format.XLSX:
            xlsx_bytes = generate_exam_report_xlsx(analytics)
            response = HttpResponse(
                xlsx_bytes,
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
            response["Content-Disposition"] = f'attachment; filename="exam_{exam.id}_analytics.xlsx"'
            return response

        pdf_bytes = generate_exam_report_pdf(analytics)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="exam_{exam.id}_analytics.pdf"'
        return response


class StudentDashboardView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        return Response(build_student_dashboard(request.user))


class TeacherDashboardView(APIView):
    permission_classes = [RolePermission]
    allowed_roles = (User.Role.TEACHER,)

    def get(self, request):
        return Response(build_teacher_dashboard(request.user))


class HODDashboardView(APIView):
    permission_classes = [RolePermission]
    allowed_roles = (User.Role.HOD,)

    def get(self, request):
        return Response(build_hod_dashboard(request.user))


class PrincipalDashboardView(APIView):
    permission_classes = [RolePermission]
    allowed_roles = (User.Role.PRINCIPAL,)

    def get(self, request):
        return Response(build_principal_dashboard(request.user))


class AdminDashboardView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(build_admin_dashboard(request.user))
