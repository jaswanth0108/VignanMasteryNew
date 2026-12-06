from django.db import transaction
from rest_framework import serializers

from questionbank.models import (
    CodingQuestionDetail,
    MCQQuestionDetail,
    Question,
    QuestionImportBatch,
    TestCase,
)


class TestCaseSerializer(serializers.ModelSerializer):
    """Full test case serializer for teachers/HODs/admins."""

    class Meta:
        model = TestCase
        fields = [
            "id",
            "input_data",
            "expected_output",
            "is_hidden",
            "weight",
            "order",
        ]


class PublicTestCaseSerializer(serializers.ModelSerializer):
    """Student-safe test case serializer (never used for hidden test cases)."""

    class Meta:
        model = TestCase
        fields = ["id", "input_data", "expected_output", "weight", "order"]


class CodingQuestionDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = CodingQuestionDetail
        fields = [
            "statement",
            "explanation",
            "io_format",
            "constraints",
            "sample_io",
            "hints",
            "allowed_languages",
            "time_limit_ms",
            "memory_limit_kb",
            "max_attempts",
        ]


class MCQQuestionDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = MCQQuestionDetail
        fields = [
            "statement",
            "options",
            "correct_answers",
            "explanation",
        ]


class StudentMCQQuestionDetailSerializer(serializers.ModelSerializer):
    """Student-safe MCQ detail: omits correct_answers and explanation."""

    class Meta:
        model = MCQQuestionDetail
        fields = ["statement", "options"]


