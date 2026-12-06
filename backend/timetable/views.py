from collections import defaultdict

from django.db import transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import (
    IsAdmin,
    IsHODPrincipalOrAdmin,
    can_manage_department,
    is_admin,
    is_hod,
    is_principal,
    is_student,
    is_teacher,
)
from audit.services import log_audit
from timetable.models import PeriodSlot, RoomLab, TimetableEntry, TimetableVersion
from timetable.serializers import (
    ConflictCheckSerializer,
    PeriodSlotSerializer,
    RoomLabSerializer,
    TimetableEntrySerializer,
    TimetableVersionSerializer,
)
from timetable.services import (
    detect_entry_conflicts,
    detect_version_conflicts,
    notify_timetable_published,
)


def _can_manage_timetable_department(user, department) -> bool:
    if is_admin(user) or is_principal(user):
        return True
    if is_hod(user):
        return can_manage_department(user, department)
    return False


class PeriodSlotViewSet(viewsets.ModelViewSet):
    """CRUD for daily period slots. Read for all authenticated users; write for Admin/Principal."""

    queryset = PeriodSlot.objects.all()
    serializer_class = PeriodSlotSerializer
    pagination_class = None

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsHODPrincipalOrAdmin()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        if not (is_admin(self.request.user) or is_principal(self.request.user)):
            raise PermissionDenied("Only Principal or Admin can create period slots.")
        serializer.save()

    def perform_update(self, serializer):
        if not (is_admin(self.request.user) or is_principal(self.request.user)):
            raise PermissionDenied("Only Principal or Admin can update period slots.")
        serializer.save()

    def perform_destroy(self, instance):
        if not (is_admin(self.request.user) or is_principal(self.request.user)):
            raise PermissionDenied("Only Principal or Admin can delete period slots.")
        instance.delete()


class RoomLabViewSet(viewsets.ModelViewSet):
    """CRUD for classrooms and labs. Read for all authenticated users; write for HOD (own dept) / Principal / Admin."""

    queryset = RoomLab.objects.select_related("department").all()
    serializer_class = RoomLabSerializer
    pagination_class = None

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsHODPrincipalOrAdmin()]
        return [IsAuthenticated()]

    def get_queryset(self):
        qs = super().get_queryset()
        room_type = self.request.query_params.get("room_type")
        dept_id = self.request.query_params.get("department")
        if room_type:
            qs = qs.filter(room_type=room_type)
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        return qs

    def perform_create(self, serializer):
        dept = serializer.validated_data.get("department")
        if is_hod(self.request.user):
            if dept is None or not can_manage_department(self.request.user, dept):
                raise PermissionDenied("HOD can only create rooms/labs for their own department.")
        elif not (is_admin(self.request.user) or is_principal(self.request.user)):
            raise PermissionDenied("Not permitted to create rooms/labs.")
        serializer.save()

    def perform_update(self, serializer):
        instance = self.get_object()
        dept = serializer.validated_data.get("department", instance.department)
        if is_hod(self.request.user):
            if (
                instance.department is None
                or not can_manage_department(self.request.user, instance.department)
                or dept is None
                or not can_manage_department(self.request.user, dept)
            ):
                raise PermissionDenied("HOD can only update rooms/labs in their own department.")
        elif not (is_admin(self.request.user) or is_principal(self.request.user)):
            raise PermissionDenied("Not permitted to update rooms/labs.")
        serializer.save()

    def perform_destroy(self, instance):
        if is_hod(self.request.user):
            if instance.department is None or not can_manage_department(self.request.user, instance.department):
                raise PermissionDenied("HOD can only delete rooms/labs in their own department.")
        elif not (is_admin(self.request.user) or is_principal(self.request.user)):
            raise PermissionDenied("Not permitted to delete rooms/labs.")
        instance.delete()


