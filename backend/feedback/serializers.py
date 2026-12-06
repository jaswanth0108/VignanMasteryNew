from rest_framework import serializers

from feedback.models import FeedbackAccessLog, FeedbackEntry


class FeedbackEntrySerializer(serializers.ModelSerializer):
    student_name = serializers.SerializerMethodField()
    department_name = serializers.CharField(
        source="department.name", read_only=True, default=None
    )
    target_teacher_name = serializers.CharField(
        source="target_teacher.user.full_name", read_only=True, default=None
    )
    target_subject_name = serializers.CharField(
        source="target_subject.name", read_only=True, default=None
    )

    class Meta:
        model = FeedbackEntry
        fields = [
            "id",
            "category",
            "rating",
            "description",
            "is_anonymous",
            "student",
            "student_name",
            "department",
            "department_name",
            "target_teacher",
            "target_teacher_name",
            "target_subject",
            "target_subject_name",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "student",
            "student_name",
            "department_name",
            "target_teacher_name",
            "target_subject_name",
            "created_at",
        ]

    def get_student_name(self, obj: FeedbackEntry) -> str | None:
        if obj.is_anonymous or obj.student is None:
            return None
        return obj.student.full_name

    def validate(self, attrs):
        category = attrs.get("category")
        is_anonymous = attrs.get("is_anonymous", False)
        if is_anonymous or category in FeedbackEntry.ANONYMOUS_CATEGORIES:
            attrs["is_anonymous"] = True
        return attrs

    def create(self, validated_data):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        is_anon = validated_data.get("is_anonymous", False) or (
            validated_data.get("category") in FeedbackEntry.ANONYMOUS_CATEGORIES
        )

        # Infer department if omitted
        if validated_data.get("department") is None:
            if validated_data.get("target_teacher") is not None:
                validated_data["department"] = validated_data["target_teacher"].department
            elif validated_data.get("target_subject") is not None:
                validated_data["department"] = validated_data["target_subject"].department
            elif user is not None and hasattr(user, "student_profile"):
                validated_data["department"] = user.student_profile.department

        if is_anon:
            validated_data["is_anonymous"] = True
            validated_data["student"] = None
        else:
            validated_data["student"] = user

        return super().create(validated_data)


class FeedbackAccessLogSerializer(serializers.ModelSerializer):
    user_login_id = serializers.CharField(source="user.login_id", read_only=True)

    class Meta:
        model = FeedbackAccessLog
        fields = ["id", "user", "user_login_id", "filters", "accessed_at"]
        read_only_fields = fields
