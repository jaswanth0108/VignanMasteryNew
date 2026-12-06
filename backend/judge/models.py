from django.conf import settings
from django.db import models


class CodeSubmission(models.Model):
    """Stores a practice or exam coding submission and its Judge0 execution summary."""

    class Language(models.TextChoices):
        C = "c", "C"
        CPP = "cpp", "C++"
        JAVA = "java", "Java"
        PYTHON = "python", "Python"

    class Status(models.TextChoices):
        QUEUED = "queued", "Queued"
        RUNNING = "running", "Running"
        ACCEPTED = "accepted", "Accepted"
        WRONG_ANSWER = "wrong_answer", "Wrong Answer"
        COMPILE_ERROR = "compile_error", "Compile Error"
        RUNTIME_ERROR = "runtime_error", "Runtime Error"
        TIME_LIMIT_EXCEEDED = "time_limit_exceeded", "Time Limit Exceeded"
        MEMORY_LIMIT_EXCEEDED = "memory_limit_exceeded", "Memory Limit Exceeded"
        INTERNAL_ERROR = "internal_error", "Internal Error"

    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="code_submissions",
    )
    # Integer IDs avoid circular migration dependencies with questionbank/exams.
    question_id = models.PositiveIntegerField(null=True, blank=True, db_index=True)
    attempt_id = models.PositiveIntegerField(null=True, blank=True, db_index=True)
    language = models.CharField(max_length=16, choices=Language.choices)
    source_code = models.TextField()
    stdin = models.TextField(blank=True, default="")
    is_practice = models.BooleanField(default=False, db_index=True)
    judge0_token = models.CharField(max_length=128, blank=True, default="")
    status = models.CharField(
        max_length=32,
        choices=Status.choices,
        default=Status.QUEUED,
        db_index=True,
    )
    stdout = models.TextField(blank=True, default="")
    stderr = models.TextField(blank=True, default="")
    compile_output = models.TextField(blank=True, default="")
    execution_time_ms = models.FloatField(null=True, blank=True)
    memory_kb = models.PositiveIntegerField(null=True, blank=True)
    passed_tests = models.PositiveIntegerField(default=0)
    total_tests = models.PositiveIntegerField(default=0)
    score = models.FloatField(default=0.0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"CodeSubmission({self.id}, {self.language}, {self.status})"


class TestCaseResult(models.Model):
    """Per-test-case execution outcome for a CodeSubmission."""

    submission = models.ForeignKey(
        CodeSubmission,
        on_delete=models.CASCADE,
        related_name="test_results",
    )
    test_case_id = models.PositiveIntegerField(db_index=True)
    is_hidden = models.BooleanField(default=False)
    passed = models.BooleanField(default=False)
    status = models.CharField(
        max_length=32,
        choices=CodeSubmission.Status.choices,
        default=CodeSubmission.Status.QUEUED,
    )
    stdout = models.TextField(blank=True, default="")
    stderr = models.TextField(blank=True, default="")
    time_ms = models.FloatField(null=True, blank=True)
    memory_kb = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return f"TestCaseResult(sub={self.submission_id}, tc={self.test_case_id}, passed={self.passed})"
