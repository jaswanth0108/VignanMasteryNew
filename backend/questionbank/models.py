from django.conf import settings
from django.db import models

from academics.models import Subject


class Question(models.Model):
    """Master question bank item supporting coding and single/multi-choice MCQs."""

    class QuestionType(models.TextChoices):
        CODING = "coding", "Coding"
        MCQ_SINGLE = "mcq_single", "MCQ (Single Choice)"
        MCQ_MULTI = "mcq_multi", "MCQ (Multiple Choice)"

    class Difficulty(models.TextChoices):
        EASY = "easy", "Easy"
        MEDIUM = "medium", "Medium"
        HARD = "hard", "Hard"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PENDING_APPROVAL = "pending_approval", "Pending Approval"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    title = models.CharField(max_length=255)
    question_type = models.CharField(
        max_length=20,
        choices=QuestionType.choices,
        default=QuestionType.CODING,
        db_index=True,
    )
    subject = models.ForeignKey(
        Subject,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="questions",
    )
    topic = models.CharField(max_length=150, blank=True, default="", db_index=True)
    difficulty = models.CharField(
        max_length=16,
        choices=Difficulty.choices,
        default=Difficulty.MEDIUM,
        db_index=True,
    )
    marks = models.DecimalField(max_digits=6, decimal_places=2, default=1.00)
    negative_marks = models.DecimalField(max_digits=6, decimal_places=2, default=0.00)
    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.DRAFT,
        db_index=True,
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_questions",
    )
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "id"]

    def __str__(self) -> str:
        return f"[{self.question_type}] {self.title} (v{self.version})"


class CodingQuestionDetail(models.Model):
    """Extended specification for coding questions."""

    question = models.OneToOneField(
        Question,
        on_delete=models.CASCADE,
        related_name="coding_detail",
    )
    statement = models.TextField()
    explanation = models.TextField(blank=True, default="")
    io_format = models.TextField(blank=True, default="")
    constraints = models.TextField(blank=True, default="")
    sample_io = models.JSONField(default=list, blank=True)
    hints = models.TextField(blank=True, default="")
    allowed_languages = models.JSONField(default=list, blank=True)
    time_limit_ms = models.PositiveIntegerField(default=2000)
    memory_limit_kb = models.PositiveIntegerField(default=262144)
    max_attempts = models.PositiveIntegerField(null=True, blank=True)

    def __str__(self) -> str:
        return f"CodingDetail({self.question_id})"


class TestCase(models.Model):
    """Public or hidden test case for a coding question."""

    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="test_cases",
    )
    input_data = models.TextField(blank=True, default="")
    expected_output = models.TextField(blank=True, default="")
    is_hidden = models.BooleanField(default=False, db_index=True)
    weight = models.DecimalField(max_digits=6, decimal_places=2, default=1.00)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self) -> str:
        kind = "hidden" if self.is_hidden else "public"
        return f"TestCase({self.question_id}, {kind}, #{self.order})"


class MCQQuestionDetail(models.Model):
    """Extended specification for single-choice and multi-choice MCQs."""

    question = models.OneToOneField(
        Question,
        on_delete=models.CASCADE,
        related_name="mcq_detail",
    )
    statement = models.TextField()
    options = models.JSONField(default=list)
    correct_answers = models.JSONField(default=list)
    explanation = models.TextField(blank=True, default="")

    def __str__(self) -> str:
        return f"MCQDetail({self.question_id})"


class QuestionImportBatch(models.Model):
    """Staging batch for Word/PDF/Scanned-PDF question imports awaiting teacher review."""

    class Status(models.TextChoices):
        PENDING_REVIEW = "pending_review", "Pending Review"
        COMPLETED = "completed", "Completed"

    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="question_import_batches",
    )
    subject = models.ForeignKey(
        Subject,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="question_import_batches",
    )
    file_name = models.CharField(max_length=255)
    file_type = models.CharField(max_length=32)
    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.PENDING_REVIEW,
        db_index=True,
    )
    extracted_items = models.JSONField(default=list, blank=True)
    ocr_used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"ImportBatch({self.id}, {self.file_name}, {self.status})"
