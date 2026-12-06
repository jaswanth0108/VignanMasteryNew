from django.conf import settings
from django.db import models

from academics.models import ClassGroup, Subject


class StudyMaterial(models.Model):
    """Academic study material uploaded by faculty/admin for class groups."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    subject = models.ForeignKey(
        Subject,
        on_delete=models.CASCADE,
        related_name="study_materials",
    )
    class_groups = models.ManyToManyField(
        ClassGroup,
        related_name="study_materials",
        blank=True,
    )
    file = models.FileField(upload_to="materials/%Y/%m/")
    file_size = models.PositiveBigIntegerField(default=0)
    mime_type = models.CharField(max_length=128, blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
        db_index=True,
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="uploaded_materials",
    )
    published_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.title} ({self.subject.code} - {self.status})"
