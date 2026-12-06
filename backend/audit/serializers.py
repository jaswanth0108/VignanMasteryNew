from rest_framework import serializers

from audit.models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    actor_login_id = serializers.CharField(source="actor.login_id", read_only=True, default=None)
    actor_full_name = serializers.CharField(source="actor.full_name", read_only=True, default=None)

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor",
            "actor_login_id",
            "actor_full_name",
            "actor_role",
            "action",
            "target_type",
            "target_id",
            "details",
            "ip_address",
            "user_agent",
            "created_at",
        ]
