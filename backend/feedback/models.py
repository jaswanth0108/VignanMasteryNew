from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from academics.models import Subject, TeacherProfile
from institution.models import Department


class FeedbackEntry(models.Model):
    """Institutional feedback entry with strict anonymous identity stripping."""

    class Category(models.TextChoices):
        TEACHER = "teacher", "Teacher"
        SUBJECT = "subject", "Subject/Course"
        LABORATORY = "laboratory", "Laboratory"
        INFRASTRUCTURE = "infrastructure", "Infrastructure"
        GENERAL = "general", "General College"
        ANON_SUGGESTION = "anon_suggestion", "Anonymous Suggestion"
        ANON_COMPLAINT = "anon_complaint", "Anonymous Complaint"

    ANONYMOUS_CATEGORIES = (
        Category.ANON_SUGGESTION,
        Category.ANON_COMPLAINT,
    )

    category = models.CharField(
        max_length=24,
        choices=Category.choices,
        db_index=True,
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)],
    )
    description = models.TextField()
    is_anonymous = models.BooleanField(default=False, db_index=True)
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="feedback_entries",
    )
    department = models.ForeignKey(
        Department,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="feedback_entries",
    )
    target_teacher = models.ForeignKey(
        TeacherProfile,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="feedback_entries",
    )
    target_subject = models.ForeignKey(
        Subject,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="feedback_entries",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        verbose_name_plural = "Feedback Entries"

    def save(self, *args, **kwargs):
        # CRITICAL INVARIANT: Never store student identity when anonymous or anon_* category.
        if self.is_anonymous or self.category in self.ANONYMOUS_CATEGORIES:
            self.is_anonymous = True
            self.student = None
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        anon_label = "anonymous" if self.is_anonymous else f"student={self.student_id}"
        return f"Feedback({self.category}, {self.rating}/5, {anon_label})"


class FeedbackAccessLog(models.Model):
    """Audit log recording every read/list access to feedback entries."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="feedback_access_logs",
    )
    filters = models.JSONField(default=dict, blank=True)
    accessed_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-accessed_at", "-id"]

    def __str__(self) -> str:
        return f"FeedbackAccessLog(user={self.user_id}, at={self.accessed_at})"
