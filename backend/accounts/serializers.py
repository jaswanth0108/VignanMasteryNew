from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from accounts.models import PasswordResetRequest, User
from accounts.permissions import get_user_department


class UserSummarySerializer(serializers.ModelSerializer):
    department = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "login_id",
            "full_name",
            "email",
            "role",
            "is_active",
            "must_change_password",
            "date_joined",
            "department",
        ]
        read_only_fields = fields

    def get_department(self, obj):
        dept = get_user_department(obj)
        if dept is None:
            return None
        return {"id": dept.id, "code": dept.code, "name": dept.name}


class LoginSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=User.Role.choices)
    login_id = serializers.CharField(max_length=64)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    invalidate_other_sessions = serializers.BooleanField(required=False, default=False)


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        user = self.context.get("user")
        validate_password(value, user=user)
        return value


class ForgotPasswordSerializer(serializers.Serializer):
    login_id = serializers.CharField(max_length=64)
    role = serializers.ChoiceField(choices=User.Role.choices, required=False)


class ResetPasswordSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=128)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        validate_password(value)
        return value


class RecoveryRequestSerializer(serializers.Serializer):
    login_id = serializers.CharField(max_length=64)
    role = serializers.ChoiceField(choices=User.Role.choices, required=False)
    reason = serializers.CharField(max_length=1000, required=False, default="")


class AdminResetPasswordSerializer(serializers.Serializer):
    new_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )


class PasswordResetRequestListSerializer(serializers.ModelSerializer):
    login_id = serializers.CharField(source="user.login_id", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    role = serializers.CharField(source="user.role", read_only=True)

    class Meta:
        model = PasswordResetRequest
        fields = [
            "id",
            "login_id",
            "full_name",
            "role",
            "is_recovery_request",
            "reason",
            "used",
            "expires_at",
            "approved_by",
            "approved_at",
            "created_at",
        ]
