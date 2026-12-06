from django.db import transaction
from rest_framework import serializers

from exams.models import (
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamBlueprintSection,
    ExamQuestion,
    ExamViolationEvent,
)
from questionbank.models import Question
from questionbank.serializers import QuestionSerializer, StudentQuestionSerializer


class ExamBlueprintSectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExamBlueprintSection
        fields = [
            "id",
            "name",
            "section_type",
            "order",
            "duration_minutes",
            "instructions",
        ]


class ExamQuestionSerializer(serializers.ModelSerializer):
    """Staff serializer for ExamQuestion."""

    question_detail = QuestionSerializer(source="question", read_only=True)
    effective_marks = serializers.SerializerMethodField()

    class Meta:
        model = ExamQuestion
        fields = [
            "id",
            "section",
            "question",
            "question_detail",
            "order",
            "marks_override",
            "effective_marks",
        ]

    def get_effective_marks(self, obj: ExamQuestion):
        return float(obj.effective_marks())


class StudentExamQuestionSerializer(serializers.ModelSerializer):
    """Student-safe serializer for ExamQuestion (strips hidden test cases & MCQ answers)."""

    question_detail = StudentQuestionSerializer(source="question", read_only=True)
    effective_marks = serializers.SerializerMethodField()

    class Meta:
        model = ExamQuestion
        fields = [
            "id",
            "section",
            "question",
            "question_detail",
            "order",
            "effective_marks",
        ]

    def get_effective_marks(self, obj: ExamQuestion):
        return float(obj.effective_marks())


