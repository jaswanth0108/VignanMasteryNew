import importlib
import logging
from typing import Any

from django.db.models import Q

from timetable.models import TimetableEntry, TimetableVersion

logger = logging.getLogger(__name__)

ACTIVE_STATUSES = (TimetableVersion.Status.DRAFT, TimetableVersion.Status.PUBLISHED)


def _format_conflict(
    conflict_type: str,
    entry: TimetableEntry,
    message: str,
) -> dict[str, Any]:
    return {
        "type": conflict_type,
        "day_of_week": entry.day_of_week,
        "period_slot": entry.period_slot_id,
        "period_number": entry.period_slot.period_number,
        "message": message,
        "conflicting_entry_id": entry.id,
        "conflicting_version_id": entry.version_id,
        "conflicting_class_group_id": entry.version.class_group_id,
        "conflicting_class_group": entry.version.class_group.name,
        "conflicting_status": entry.version.status,
    }


def detect_entry_conflicts(
    *,
    version: TimetableVersion,
    day_of_week: int,
    period_slot_id: int,
    teacher_id: int,
    room_lab_id: int,
    exclude_entry_id: int | None = None,
    published_only: bool = False,
) -> list[dict[str, Any]]:
    """
    Detect class_group, teacher, and room_lab double-bookings at (day_of_week, period_slot_id)
    across active (draft/published) or published versions.
    """
    conflicts: list[dict[str, Any]] = []

    # 1. Check same-version class_group slot collision
    same_version_qs = TimetableEntry.objects.select_related(
        "version__class_group", "period_slot", "teacher__user", "room_lab"
    ).filter(
        version=version,
        day_of_week=day_of_week,
        period_slot_id=period_slot_id,
    )
    if exclude_entry_id is not None:
        same_version_qs = same_version_qs.exclude(pk=exclude_entry_id)

    for existing in same_version_qs:
        conflicts.append(
            _format_conflict(
                "class_group",
                existing,
                (
                    f"Class group {version.class_group.name} already has {existing.subject.code} "
                    f"scheduled on day {day_of_week}, period {existing.period_slot.period_number}."
                ),
            )
        )

    # 2. Check teacher and room_lab collisions across other class groups' active/published versions
    statuses = (TimetableVersion.Status.PUBLISHED,) if published_only else ACTIVE_STATUSES
    other_entries = (
        TimetableEntry.objects.select_related(
            "version__class_group", "period_slot", "teacher__user", "room_lab"
        )
        .filter(
            version__status__in=statuses,
            day_of_week=day_of_week,
            period_slot_id=period_slot_id,
        )
        .exclude(version=version)
        .exclude(version__class_group_id=version.class_group_id)
        .filter(Q(teacher_id=teacher_id) | Q(room_lab_id=room_lab_id))
    )
    if exclude_entry_id is not None:
        other_entries = other_entries.exclude(pk=exclude_entry_id)

    for existing in other_entries:
        if existing.teacher_id == teacher_id:
            teacher_name = existing.teacher.user.full_name or existing.teacher.employee_id
            conflicts.append(
                _format_conflict(
                    "teacher",
                    existing,
                    (
                        f"Teacher {teacher_name} is already booked for {existing.version.class_group.name} "
                        f"on day {day_of_week}, period {existing.period_slot.period_number} "
                        f"({existing.version.status} v{existing.version.version_number})."
                    ),
                )
            )
        if existing.room_lab_id == room_lab_id:
            conflicts.append(
                _format_conflict(
                    "room_lab",
                    existing,
                    (
                        f"Room/Lab {existing.room_lab.code} is already booked by "
                        f"{existing.version.class_group.name} on day {day_of_week}, "
                        f"period {existing.period_slot.period_number} "
                        f"({existing.version.status} v{existing.version.version_number})."
                    ),
                )
            )

    return conflicts


def detect_version_conflicts(version: TimetableVersion) -> list[dict[str, Any]]:
    """Validate all entries of a TimetableVersion against published timetables of other classes."""
    all_conflicts: list[dict[str, Any]] = []
    entries = version.entries.select_related(
        "period_slot", "subject", "teacher__user", "room_lab"
    ).all()

    for entry in entries:
        entry_conflicts = detect_entry_conflicts(
            version=version,
            day_of_week=entry.day_of_week,
            period_slot_id=entry.period_slot_id,
            teacher_id=entry.teacher_id,
            room_lab_id=entry.room_lab_id,
            exclude_entry_id=entry.id,
            published_only=True,
        )
        all_conflicts.extend(entry_conflicts)

    return all_conflicts


def notify_timetable_published(version: TimetableVersion, actor=None) -> None:
    """Trigger change notifications if notifications.services is available."""
    try:
        notif_services = importlib.import_module("notifications.services")
    except ImportError:
        return

    try:
        if hasattr(notif_services, "notify_timetable_published"):
            notif_services.notify_timetable_published(version=version, actor=actor)
        elif hasattr(notif_services, "notify_users"):
            from accounts.models import User

            student_users = User.objects.filter(
                student_profile__class_group=version.class_group,
                is_active=True,
            )
            teacher_ids = version.entries.values_list("teacher__user_id", flat=True).distinct()
            teacher_users = User.objects.filter(id__in=teacher_ids, is_active=True)
            recipients = (student_users | teacher_users).distinct()
            notif_services.notify_users(
                users=recipients,
                title=f"Timetable Published: {version.class_group.name}",
                body=f"Timetable v{version.version_number} for {version.class_group.name} is now live.",
                link="/portal/student/timetable",
            )
        elif hasattr(notif_services, "notify_class_group"):
            notif_services.notify_class_group(
                class_group=version.class_group,
                title=f"Timetable Published: {version.class_group.name}",
                message=f"Timetable version {version.version_number} for {version.class_group.name} has been published.",
                notification_type="timetable_change",
                actor=actor,
            )
        elif hasattr(notif_services, "create_bulk_notifications"):
            from accounts.models import User

            student_users = User.objects.filter(
                student_profile__class_group=version.class_group,
                is_active=True,
            )
            teacher_ids = version.entries.values_list("teacher__user_id", flat=True).distinct()
            teacher_users = User.objects.filter(id__in=teacher_ids, is_active=True)
            recipients = (student_users | teacher_users).distinct()
            notif_services.create_bulk_notifications(
                recipients=recipients,
                title=f"Timetable Published: {version.class_group.name}",
                message=f"Timetable v{version.version_number} for {version.class_group.name} is now live.",
                category="timetable",
            )
    except Exception:
        logger.exception("Failed to send timetable publish notification for version %s", version.id)
