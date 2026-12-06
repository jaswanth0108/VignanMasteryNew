from django.conf import settings
from django.db import models
from django.utils import timezone


class AttendanceRecord(models.Model):
    """Cached attendance snapshot for a student from an AttendanceProvider."""

    student = models.ForeignKey(
        "academics.StudentProfile",
        on_delete=models.CASCADE,
        related_name="attendance_records",
    )
    reg_no = models.CharField(max_length=64, db_index=True)
    provider = models.CharField(max_length=64, default="demo")
    is_demo = models.BooleanField(default=True)
    overall_pct = models.FloatField(default=0.0)
    attended = models.PositiveIntegerField(default=0)
    held = models.PositiveIntegerField(default=0)
    skippable = models.PositiveIntegerField(default=0)
    subject_wise = models.JSONField(default=list, blank=True)
    daily_history = models.JSONField(default=list, blank=True)
    period_wise = models.JSONField(default=list, blank=True)
    synced_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-synced_at"]

    def __str__(self) -> str:
        return f"{self.reg_no} ({self.overall_pct:.1f}% via {self.provider})"


class AttendanceAccessLog(models.Model):
    """Audit trail of every attendance view, refresh, or sync failure."""

    class Status(models.TextChoices):
        SUCCESS = "SUCCESS", "Success"
        ERROR = "ERROR", "Error"
        THROTTLED = "THROTTLED", "Throttled"
        MISMATCH = "MISMATCH", "Reg No Mismatch"

    student = models.ForeignKey(
        "academics.StudentProfile",
        on_delete=models.CASCADE,
        related_name="attendance_access_logs",
    )
    accessed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="attendance_access_logs",
    )
    provider = models.CharField(max_length=64, default="demo")
    status = models.CharField(max_length=32, choices=Status.choices, default=Status.SUCCESS)
    error_message = models.TextField(blank=True, default="")
    timestamp = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-timestamp"]

    def __str__(self) -> str:
        return f"{self.student.reg_no} [{self.provider}] {self.status}"
