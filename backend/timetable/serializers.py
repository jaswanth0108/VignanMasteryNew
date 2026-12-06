from django.db.models import Max
from rest_framework import serializers

from timetable.models import PeriodSlot, RoomLab, TimetableEntry, TimetableVersion
from timetable.services import detect_entry_conflicts


class PeriodSlotSerializer(serializers.ModelSerializer):
    class Meta:
        model = PeriodSlot
        fields = ["id", "period_number", "start_time", "end_time", "label"]

    def validate(self, attrs):
        start_time = attrs.get("start_time", getattr(self.instance, "start_time", None))
        end_time = attrs.get("end_time", getattr(self.instance, "end_time", None))
        if start_time and end_time and end_time <= start_time:
            raise serializers.ValidationError({"end_time": "End time must be after start time."})
        return attrs


class RoomLabSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source="department.code", read_only=True, default=None)
    department_name = serializers.CharField(source="department.name", read_only=True, default=None)

    class Meta:
        model = RoomLab
        fields = [
            "id",
            "code",
            "name",
            "room_type",
            "capacity",
            "department",
            "department_code",
            "department_name",
        ]


class TimetableEntrySerializer(serializers.ModelSerializer):
    day_label = serializers.CharField(source="get_day_of_week_display", read_only=True)
    period_number = serializers.IntegerField(source="period_slot.period_number", read_only=True)
    start_time = serializers.TimeField(source="period_slot.start_time", read_only=True)
    end_time = serializers.TimeField(source="period_slot.end_time", read_only=True)
    period_label = serializers.CharField(source="period_slot.label", read_only=True)
    subject_code = serializers.CharField(source="subject.code", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    teacher_employee_id = serializers.CharField(source="teacher.employee_id", read_only=True)
    teacher_name = serializers.CharField(source="teacher.user.full_name", read_only=True)
    room_code = serializers.CharField(source="room_lab.code", read_only=True)
    room_name = serializers.CharField(source="room_lab.name", read_only=True)
    room_type = serializers.CharField(source="room_lab.room_type", read_only=True)
    class_group_id = serializers.IntegerField(source="version.class_group_id", read_only=True)
    class_group_name = serializers.CharField(source="version.class_group.name", read_only=True)
    department_id = serializers.IntegerField(source="version.department_id", read_only=True)
    version_status = serializers.CharField(source="version.status", read_only=True)

    class Meta:
        model = TimetableEntry
        validators = []
        fields = [
            "id",
            "version",
            "version_status",
            "department_id",
            "class_group_id",
            "class_group_name",
            "day_of_week",
            "day_label",
            "period_slot",
            "period_number",
            "period_label",
            "start_time",
            "end_time",
            "subject",
            "subject_code",
            "subject_name",
            "teacher",
            "teacher_employee_id",
            "teacher_name",
            "room_lab",
            "room_code",
            "room_name",
            "room_type",
        ]

    def validate_day_of_week(self, value: int) -> int:
        if not (0 <= value <= 5):
            raise serializers.ValidationError("day_of_week must be between 0 (Monday) and 5 (Saturday).")
        return value

    def validate(self, attrs):
        version = attrs.get("version", getattr(self.instance, "version", None))
        day_of_week = attrs.get("day_of_week", getattr(self.instance, "day_of_week", None))
        period_slot = attrs.get("period_slot", getattr(self.instance, "period_slot", None))
        teacher = attrs.get("teacher", getattr(self.instance, "teacher", None))
        room_lab = attrs.get("room_lab", getattr(self.instance, "room_lab", None))

        if version and version.status == TimetableVersion.Status.ARCHIVED:
            raise serializers.ValidationError({"version": "Cannot modify entries in an archived timetable version."})

        if version and day_of_week is not None and period_slot and teacher and room_lab:
            conflicts = detect_entry_conflicts(
                version=version,
                day_of_week=day_of_week,
                period_slot_id=period_slot.id,
                teacher_id=teacher.id,
                room_lab_id=room_lab.id,
                exclude_entry_id=self.instance.id if self.instance else None,
            )
            if conflicts:
                raise serializers.ValidationError(
                    {
                        "detail": "Timetable conflict detected.",
                        "conflicts": conflicts,
                    }
                )
        return attrs


class TimetableVersionSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source="department.code", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    class_group_name = serializers.CharField(source="class_group.name", read_only=True)
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True, default=None)
    entry_count = serializers.SerializerMethodField()

    class Meta:
        model = TimetableVersion
        validators = []
        fields = [
            "id",
            "department",
            "department_code",
            "department_name",
            "class_group",
            "class_group_name",
            "version_number",
            "status",
            "published_at",
            "created_by",
            "created_by_name",
            "entry_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["status", "published_at", "created_by", "created_at", "updated_at"]
        extra_kwargs = {
            "version_number": {"required": False},
            "department": {"required": False},
        }

    def get_entry_count(self, obj) -> int:
        if hasattr(obj, "_prefetched_objects_cache") and "entries" in obj._prefetched_objects_cache:
            return len(obj.entries.all())
        return obj.entries.count()

    def validate(self, attrs):
        class_group = attrs.get("class_group", getattr(self.instance, "class_group", None))
        department = attrs.get("department", getattr(self.instance, "department", None))
        if class_group and department is None:
            attrs["department"] = class_group.department
        elif class_group and department and class_group.department_id != department.id:
            raise serializers.ValidationError(
                {"class_group": "Selected class group does not belong to the specified department."}
            )
        return attrs

    def create(self, validated_data):
        class_group = validated_data["class_group"]
        if "version_number" not in validated_data or not validated_data["version_number"]:
            max_ver = (
                TimetableVersion.objects.filter(class_group=class_group).aggregate(m=Max("version_number"))["m"]
                or 0
            )
            validated_data["version_number"] = max_ver + 1
        return super().create(validated_data)


class ConflictCheckSerializer(serializers.Serializer):
    version = serializers.PrimaryKeyRelatedField(queryset=TimetableVersion.objects.all())
    day_of_week = serializers.IntegerField(min_value=0, max_value=5)
    period_slot = serializers.IntegerField()
    teacher = serializers.IntegerField()
    room_lab = serializers.IntegerField()
    exclude_entry_id = serializers.IntegerField(required=False, allow_null=True)
