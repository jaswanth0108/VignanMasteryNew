from rest_framework import serializers

from accounts.models import User
from accounts.permissions import get_teacher_assigned_class_ids, get_user_department
from notifications.models import Announcement, EmailDeliveryLog, Notification


class AnnouncementSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default="")
    target_department_name = serializers.CharField(
        source="target_department.name", read_only=True, default=None
    )
    target_class_group_name = serializers.CharField(
        source="target_class_group.name", read_only=True, default=None
    )

    class Meta:
        model = Announcement
        fields = [
            "id",
            "title",
            "body",
            "category",
            "target_scope",
            "target_department",
            "target_department_name",
            "target_class_group",
            "target_class_group_name",
            "attachment",
            "scheduled_at",
            "expires_at",
            "status",
            "created_by",
            "created_by_name",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_by", "created_by_name", "created_at", "updated_at"]

    def validate(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        instance = getattr(self, "instance", None)

        target_scope = attrs.get(
            "target_scope",
            instance.target_scope if instance else Announcement.TargetScope.ALL,
        )
        target_dept = attrs.get(
            "target_department",
            instance.target_department if instance else None,
        )
        target_cg = attrs.get(
            "target_class_group",
            instance.target_class_group if instance else None,
        )

        if user and getattr(user, "is_authenticated", False):
            if user.role == User.Role.TEACHER:
                if target_scope != Announcement.TargetScope.CLASS_GROUP:
                    raise serializers.ValidationError(
                        {"target_scope": "Teachers may only target a specific class group."}
                    )
                if target_cg is None:
                    raise serializers.ValidationError(
                        {"target_class_group": "A target class group is required."}
                    )
                assigned_ids = get_teacher_assigned_class_ids(user)
                if target_cg.id not in assigned_ids:
                    raise serializers.ValidationError(
                        {"target_class_group": "You are not assigned to this class group."}
                    )
            elif user.role == User.Role.HOD:
                hod_dept = get_user_department(user)
                if target_scope not in (
                    Announcement.TargetScope.DEPARTMENT,
                    Announcement.TargetScope.CLASS_GROUP,
                ):
                    raise serializers.ValidationError(
                        {
                            "target_scope": "HODs may only target their department or a class group within it."
                        }
                    )
                if target_scope == Announcement.TargetScope.DEPARTMENT:
                    if target_dept is None and hod_dept is not None:
                        attrs["target_department"] = hod_dept
                        target_dept = hod_dept
                    if hod_dept is None or target_dept is None or target_dept.id != hod_dept.id:
                        raise serializers.ValidationError(
                            {"target_department": "HODs may only target their own department."}
                        )
                if target_scope == Announcement.TargetScope.CLASS_GROUP:
                    if target_cg is None:
                        raise serializers.ValidationError(
                            {"target_class_group": "A target class group is required."}
                        )
                    if hod_dept is None or target_cg.department_id != hod_dept.id:
                        raise serializers.ValidationError(
                            {"target_class_group": "Class group must belong to your department."}
                        )

        if target_scope == Announcement.TargetScope.DEPARTMENT and target_dept is None:
            raise serializers.ValidationError(
                {"target_department": "target_department is required when target_scope is department."}
            )
        if target_scope == Announcement.TargetScope.CLASS_GROUP and target_cg is None:
            raise serializers.ValidationError(
                {"target_class_group": "target_class_group is required when target_scope is class_group."}
            )

        scheduled_at = attrs.get("scheduled_at", instance.scheduled_at if instance else None)
        expires_at = attrs.get("expires_at", instance.expires_at if instance else None)
        if scheduled_at and expires_at and expires_at <= scheduled_at:
            raise serializers.ValidationError(
                {"expires_at": "expires_at must be later than scheduled_at."}
            )

        return attrs


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            "id",
            "title",
            "body",
            "link",
            "is_read",
            "created_at",
        ]
        read_only_fields = fields


class EmailDeliveryLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmailDeliveryLog
        fields = [
            "id",
            "recipient_email",
            "subject",
            "status",
            "error_message",
            "retries",
            "dedupe_key",
            "sent_at",
            "created_at",
        ]
        read_only_fields = fields
