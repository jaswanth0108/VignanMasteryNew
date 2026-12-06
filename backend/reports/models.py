from django.conf import settings
from django.db import models


class ReportJob(models.Model):
    """Tracks generated/exported report requests for auditing and history."""

    class ReportType(models.TextChoices):
        STUDENT_SUMMARY = "student_summary", "Student Summary"
        STUDENT_REPORT_CARD = "student_report_card", "Student Report Card"
        EXAM_ANALYTICS = "exam_analytics", "Exam Analytics"
        EXAM_EXPORT = "exam_export", "Exam Export"

    class Format(models.TextChoices):
        PDF = "pdf", "PDF"
        XLSX = "xlsx", "Excel (XLSX)"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        COMPLETED = "completed", "Completed"
        FAILED = "failed", "Failed"

    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="report_jobs",
    )
    report_type = models.CharField(
        max_length=32,
        choices=ReportType.choices,
        db_index=True,
    )
    format = models.CharField(
        max_length=10,
        choices=Format.choices,
        default=Format.PDF,
    )
    filters = models.JSONField(default=dict, blank=True)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"ReportJob({self.id}, {self.report_type}, {self.format}, {self.status})"
