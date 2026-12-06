from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from academics.models import ClassGroup, Subject, TeacherProfile
from institution.models import Department


class PeriodSlot(models.Model):
    """Defines a standard bell/period slot in the daily college schedule."""

    period_number = models.PositiveSmallIntegerField(unique=True)
    start_time = models.TimeField()
    end_time = models.TimeField()
    label = models.CharField(max_length=50, blank=True, default="")

    class Meta:
        ordering = ["period_number"]

    def clean(self) -> None:
        if self.start_time and self.end_time and self.end_time <= self.start_time:
            raise ValidationError({"end_time": "End time must be after start time."})

    def __str__(self) -> str:
        display = self.label or f"Period {self.period_number}"
        return f"{display} ({self.start_time:%H:%M}-{self.end_time:%H:%M})"


class RoomLab(models.Model):
    """Physical classroom or laboratory available for timetabling."""

    class RoomType(models.TextChoices):
        CLASSROOM = "classroom", "Classroom"
        LAB = "lab", "Lab"

    code = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=150)
    room_type = models.CharField(
        max_length=20,
        choices=RoomType.choices,
        default=RoomType.CLASSROOM,
    )
    capacity = models.PositiveIntegerField(default=60)
    department = models.ForeignKey(
        Department,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="rooms_labs",
    )

    class Meta:
        ordering = ["code"]
        verbose_name = "Room / Lab"
        verbose_name_plural = "Rooms / Labs"

    def __str__(self) -> str:
        return f"{self.code} - {self.name} ({self.room_type})"


class TimetableVersion(models.Model):
    """Versioned timetable container for a class group."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    department = models.ForeignKey(
        Department,
        on_delete=models.CASCADE,
        related_name="timetable_versions",
    )
    class_group = models.ForeignKey(
        ClassGroup,
        on_delete=models.CASCADE,
        related_name="timetable_versions",
    )
    version_number = models.PositiveIntegerField(default=1)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
        db_index=True,
    )
    published_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_timetable_versions",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-version_number", "-created_at"]
        unique_together = ("class_group", "version_number")

    def __str__(self) -> str:
        return f"{self.class_group.name} v{self.version_number} ({self.status})"


class TimetableEntry(models.Model):
    """Single scheduled class/lab slot within a TimetableVersion."""

    DAY_CHOICES = [
        (0, "Monday"),
        (1, "Tuesday"),
        (2, "Wednesday"),
        (3, "Thursday"),
        (4, "Friday"),
        (5, "Saturday"),
    ]

    version = models.ForeignKey(
        TimetableVersion,
        on_delete=models.CASCADE,
        related_name="entries",
    )
    day_of_week = models.PositiveSmallIntegerField(choices=DAY_CHOICES, db_index=True)
    period_slot = models.ForeignKey(
        PeriodSlot,
        on_delete=models.PROTECT,
        related_name="timetable_entries",
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.PROTECT,
        related_name="timetable_entries",
    )
    teacher = models.ForeignKey(
        TeacherProfile,
        on_delete=models.PROTECT,
        related_name="timetable_entries",
    )
    room_lab = models.ForeignKey(
        RoomLab,
        on_delete=models.PROTECT,
        related_name="timetable_entries",
    )

    class Meta:
        ordering = ["day_of_week", "period_slot__period_number"]
        unique_together = ("version", "day_of_week", "period_slot")
        verbose_name_plural = "Timetable entries"

    def clean(self) -> None:
        if self.day_of_week is not None and not (0 <= self.day_of_week <= 5):
            raise ValidationError({"day_of_week": "day_of_week must be between 0 (Monday) and 5 (Saturday)."})

    def __str__(self) -> str:
        return f"{self.version.class_group.name} | Day {self.day_of_week} P{self.period_slot.period_number} - {self.subject.code}"
