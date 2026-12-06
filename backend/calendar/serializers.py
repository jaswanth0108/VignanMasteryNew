from rest_framework import serializers

from calendar.models import CalendarEvent


class CalendarEventSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source="department.code", read_only=True, default=None)
    department_name = serializers.CharField(source="department.name", read_only=True, default=None)
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default=None)

    class Meta:
        model = CalendarEvent
        fields = [
            "id",
            "title",
            "description",
            "event_type",
            "start_date",
            "end_date",
            "scope",
            "department",
            "department_code",
            "department_name",
            "created_by",
            "created_by_name",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_by", "created_at", "updated_at"]

    def validate(self, attrs):
        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end_date = attrs.get("end_date", getattr(self.instance, "end_date", None))
        scope = attrs.get("scope", getattr(self.instance, "scope", CalendarEvent.Scope.COLLEGE))
        department = attrs.get("department", getattr(self.instance, "department", None))

        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError({"end_date": "End date cannot be before start date."})

        if scope == CalendarEvent.Scope.DEPARTMENT and department is None:
            raise serializers.ValidationError({"department": "Department is required for department-scoped events."})

        if scope == CalendarEvent.Scope.COLLEGE:
            attrs["department"] = None

        return attrs
