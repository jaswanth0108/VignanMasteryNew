from django.conf import settings
from django.db import models

from academics.models import ClassGroup
from institution.models import Department


class Announcement(models.Model):
    """Institutional, department, or class-level announcement."""

    class Category(models.TextChoices):
        COLLEGE = "college", "College"
        DEPARTMENT = "department", "Department"
        CLASS = "class", "Class"
        EXAM = "exam", "Exam"
        CONTEST = "contest", "Contest"
        CALENDAR = "calendar", "Calendar"

    class TargetScope(models.TextChoices):
        ALL = "all", "All Users"
        STUDENTS = "students", "All Students"
        TEACHERS = "teachers", "All Teachers"
        DEPARTMENT = "department", "Department"
        CLASS_GROUP = "class_group", "Class Group"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SCHEDULED = "scheduled", "Scheduled"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    title = models.CharField(max_length=255)
    body = models.TextField()
    category = models.CharField(
        max_length=20,
        choices=Category.choices,
        default=Category.COLLEGE,
        db_index=True,
    )
    target_scope = models.CharField(
        max_length=20,
        choices=TargetScope.choices,
        default=TargetScope.ALL,
        db_index=True,
    )
    target_department = models.ForeignKey(
        Department,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="announcements",
    )
    target_class_group = models.ForeignKey(
        ClassGroup,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="announcements",
    )
    attachment = models.FileField(
        upload_to="announcements/%Y/%m/",
        null=True,
        blank=True,
    )
    scheduled_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
        db_index=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_announcements",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"[{self.category}/{self.status}] {self.title}"


class Notification(models.Model):
    """In-app notification delivered to a specific user."""

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    title = models.CharField(max_length=255)
    body = models.TextField(blank=True, default="")
    link = models.CharField(max_length=512, blank=True, default="")
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        state = "read" if self.is_read else "unread"
        return f"Notification({self.recipient_id}, {state}): {self.title}"


class EmailDeliveryLog(models.Model):
    """Persistent log of SMTP/Mailpit email delivery attempts (never faked)."""

    class Status(models.TextChoices):
        QUEUED = "queued", "Queued"
        SENT = "sent", "Sent"
        FAILED = "failed", "Failed"

    recipient_email = models.EmailField(db_index=True)
    subject = models.CharField(max_length=255)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.QUEUED,
        db_index=True,
    )
    error_message = models.TextField(blank=True, default="")
    retries = models.PositiveSmallIntegerField(default=0)
    dedupe_key = models.CharField(max_length=255, blank=True, default="", db_index=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"Email({self.recipient_email}, {self.status}): {self.subject}"
