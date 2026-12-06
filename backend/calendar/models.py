from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from institution.models import Department


class CalendarEvent(models.Model):
    """Academic calendar event, holiday, or exam schedule entry."""

    class EventType(models.TextChoices):
        SEMESTER_DATE = "semester_date", "Semester Date"
        HOLIDAY = "holiday", "Holiday"
        INTERNAL_EXAM = "internal_exam", "Internal Exam"
        EXTERNAL_EXAM = "external_exam", "External Exam"
        LAB_EXAM = "lab_exam", "Lab Exam"
        EVENT = "event", "Event"

    class Scope(models.TextChoices):
        COLLEGE = "college", "College"
        DEPARTMENT = "department", "Department"

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    event_type = models.CharField(
        max_length=32,
        choices=EventType.choices,
        default=EventType.EVENT,
        db_index=True,
    )
    start_date = models.DateField(db_index=True)
    end_date = models.DateField(db_index=True)
    scope = models.CharField(
        max_length=20,
        choices=Scope.choices,
        default=Scope.COLLEGE,
        db_index=True,
    )
    department = models.ForeignKey(
        Department,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="calendar_events",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_calendar_events",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["start_date", "end_date", "title"]

    def clean(self) -> None:
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValidationError({"end_date": "End date cannot be before start date."})
        if self.scope == self.Scope.DEPARTMENT and self.department is None:
            raise ValidationError({"department": "Department is required for department-scoped events."})
        if self.scope == self.Scope.COLLEGE and self.department is not None:
            raise ValidationError({"department": "College-scoped events cannot be tied to a specific department."})

    def __str__(self) -> str:
        return f"{self.title} ({self.start_date} to {self.end_date})"