class TimetableVersionViewSet(viewsets.ModelViewSet):
    """Manage timetable versions, version history, publishing, and archiving."""

    queryset = TimetableVersion.objects.select_related(
        "department", "class_group", "created_by"
    ).all()
    serializer_class = TimetableVersionSerializer

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy", "publish", "archive"}:
            return [IsHODPrincipalOrAdmin()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = super().get_queryset()

        if is_admin(user) or is_principal(user):
            pass
        elif is_hod(user):
            qs = qs.filter(department__hod=user)
        elif is_teacher(user):
            qs = qs.filter(
                status=TimetableVersion.Status.PUBLISHED,
                entries__teacher__user=user,
            ).distinct()
        elif is_student(user) and hasattr(user, "student_profile") and user.student_profile.class_group_id:
            qs = qs.filter(
                status=TimetableVersion.Status.PUBLISHED,
                class_group_id=user.student_profile.class_group_id,
            )
        else:
            return qs.none()

        dept_id = self.request.query_params.get("department")
        class_group_id = self.request.query_params.get("class_group")
        status_val = self.request.query_params.get("status")
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        if class_group_id:
            qs = qs.filter(class_group_id=class_group_id)
        if status_val:
            qs = qs.filter(status=status_val)
        return qs

    def perform_create(self, serializer):
        dept = serializer.validated_data.get("department") or serializer.validated_data["class_group"].department
        if not _can_manage_timetable_department(self.request.user, dept):
            raise PermissionDenied("You can only create timetable versions for your own department.")
        version = serializer.save(created_by=self.request.user)
        log_audit(
            actor=self.request.user,
            action="timetable.version_created",
            target_type="TimetableVersion",
            target_id=version.id,
            details={"class_group_id": version.class_group_id, "version_number": version.version_number},
            request=self.request,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        if not _can_manage_timetable_department(self.request.user, instance.department):
            raise PermissionDenied("You can only update timetable versions for your own department.")
        serializer.save()

    def perform_destroy(self, instance):
        if not _can_manage_timetable_department(self.request.user, instance.department):
            raise PermissionDenied("You can only delete timetable versions for your own department.")
        if instance.status == TimetableVersion.Status.PUBLISHED:
            raise PermissionDenied("Cannot delete a published timetable version. Archive it instead.")
        instance.delete()

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        """Publish a timetable version after checking all entries for conflicts."""
        version = self.get_object()
        if not _can_manage_timetable_department(request.user, version.department):
            raise PermissionDenied("You can only publish timetable versions for your own department.")

        if version.status == TimetableVersion.Status.ARCHIVED:
            return Response(
                {"detail": "Archived timetable versions cannot be published."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        conflicts = detect_version_conflicts(version)
        if conflicts:
            return Response(
                {
                    "detail": "Cannot publish timetable version due to scheduling conflicts.",
                    "conflicts": conflicts,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            TimetableVersion.objects.filter(
                class_group=version.class_group,
                status=TimetableVersion.Status.PUBLISHED,
            ).exclude(pk=version.pk).update(status=TimetableVersion.Status.ARCHIVED)

            version.status = TimetableVersion.Status.PUBLISHED
            version.published_at = timezone.now()
            version.save(update_fields=["status", "published_at", "updated_at"])

        notify_timetable_published(version, actor=request.user)
        log_audit(
            actor=request.user,
            action="timetable.version_published",
            target_type="TimetableVersion",
            target_id=version.id,
            details={"class_group_id": version.class_group_id, "version_number": version.version_number},
            request=request,
        )
        return Response(self.get_serializer(version).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        """Archive a timetable version."""
        version = self.get_object()
        if not _can_manage_timetable_department(request.user, version.department):
            raise PermissionDenied("You can only archive timetable versions for your own department.")
        version.status = TimetableVersion.Status.ARCHIVED
        version.save(update_fields=["status", "updated_at"])
        log_audit(
            actor=request.user,
            action="timetable.version_archived",
            target_type="TimetableVersion",
            target_id=version.id,
            details={"class_group_id": version.class_group_id, "version_number": version.version_number},
            request=request,
        )
        return Response(self.get_serializer(version).data, status=status.HTTP_200_OK)


class TimetableEntryViewSet(viewsets.ModelViewSet):
    """CRUD for individual timetable entries with automatic conflict detection."""

    queryset = TimetableEntry.objects.select_related(
        "version",
        "version__department",
        "version__class_group",
        "period_slot",
        "subject",
        "teacher",
        "teacher__user",
        "room_lab",
    ).all()
    serializer_class = TimetableEntrySerializer

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy", "check_conflicts"}:
            return [IsHODPrincipalOrAdmin()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = super().get_queryset()

        if is_admin(user) or is_principal(user):
            pass
        elif is_hod(user):
            qs = qs.filter(version__department__hod=user)
        elif is_teacher(user):
            qs = qs.filter(
                version__status=TimetableVersion.Status.PUBLISHED,
                teacher__user=user,
            )
        elif is_student(user) and hasattr(user, "student_profile") and user.student_profile.class_group_id:
            qs = qs.filter(
                version__status=TimetableVersion.Status.PUBLISHED,
                version__class_group_id=user.student_profile.class_group_id,
            )
        else:
            return qs.none()

        params = self.request.query_params
        if params.get("version"):
            qs = qs.filter(version_id=params["version"])
        if params.get("class_group"):
            qs = qs.filter(version__class_group_id=params["class_group"])
        if params.get("department"):
            qs = qs.filter(version__department_id=params["department"])
        if params.get("teacher"):
            qs = qs.filter(teacher_id=params["teacher"])
        if params.get("room_lab"):
            qs = qs.filter(room_lab_id=params["room_lab"])
        if params.get("day_of_week") is not None and params.get("day_of_week") != "":
            qs = qs.filter(day_of_week=params["day_of_week"])
        if params.get("period_slot"):
            qs = qs.filter(period_slot_id=params["period_slot"])
        if params.get("status"):
            qs = qs.filter(version__status=params["status"])
        return qs

    def perform_create(self, serializer):
        version = serializer.validated_data["version"]
        if not _can_manage_timetable_department(self.request.user, version.department):
            raise PermissionDenied("You can only add entries to your own department's timetable.")
        serializer.save()

    def perform_update(self, serializer):
        instance = self.get_object()
        if not _can_manage_timetable_department(self.request.user, instance.version.department):
            raise PermissionDenied("You can only edit entries in your own department's timetable.")
        serializer.save()

    def perform_destroy(self, instance):
        if not _can_manage_timetable_department(self.request.user, instance.version.department):
            raise PermissionDenied("You can only delete entries in your own department's timetable.")
        instance.delete()

    @action(detail=False, methods=["post"], url_path="check-conflicts")
    def check_conflicts(self, request):
        """Check whether a proposed slot assignment has teacher, room, or class conflicts."""
        ser = ConflictCheckSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        version = data["version"]
        if not _can_manage_timetable_department(request.user, version.department):
            raise PermissionDenied("You can only check conflicts for your own department.")
        conflicts = detect_entry_conflicts(
            version=version,
            day_of_week=data["day_of_week"],
            period_slot_id=data["period_slot"],
            teacher_id=data["teacher"],
            room_lab_id=data["room_lab"],
            exclude_entry_id=data.get("exclude_entry_id"),
        )
        return Response(
            {"has_conflicts": bool(conflicts), "conflicts": conflicts},
            status=status.HTTP_200_OK,
        )


class ScheduleView(APIView):
    """Daily/weekly timetable schedule endpoint scoped by role and optional filters."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        qs = TimetableEntry.objects.select_related(
            "version",
            "version__department",
            "version__class_group",
            "period_slot",
            "subject",
            "teacher",
            "teacher__user",
            "room_lab",
        )

        params = request.query_params
        version_id = params.get("version")

        if is_admin(user) or is_principal(user):
            if not version_id:
                qs = qs.filter(version__status=TimetableVersion.Status.PUBLISHED)
        elif is_hod(user):
            qs = qs.filter(version__department__hod=user)
            if not version_id:
                qs = qs.filter(version__status=TimetableVersion.Status.PUBLISHED)
        elif is_teacher(user):
            qs = qs.filter(
                version__status=TimetableVersion.Status.PUBLISHED,
                teacher__user=user,
            )
        elif is_student(user) and hasattr(user, "student_profile") and user.student_profile.class_group_id:
            qs = qs.filter(
                version__status=TimetableVersion.Status.PUBLISHED,
                version__class_group_id=user.student_profile.class_group_id,
            )
        else:
            qs = qs.none()

        if version_id:
            qs = qs.filter(version_id=version_id)
        if params.get("class_group"):
            qs = qs.filter(version__class_group_id=params["class_group"])
        if params.get("department"):
            qs = qs.filter(version__department_id=params["department"])
        if params.get("teacher"):
            qs = qs.filter(teacher_id=params["teacher"])
        if params.get("day_of_week") is not None and params.get("day_of_week") != "":
            qs = qs.filter(day_of_week=params["day_of_week"])

        qs = qs.order_by("day_of_week", "period_slot__period_number")
        serialized = TimetableEntrySerializer(qs, many=True).data

        by_day: dict[str, list] = defaultdict(list)
        for item in serialized:
            by_day[str(item["day_of_week"])].append(item)

        return Response(
            {
                "count": len(serialized),
                "entries": serialized,
                "by_day": dict(by_day),
            },
            status=status.HTTP_200_OK,
        )
