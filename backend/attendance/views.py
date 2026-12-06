from __future__ import annotations

import math
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import StudentProfile
from accounts.permissions import IsHODPrincipalOrAdmin, IsStudent, scope_students_queryset
from attendance.models import AttendanceAccessLog, AttendanceRecord
from attendance.providers import TrackerUnavailableError, get_attendance_provider


class RegNoMismatchError(Exception):
    """Raised when provider attendance data does not match the authenticated student."""


def _serialize_record(record: AttendanceRecord) -> dict[str, Any]:
    return {
        "reg_no": record.reg_no,
        "provider": record.provider,
        "is_demo": record.is_demo,
        "overall_pct": record.overall_pct,
        "attended": record.attended,
        "held": record.held,
        "skippable": record.skippable,
        "subject_wise": record.subject_wise,
        "daily_history": record.daily_history,
        "period_wise": record.period_wise,
        "synced_at": record.synced_at.isoformat(),
    }


def _sync_student_attendance(student: StudentProfile, actor) -> AttendanceRecord:
    provider_name = getattr(settings, "ATTENDANCE_PROVIDER", "demo")
    try:
        provider = get_attendance_provider()
        provider_name = provider.name
        payload = provider.fetch_student_attendance(student.reg_no)
    except TrackerUnavailableError as exc:
        AttendanceAccessLog.objects.create(
            student=student,
            accessed_by=actor,
            provider=provider_name,
            status=AttendanceAccessLog.Status.ERROR,
            error_message=str(exc),
        )
        raise

    verified_reg_no = (payload.get("verified_reg_no") or "").strip()
    if verified_reg_no != actor.login_id or verified_reg_no != student.reg_no:
        msg = (
            f"Registration number mismatch: expected '{actor.login_id}', "
            f"received '{verified_reg_no}'."
        )
        AttendanceAccessLog.objects.create(
            student=student,
            accessed_by=actor,
            provider=provider_name,
            status=AttendanceAccessLog.Status.MISMATCH,
            error_message=msg,
        )
        raise RegNoMismatchError(msg)

    record = AttendanceRecord.objects.create(
        student=student,
        reg_no=verified_reg_no,
        provider=payload.get("provider", provider_name),
        is_demo=bool(payload.get("is_demo", False)),
        overall_pct=float(payload.get("overall_pct", 0.0)),
        attended=int(payload.get("attended", 0)),
        held=int(payload.get("held", 0)),
        skippable=int(payload.get("skippable", 0)),
        subject_wise=payload.get("subject_wise", []),
        daily_history=payload.get("daily_history", []),
        period_wise=payload.get("period_wise", []),
        synced_at=timezone.now(),
    )
    AttendanceAccessLog.objects.create(
        student=student,
        accessed_by=actor,
        provider=record.provider,
        status=AttendanceAccessLog.Status.SUCCESS,
    )
    return record


def _get_student_or_404(user) -> tuple[StudentProfile | None, Response | None]:
    student = getattr(user, "student_profile", None)
    if student is None:
        return None, Response(
            {"detail": "Student profile not found for this account."},
            status=status.HTTP_404_NOT_FOUND,
        )
    return student, None


