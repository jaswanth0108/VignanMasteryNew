from django.conf import settings
from django.db import models

from academics.models import Semester, Subject
from institution.models import Department
from questionbank.models import Question


class Exam(models.Model):
    """Examination, lab assessment, or timed coding contest."""

    class ExamType(models.TextChoices):
        CODING = "coding", "Coding"
        MCQ = "mcq", "MCQ"
        C_LAB = "c_lab", "C Programming Lab"
        JAVA_LAB = "java_lab", "Java Programming Lab"
        PROG_LAB = "prog_lab", "Programming Lab"
        COMBINED = "combined", "Combined (MCQ + Coding)"
        INTERNAL = "internal", "Internal Exam"
        EXTERNAL = "external", "External Exam"
        TIMED_CONTEST = "timed_contest", "Timed Coding Contest"
        CUSTOM = "custom", "Custom"

    class SecurityMode(models.TextChoices):
        STANDARD = "standard", "Standard Browser Guard"
        SEB = "seb", "Safe Exam Browser (SEB)"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SCHEDULED = "scheduled", "Scheduled"
        PUBLISHED = "published", "Published"
        PAUSED = "paused", "Paused"
        CANCELLED = "cancelled", "Cancelled"
        CLOSED = "closed", "Closed"
        EVALUATED = "evaluated", "Evaluated"
        RELEASED = "released", "Results Released"

    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    instructions = models.TextField(blank=True, default="")
    exam_type = models.CharField(
        max_length=24,
        choices=ExamType.choices,
        default=ExamType.COMBINED,
        db_index=True,
    )
    subject = models.ForeignKey(
        Subject,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="exams",
    )
    department = models.ForeignKey(
        Department,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="exams",
    )
    year_of_study = models.PositiveSmallIntegerField(null=True, blank=True)
    semester = models.ForeignKey(
        Semester,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="exams",
    )
    section = models.CharField(max_length=16, blank=True, default="")
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    duration_minutes = models.PositiveIntegerField(default=60)
    total_marks = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    randomize_questions = models.BooleanField(default=False)
    randomize_options = models.BooleanField(default=False)
    negative_marking = models.BooleanField(default=False)
    allowed_languages = models.JSONField(default=list, blank=True)
    max_attempts = models.PositiveIntegerField(default=1)
    security_mode = models.CharField(
        max_length=16,
        choices=SecurityMode.choices,
        default=SecurityMode.STANDARD,
    )
    leaderboard_visible = models.BooleanField(default=True)
    result_published = models.BooleanField(default=False)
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
        related_name="created_exams",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-start_at", "-id"]

    def __str__(self) -> str:
        return f"{self.title} ({self.exam_type} - {self.status})"


class ExamBlueprintSection(models.Model):
    """Logical section within a combined exam or contest (e.g., Section A MCQ, Section B Coding)."""

    class SectionType(models.TextChoices):
        MCQ = "mcq", "MCQ"
        CODING = "coding", "Coding"
        LAB = "lab", "Lab"
        GENERAL = "general", "General"

    exam = models.ForeignKey(
        Exam,
        on_delete=models.CASCADE,
        related_name="sections",
    )
    name = models.CharField(max_length=120)
    section_type = models.CharField(
        max_length=20,
        choices=SectionType.choices,
        default=SectionType.GENERAL,
    )
    order = models.PositiveIntegerField(default=0)
    duration_minutes = models.PositiveIntegerField(null=True, blank=True)
    instructions = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return f"{self.exam.title} - {self.name}"


class ExamQuestion(models.Model):
    """Links a Question from the bank to an Exam (and optional section) with order & marks override."""

    exam = models.ForeignKey(
        Exam,
        on_delete=models.CASCADE,
        related_name="exam_questions",
    )
    section = models.ForeignKey(
        ExamBlueprintSection,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="section_questions",
    )
    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="exam_usages",
    )
    order = models.PositiveIntegerField(default=0)
    marks_override = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["order", "id"]
        unique_together = ("exam", "question")

    def effective_marks(self):
        return self.marks_override if self.marks_override is not None else self.question.marks

    def __str__(self) -> str:
        return f"Exam({self.exam_id}) Q({self.question_id}) #{self.order}"


class ExamAttempt(models.Model):
    """A student's timed attempt on an Exam."""

    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "In Progress"
        SUBMITTED = "submitted", "Submitted"
        AUTO_SUBMITTED = "auto_submitted", "Auto-Submitted"
        EVALUATED = "evaluated", "Evaluated"

    exam = models.ForeignKey(
        Exam,
        on_delete=models.CASCADE,
        related_name="attempts",
    )
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="exam_attempts",
    )
    attempt_number = models.PositiveIntegerField(default=1)
    started_at = models.DateTimeField(auto_now_add=True)
    server_deadline = models.DateTimeField()
    submitted_at = models.DateTimeField(null=True, blank=True)
    submit_reason = models.CharField(max_length=64, blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.IN_PROGRESS,
        db_index=True,
    )
    is_flagged = models.BooleanField(default=False)
    total_score = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    coding_score = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    mcq_score = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    lab_manual_marks = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    viva_marks = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    practical_marks = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    question_order = models.JSONField(default=list, blank=True)
    option_order = models.JSONField(default=dict, blank=True)
    session_token = models.CharField(max_length=128, blank=True, default="")

    class Meta:
        ordering = ["-started_at", "-id"]

    def __str__(self) -> str:
        return f"Attempt({self.id}) Exam({self.exam_id}) Student({self.student_id}) [{self.status}]"


class ExamAnswer(models.Model):
    """Saved answer/draft for a specific question within an ExamAttempt."""

    attempt = models.ForeignKey(
        ExamAttempt,
        on_delete=models.CASCADE,
        related_name="answers",
    )
    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="exam_answers",
    )
    mcq_selected = models.JSONField(default=list, blank=True)
    code_draft = models.TextField(blank=True, default="")
    language = models.CharField(max_length=32, blank=True, default="python")
    is_marked_for_review = models.BooleanField(default=False)
    is_saved = models.BooleanField(default=False)
    last_saved_at = models.DateTimeField(auto_now=True)
    score = models.DecimalField(max_digits=7, decimal_places=2, default=0)

    class Meta:
        ordering = ["id"]
        unique_together = ("attempt", "question")

    def __str__(self) -> str:
        return f"Answer(attempt={self.attempt_id}, q={self.question_id})"


class ExamViolationEvent(models.Model):
    """Detected browser/proctoring event during an ExamAttempt."""

    class EventType(models.TextChoices):
        FULLSCREEN_EXIT = "fullscreen_exit", "Fullscreen Exit"
        TAB_SWITCH = "tab_switch", "Tab Switch"
        BLUR = "blur", "Window Blur"
        COPY_PASTE = "copy_paste", "Copy/Paste"
        RIGHT_CLICK = "right_click", "Right Click"
        DEVTOOLS = "devtools", "DevTools Attempt"
        DUPLICATE_SESSION = "duplicate_session", "Duplicate Session"
        REFRESH = "refresh", "Page Refresh"

    attempt = models.ForeignKey(
        ExamAttempt,
        on_delete=models.CASCADE,
        related_name="violations",
    )
    event_type = models.CharField(
        max_length=32,
        choices=EventType.choices,
        db_index=True,
    )
    strike_number = models.PositiveIntegerField(default=0)
    details = models.JSONField(default=dict, blank=True)
    occurred_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["occurred_at", "id"]

    def __str__(self) -> str:
        return f"Violation({self.event_type}, strike={self.strike_number}, attempt={self.attempt_id})"
