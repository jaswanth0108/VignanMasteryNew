from rest_framework import serializers

from .models import CodeSubmission, TestCaseResult


class PracticeRunSerializer(serializers.Serializer):
    language = serializers.ChoiceField(choices=CodeSubmission.Language.choices)
    source_code = serializers.CharField(allow_blank=False, trim_whitespace=False)
    stdin = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        trim_whitespace=False,
    )


class CodeSubmissionSerializer(serializers.ModelSerializer):
    class Meta:
        model = CodeSubmission
        fields = [
            "id",
            "question_id",
            "attempt_id",
            "language",
            "source_code",
            "stdin",
            "is_practice",
            "judge0_token",
            "status",
            "stdout",
            "stderr",
            "compile_output",
            "execution_time_ms",
            "memory_kb",
            "passed_tests",
            "total_tests",
            "score",
            "created_at",
        ]
        read_only_fields = fields


class TestCaseResultPublicSerializer(serializers.ModelSerializer):
    """Masks stdout/stderr for hidden test cases so students never see hidden I/O."""

    stdout = serializers.SerializerMethodField()
    stderr = serializers.SerializerMethodField()

    class Meta:
        model = TestCaseResult
        fields = [
            "id",
            "test_case_id",
            "is_hidden",
            "passed",
            "status",
            "stdout",
            "stderr",
            "time_ms",
            "memory_kb",
        ]

    def get_stdout(self, obj: TestCaseResult) -> str:
        return "" if obj.is_hidden else obj.stdout

    def get_stderr(self, obj: TestCaseResult) -> str:
        return "" if obj.is_hidden else obj.stderr
