from django.contrib.auth import get_user_model
from rest_framework import serializers

from institution.models import Department, SystemConfig

User = get_user_model()


class DepartmentSerializer(serializers.ModelSerializer):
    hod_login_id = serializers.CharField(source="hod.login_id", read_only=True, default=None)
    hod_name = serializers.CharField(source="hod.full_name", read_only=True, default=None)
    student_count = serializers.IntegerField(source="students.count", read_only=True)
    teacher_count = serializers.IntegerField(source="teachers.count", read_only=True)

    class Meta:
        model = Department
        fields = [
            "id",
            "code",
            "name",
            "hod",
            "hod_login_id",
            "hod_name",
            "student_count",
            "teacher_count",
        ]


class AssignHODSerializer(serializers.Serializer):
    hod_id = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(role=User.Role.HOD, is_active=True),
        allow_null=True,
        required=True,
    )


class SystemConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemConfig
        fields = [
            "id",
            "demo_mode",
            "leaderboard_tie_break",
            "leaderboard_display_policy",
            "enable_ocr",
            "attendance_provider",
            "college_name",
            "updated_at",
        ]
        read_only_fields = ["id", "updated_at"]