def _handle_sync_errors(student: StudentProfile, actor, sync_fn) -> Response:
    try:
        record = sync_fn(student, actor)
    except TrackerUnavailableError as exc:
        return Response(
            {"detail": str(exc), "code": exc.code},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    except RegNoMismatchError as exc:
        return Response(
            {"detail": str(exc), "code": "reg_no_mismatch"},
            status=status.HTTP_403_FORBIDDEN,
        )
    return Response(_serialize_record(record), status=status.HTTP_200_OK)


class StudentAttendanceMeView(APIView):
    """GET /api/attendance/me/ - Return student's own attendance, auto-syncing if missing or stale."""

    permission_classes = [IsStudent]

    def get(self, request):
        student, err = _get_student_or_404(request.user)
        if err is not None:
            return err

        stale_minutes = int(getattr(settings, "ATTENDANCE_STALE_MINUTES", 15))
        latest = AttendanceRecord.objects.filter(student=student).order_by("-synced_at").first()

        is_stale = (
            latest is None
            or (timezone.now() - latest.synced_at) >= timedelta(minutes=stale_minutes)
        )
        if is_stale:
            return _handle_sync_errors(student, request.user, _sync_student_attendance)

        AttendanceAccessLog.objects.create(
            student=student,
            accessed_by=request.user,
            provider=latest.provider,
            status=AttendanceAccessLog.Status.SUCCESS,
        )
        return Response(_serialize_record(latest), status=status.HTTP_200_OK)


class StudentAttendanceRefreshView(APIView):
    """POST /api/attendance/refresh/ - Manually refresh student attendance with cooldown."""

    permission_classes = [IsStudent]

    def post(self, request):
        student, err = _get_student_or_404(request.user)
        if err is not None:
            return err

        cooldown_seconds = int(getattr(settings, "ATTENDANCE_REFRESH_COOLDOWN_SECONDS", 60))
        latest = AttendanceRecord.objects.filter(student=student).order_by("-synced_at").first()
        if latest is not None and cooldown_seconds > 0:
            elapsed = (timezone.now() - latest.synced_at).total_seconds()
            if elapsed < cooldown_seconds:
                retry_after = max(1, math.ceil(cooldown_seconds - elapsed))
                AttendanceAccessLog.objects.create(
                    student=student,
                    accessed_by=request.user,
                    provider=latest.provider,
                    status=AttendanceAccessLog.Status.THROTTLED,
                    error_message=f"Refresh throttled; retry after {retry_after}s.",
                )
                return Response(
                    {
                        "detail": f"Please wait {retry_after}s before refreshing attendance again.",
                        "retry_after": retry_after,
                        "code": "refresh_throttled",
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )

        return _handle_sync_errors(student, request.user, _sync_student_attendance)


class AttendanceOverviewView(APIView):
    """GET /api/attendance/overview/ - HOD (own dept) / Principal & Admin (all depts) summary."""

    permission_classes = [IsHODPrincipalOrAdmin]

    def get(self, request):
        students_qs = scope_students_queryset(
            request.user,
            StudentProfile.objects.select_related("department", "user", "class_group"),
        )
        dept_filter = (request.query_params.get("department") or "").strip()
        if dept_filter:
            students_qs = students_qs.filter(department__code__iexact=dept_filter)

        students = list(students_qs)
        latest_by_student: dict[int, AttendanceRecord] = {}
        for rec in (
            AttendanceRecord.objects.filter(student__in=students)
            .order_by("student_id", "-synced_at")
        ):
            if rec.student_id not in latest_by_student:
                latest_by_student[rec.student_id] = rec

        eligible_count = 0
        condonation_count = 0
        shortage_count = 0
        pct_sum = 0.0
        tracked_count = 0

        dept_map: dict[str, dict[str, Any]] = {}
        student_rows: list[dict[str, Any]] = []

        for student in students:
            dept_code = student.department.code
            dept_entry = dept_map.setdefault(
                dept_code,
                {
                    "department_code": dept_code,
                    "department_name": student.department.name,
                    "total_students": 0,
                    "tracked_students": 0,
                    "_pct_sum": 0.0,
                    "shortage_count": 0,
                },
            )
            dept_entry["total_students"] += 1

            rec = latest_by_student.get(student.id)
            if rec is not None:
                tracked_count += 1
                pct_sum += rec.overall_pct
                dept_entry["tracked_students"] += 1
                dept_entry["_pct_sum"] += rec.overall_pct

                if rec.overall_pct >= 75.0:
                    eligible_count += 1
                elif rec.overall_pct >= 65.0:
                    condonation_count += 1
                else:
                    shortage_count += 1
                    dept_entry["shortage_count"] += 1

            student_rows.append(
                {
                    "reg_no": student.reg_no,
                    "full_name": student.user.full_name,
                    "department_code": dept_code,
                    "overall_pct": rec.overall_pct if rec else None,
                    "attended": rec.attended if rec else None,
                    "held": rec.held if rec else None,
                    "is_demo": rec.is_demo if rec else None,
                    "provider": rec.provider if rec else None,
                    "synced_at": rec.synced_at.isoformat() if rec else None,
                }
            )

        department_breakdown = []
        for entry in sorted(dept_map.values(), key=lambda d: d["department_code"]):
            tracked = entry["tracked_students"]
            department_breakdown.append(
                {
                    "department_code": entry["department_code"],
                    "department_name": entry["department_name"],
                    "total_students": entry["total_students"],
                    "tracked_students": tracked,
                    "average_pct": round(entry["_pct_sum"] / tracked, 1) if tracked > 0 else 0.0,
                    "shortage_count": entry["shortage_count"],
                }
            )

        return Response(
            {
                "total_students": len(students),
                "students_with_records": tracked_count,
                "average_pct": round(pct_sum / tracked_count, 1) if tracked_count > 0 else 0.0,
                "eligible_count": eligible_count,
                "condonation_count": condonation_count,
                "shortage_count": shortage_count,
                "department_breakdown": department_breakdown,
                "students": student_rows,
            },
            status=status.HTTP_200_OK,
        )