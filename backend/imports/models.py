import uuid

from django.conf import settings
from django.db import models


class StudentImportBatch(models.Model):
    """Tracks an uploaded Excel student import batch and its validation/import state."""

    class Status(models.TextChoices):
        UPLOADED = "UPLOADED", "Uploaded"
        PREVIEWED = "PREVIEWED", "Previewed"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="student_import_batches",
    )
    file = models.FileField(upload_to="imports/students/%Y/%m/")
    original_filename = models.CharField(max_length=255)
    sheet_names = models.JSONField(default=list)
    selected_sheet = models.CharField(max_length=255, blank=True, default="")
    column_mapping = models.JSONField(default=dict)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.UPLOADED)
    valid_rows = models.JSONField(default=list)
    invalid_rows = models.JSONField(default=list)
    created_count = models.PositiveIntegerField(default=0)
    updated_count = models.PositiveIntegerField(default=0)
    error_report_file = models.FileField(
        upload_to="imports/error_reports/%Y/%m/",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"ImportBatch {self.id} ({self.original_filename} - {self.status})"
