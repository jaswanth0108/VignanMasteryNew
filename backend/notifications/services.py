from typing import Iterable

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.db.models import Q
from django.utils import timezone

from notifications.models import Announcement, EmailDeliveryLog, Notification

User = get_user_model()


def notify_users(users: Iterable, title: str, body: str = "", link: str = "") -> list[Notification]:
    """Create in-app notifications for a collection of active users."""
    seen_ids: set[int] = set()
    to_create: list[Notification] = []
    for user in users:
        if user is None or not getattr(user, "is_active", True):
            continue
        uid = getattr(user, "pk", None)
        if uid is None or uid in seen_ids:
            continue
        seen_ids.add(uid)
        to_create.append(
            Notification(
                recipient=user,
                title=title[:255],
                body=body,
                link=link[:512] if link else "",
            )
        )
    if not to_create:
        return []
    return Notification.objects.bulk_create(to_create)


def send_email_with_log(
    recipient_email: str,
    subject: str,
    body: str,
    dedupe_key: str = "",
) -> EmailDeliveryLog:
    """Send an email via Django SMTP/backend and record the real outcome in EmailDeliveryLog."""
    if dedupe_key:
        existing_sent = EmailDeliveryLog.objects.filter(
            dedupe_key=dedupe_key,
            status=EmailDeliveryLog.Status.SENT,
        ).first()
        if existing_sent is not None:
            return existing_sent

    log = EmailDeliveryLog.objects.create(
        recipient_email=recipient_email,
        subject=subject[:255],
        status=EmailDeliveryLog.Status.QUEUED,
        dedupe_key=dedupe_key[:255] if dedupe_key else "",
    )

    try:
        send_mail(
            subject=subject,
            message=body,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[recipient_email],
            fail_silently=False,
        )
    except Exception as exc:
        log.status = EmailDeliveryLog.Status.FAILED
        log.error_message = str(exc)
        log.retries += 1
        log.save(update_fields=["status", "error_message", "retries"])
        return log

    log.status = EmailDeliveryLog.Status.SENT
    log.sent_at = timezone.now()
    log.error_message = ""
    log.save(update_fields=["status", "sent_at", "error_message"])
    return log


def resolve_announcement_recipients(announcement: Announcement):
    """Return the queryset of active Users targeted by an Announcement."""
    base_qs = User.objects.filter(is_active=True)
    scope = announcement.target_scope

    if scope == Announcement.TargetScope.ALL:
        return base_qs
    if scope == Announcement.TargetScope.STUDENTS:
        return base_qs.filter(role=User.Role.STUDENT)
    if scope == Announcement.TargetScope.TEACHERS:
        return base_qs.filter(role__in=[User.Role.TEACHER, User.Role.HOD])
    if scope == Announcement.TargetScope.DEPARTMENT and announcement.target_department_id:
        dept_id = announcement.target_department_id
        return base_qs.filter(
            Q(student_profile__department_id=dept_id)
            | Q(teacher_profile__department_id=dept_id)
            | Q(headed_departments__id=dept_id)
        ).distinct()
    if scope == Announcement.TargetScope.CLASS_GROUP and announcement.target_class_group_id:
        cg_id = announcement.target_class_group_id
        return base_qs.filter(
            Q(student_profile__class_group_id=cg_id)
            | Q(teacher_profile__subject_assignments__class_group_id=cg_id)
            | Q(teacher_profile__managed_classes__id=cg_id)
        ).distinct()
    return base_qs.none()


def publish_announcement(announcement: Announcement) -> int:
    """Publish an announcement and fan out in-app notifications to its target audience."""
    announcement.status = Announcement.Status.PUBLISHED
    announcement.save(update_fields=["status", "updated_at"])
    recipients = resolve_announcement_recipients(announcement)
    created = notify_users(
        recipients,
        title=announcement.title,
        body=announcement.body[:300],
        link="/portal/notifications",
    )
    return len(created)