class ExamSerializer(serializers.ModelSerializer):
    """Full Exam CRUD serializer for Teacher/HOD/Principal/Admin."""

    sections = ExamBlueprintSectionSerializer(many=True, required=False)
    exam_questions = ExamQuestionSerializer(many=True, required=False)
    subject_name = serializers.CharField(source="subject.name", read_only=True, default="")
    subject_code = serializers.CharField(source="subject.code", read_only=True, default="")
    department_code = serializers.CharField(source="department.code", read_only=True, default="")
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default="")

    class Meta:
        model = Exam
        fields = [
            "id",
            "title",
            "description",
            "instructions",
            "exam_type",
            "subject",
            "subject_name",
            "subject_code",
            "department",
            "department_code",
            "year_of_study",
            "semester",
            "section",
            "start_at",
            "end_at",
            "duration_minutes",
            "total_marks",
            "randomize_questions",
            "randomize_options",
            "negative_marking",
            "allowed_languages",
            "max_attempts",
            "security_mode",
            "leaderboard_visible",
            "result_published",
            "status",
            "created_by",
            "created_by_name",
            "created_at",
            "updated_at",
            "sections",
            "exam_questions",
        ]
        read_only_fields = ["id", "created_by", "created_at", "updated_at"]

    def validate(self, attrs):
        start_at = attrs.get("start_at") or (self.instance.start_at if self.instance else None)
        end_at = attrs.get("end_at") or (self.instance.end_at if self.instance else None)
        if start_at and end_at and end_at <= start_at:
            raise serializers.ValidationError({"end_at": "end_at must be after start_at."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        sections_data = validated_data.pop("sections", [])
        questions_data = validated_data.pop("exam_questions", [])

        request = self.context.get("request")
        if request and getattr(request, "user", None) and request.user.is_authenticated:
            validated_data["created_by"] = request.user

        exam = Exam.objects.create(**validated_data)

        for idx, sec in enumerate(sections_data):
            sec_copy = dict(sec)
            sec_copy.setdefault("order", idx)
            ExamBlueprintSection.objects.create(exam=exam, **sec_copy)

        total = 0
        for idx, eq in enumerate(questions_data):
            eq_copy = dict(eq)
            eq_copy.setdefault("order", idx)
            obj = ExamQuestion.objects.create(exam=exam, **eq_copy)
            total += float(obj.effective_marks())

        if questions_data and not exam.total_marks:
            exam.total_marks = total
            exam.save(update_fields=["total_marks"])

        return exam

    @transaction.atomic
    def update(self, instance, validated_data):
        sections_data = validated_data.pop("sections", None)
        questions_data = validated_data.pop("exam_questions", None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if sections_data is not None:
            instance.sections.all().delete()
            for idx, sec in enumerate(sections_data):
                sec_copy = dict(sec)
                sec_copy.setdefault("order", idx)
                ExamBlueprintSection.objects.create(exam=instance, **sec_copy)

        if questions_data is not None:
            instance.exam_questions.all().delete()
            total = 0
            for idx, eq in enumerate(questions_data):
                eq_copy = dict(eq)
                eq_copy.setdefault("order", idx)
                obj = ExamQuestion.objects.create(exam=instance, **eq_copy)
                total += float(obj.effective_marks())
            if not validated_data.get("total_marks"):
                instance.total_marks = total
                instance.save(update_fields=["total_marks"])

        return instance


class StudentExamListSerializer(serializers.ModelSerializer):
    """Student-facing exam summary (never leaks question bank answers)."""

    subject_name = serializers.CharField(source="subject.name", read_only=True, default="")
    subject_code = serializers.CharField(source="subject.code", read_only=True, default="")
    my_attempts_count = serializers.SerializerMethodField()
    active_attempt_id = serializers.SerializerMethodField()
    latest_attempt_status = serializers.SerializerMethodField()
    my_score = serializers.SerializerMethodField()

    class Meta:
        model = Exam
        fields = [
            "id",
            "title",
            "description",
            "instructions",
            "exam_type",
            "subject",
            "subject_name",
            "subject_code",
            "start_at",
            "end_at",
            "duration_minutes",
            "total_marks",
            "negative_marking",
            "allowed_languages",
            "max_attempts",
            "security_mode",
            "leaderboard_visible",
            "result_published",
            "status",
            "my_attempts_count",
            "active_attempt_id",
            "latest_attempt_status",
            "my_score",
        ]

    def _get_student_attempts(self, obj: Exam):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return []
        return list(obj.attempts.filter(student=request.user).order_by("-started_at", "-id"))

    def get_my_attempts_count(self, obj: Exam) -> int:
        return len(self._get_student_attempts(obj))

    def get_active_attempt_id(self, obj: Exam):
        for att in self._get_student_attempts(obj):
            if att.status == ExamAttempt.Status.IN_PROGRESS:
                return att.id
        return None

    def get_latest_attempt_status(self, obj: Exam):
        attempts = self._get_student_attempts(obj)
        return attempts[0].status if attempts else None

    def get_my_score(self, obj: Exam):
        if not obj.result_published and obj.status != Exam.Status.RELEASED:
            return None
        attempts = self._get_student_attempts(obj)
        if not attempts:
            return None
        return float(attempts[0].total_score)


class ExamAnswerSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExamAnswer
        fields = [
            "id",
            "question",
            "mcq_selected",
            "code_draft",
            "language",
            "is_marked_for_review",
            "is_saved",
            "last_saved_at",
            "score",
        ]
        read_only_fields = ["id", "is_saved", "last_saved_at", "score"]


class StudentExamAnswerSerializer(serializers.ModelSerializer):
    """Student-safe answer serializer (hides score until results are released)."""

    class Meta:
        model = ExamAnswer
        fields = [
            "id",
            "question",
            "mcq_selected",
            "code_draft",
            "language",
            "is_marked_for_review",
            "is_saved",
            "last_saved_at",
        ]


class ExamViolationEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExamViolationEvent
        fields = [
            "id",
            "event_type",
            "strike_number",
            "details",
            "occurred_at",
        ]
        read_only_fields = ["id", "strike_number", "occurred_at"]


class ExamAttemptSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.full_name", read_only=True)
    student_login_id = serializers.CharField(source="student.login_id", read_only=True)

    class Meta:
        model = ExamAttempt
        fields = [
            "id",
            "exam",
            "student",
            "student_name",
            "student_login_id",
            "attempt_number",
            "started_at",
            "server_deadline",
            "submitted_at",
            "submit_reason",
            "status",
            "is_flagged",
            "total_score",
            "coding_score",
            "mcq_score",
            "lab_manual_marks",
            "viva_marks",
            "practical_marks",
            "question_order",
        ]
        read_only_fields = fields


class LabMarksSerializer(serializers.Serializer):
    lab_manual_marks = serializers.DecimalField(max_digits=7, decimal_places=2, required=False)
    viva_marks = serializers.DecimalField(max_digits=7, decimal_places=2, required=False)
    practical_marks = serializers.DecimalField(max_digits=7, decimal_places=2, required=False)