class QuestionSerializer(serializers.ModelSerializer):
    """Full Question serializer for Teacher/HOD/Principal/Admin CRUD."""

    subject_name = serializers.CharField(source="subject.name", read_only=True, default="")
    subject_code = serializers.CharField(source="subject.code", read_only=True, default="")
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default="")
    coding_detail = CodingQuestionDetailSerializer(required=False, allow_null=True)
    mcq_detail = MCQQuestionDetailSerializer(required=False, allow_null=True)
    test_cases = TestCaseSerializer(many=True, required=False)

    class Meta:
        model = Question
        fields = [
            "id",
            "title",
            "question_type",
            "subject",
            "subject_name",
            "subject_code",
            "topic",
            "difficulty",
            "marks",
            "negative_marks",
            "status",
            "created_by",
            "created_by_name",
            "version",
            "created_at",
            "updated_at",
            "coding_detail",
            "mcq_detail",
            "test_cases",
        ]
        read_only_fields = ["id", "created_by", "version", "created_at", "updated_at"]

    def validate(self, attrs):
        qtype = attrs.get("question_type") or (self.instance.question_type if self.instance else None)
        if self.instance is None:
            if qtype == Question.QuestionType.CODING and "coding_detail" not in attrs:
                raise serializers.ValidationError(
                    {"coding_detail": "Coding questions require coding_detail."}
                )
            if qtype in {Question.QuestionType.MCQ_SINGLE, Question.QuestionType.MCQ_MULTI} and "mcq_detail" not in attrs:
                raise serializers.ValidationError(
                    {"mcq_detail": "MCQ questions require mcq_detail."}
                )
        mcq = attrs.get("mcq_detail")
        if mcq is not None:
            options = mcq.get("options") or []
            correct = mcq.get("correct_answers") or []
            if not options:
                raise serializers.ValidationError({"mcq_detail": "MCQ must have at least one option."})
            if not correct:
                raise serializers.ValidationError({"mcq_detail": "MCQ must specify correct_answers."})
            if qtype == Question.QuestionType.MCQ_SINGLE and len(correct) != 1:
                raise serializers.ValidationError(
                    {"mcq_detail": "Single-choice MCQ must have exactly 1 correct answer."}
                )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        coding_data = validated_data.pop("coding_detail", None)
        mcq_data = validated_data.pop("mcq_detail", None)
        test_cases_data = validated_data.pop("test_cases", [])

        request = self.context.get("request")
        if request and getattr(request, "user", None) and request.user.is_authenticated:
            validated_data["created_by"] = request.user

        question = Question.objects.create(**validated_data)

        if question.question_type == Question.QuestionType.CODING and coding_data is not None:
            CodingQuestionDetail.objects.create(question=question, **coding_data)
            for idx, tc in enumerate(test_cases_data):
                tc_copy = dict(tc)
                tc_copy.setdefault("order", idx)
                TestCase.objects.create(question=question, **tc_copy)
        elif question.question_type in {
            Question.QuestionType.MCQ_SINGLE,
            Question.QuestionType.MCQ_MULTI,
        } and mcq_data is not None:
            MCQQuestionDetail.objects.create(question=question, **mcq_data)

        return question

    @transaction.atomic
    def update(self, instance, validated_data):
        coding_data = validated_data.pop("coding_detail", None)
        mcq_data = validated_data.pop("mcq_detail", None)
        test_cases_data = validated_data.pop("test_cases", None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.version = instance.version + 1
        instance.save()

        if coding_data is not None and instance.question_type == Question.QuestionType.CODING:
            CodingQuestionDetail.objects.update_or_create(
                question=instance,
                defaults=coding_data,
            )

        if test_cases_data is not None and instance.question_type == Question.QuestionType.CODING:
            instance.test_cases.all().delete()
            for idx, tc in enumerate(test_cases_data):
                tc_copy = dict(tc)
                tc_copy.setdefault("order", idx)
                TestCase.objects.create(question=instance, **tc_copy)

        if mcq_data is not None and instance.question_type in {
            Question.QuestionType.MCQ_SINGLE,
            Question.QuestionType.MCQ_MULTI,
        }:
            MCQQuestionDetail.objects.update_or_create(
                question=instance,
                defaults=mcq_data,
            )

        return instance


class StudentQuestionSerializer(serializers.ModelSerializer):
    """Student-safe Question serializer used during exam delivery.

    NEVER exposes MCQ correct_answers, MCQ explanation, or hidden test cases.
    """

    coding_detail = CodingQuestionDetailSerializer(read_only=True)
    mcq_detail = StudentMCQQuestionDetailSerializer(read_only=True)
    public_test_cases = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = [
            "id",
            "title",
            "question_type",
            "topic",
            "difficulty",
            "marks",
            "negative_marks",
            "coding_detail",
            "mcq_detail",
            "public_test_cases",
        ]

    def get_public_test_cases(self, obj: Question):
        if obj.question_type != Question.QuestionType.CODING:
            return []
        qs = obj.test_cases.filter(is_hidden=False).order_by("order", "id")
        return PublicTestCaseSerializer(qs, many=True).data


class QuestionImportBatchSerializer(serializers.ModelSerializer):
    uploaded_by_name = serializers.CharField(source="uploaded_by.full_name", read_only=True, default="")
    subject_name = serializers.CharField(source="subject.name", read_only=True, default="")

    class Meta:
        model = QuestionImportBatch
        fields = [
            "id",
            "uploaded_by",
            "uploaded_by_name",
            "subject",
            "subject_name",
            "file_name",
            "file_type",
            "status",
            "extracted_items",
            "ocr_used",
            "created_at",
        ]
        read_only_fields = fields


class ApprovedImportItemSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=255)
    question_type = serializers.ChoiceField(choices=Question.QuestionType.choices)
    statement = serializers.CharField()
    topic = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    difficulty = serializers.ChoiceField(
        choices=Question.Difficulty.choices,
        required=False,
        default=Question.Difficulty.MEDIUM,
    )
    marks = serializers.DecimalField(max_digits=6, decimal_places=2, required=False, default=1)
    negative_marks = serializers.DecimalField(max_digits=6, decimal_places=2, required=False, default=0)
    status = serializers.ChoiceField(
        choices=[
            (Question.Status.DRAFT, "Draft"),
            (Question.Status.PUBLISHED, "Published"),
        ],
        required=False,
        default=Question.Status.DRAFT,
    )
    options = serializers.ListField(required=False, default=list)
    correct_answers = serializers.ListField(required=False, default=list)
    explanation = serializers.CharField(required=False, allow_blank=True, default="")
    allowed_languages = serializers.ListField(required=False, default=list)
    io_format = serializers.CharField(required=False, allow_blank=True, default="")
    constraints = serializers.CharField(required=False, allow_blank=True, default="")
    test_cases = TestCaseSerializer(many=True, required=False, default=list)

    def validate(self, attrs):
        qtype = attrs["question_type"]
        if qtype in {Question.QuestionType.MCQ_SINGLE, Question.QuestionType.MCQ_MULTI}:
            if not attrs.get("options"):
                raise serializers.ValidationError({"options": "MCQ items require at least one option."})
            if not attrs.get("correct_answers"):
                raise serializers.ValidationError({"correct_answers": "MCQ items require correct_answers."})
            if qtype == Question.QuestionType.MCQ_SINGLE and len(attrs["correct_answers"]) != 1:
                raise serializers.ValidationError(
                    {"correct_answers": "Single-choice MCQ must have exactly 1 correct answer."}
                )
        return attrs


class QuestionImportApproveSerializer(serializers.Serializer):
    subject = serializers.IntegerField(required=False, allow_null=True)
    items = ApprovedImportItemSerializer(many=True, min_length=1)
