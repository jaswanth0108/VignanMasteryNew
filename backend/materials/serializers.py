import mimetypes
import os

from rest_framework import serializers

from academics.models import ClassGroup
from materials.models import StudyMaterial

MAX_MATERIAL_FILE_SIZE = 25 * 1024 * 1024  # 25 MB

ALLOWED_EXTENSIONS = {".pdf", ".ppt", ".pptx", ".doc", ".docx", ".txt", ".zip"}

EXTENSION_TO_MIME = {
    ".pdf": "application/pdf",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".txt": "text/plain",
    ".zip": "application/zip",
}

ALLOWED_MIME_TYPES = {
    "application/pdf",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
    "application/zip",
    "application/x-zip-compressed",
    "multipart/x-zip",
}


class StudyMaterialSerializer(serializers.ModelSerializer):
    subject_code = serializers.CharField(source="subject.code", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    department_id = serializers.IntegerField(source="subject.department_id", read_only=True)
    department_code = serializers.CharField(source="subject.department.code", read_only=True)
    uploaded_by_name = serializers.CharField(source="uploaded_by.full_name", read_only=True, default=None)
    class_group_names = serializers.SerializerMethodField()
    file_name = serializers.SerializerMethodField()
    class_groups = serializers.PrimaryKeyRelatedField(
        many=True,
        queryset=ClassGroup.objects.all(),
        required=False,
    )

    class Meta:
        model = StudyMaterial
        fields = [
            "id",
            "title",
            "description",
            "subject",
            "subject_code",
            "subject_name",
            "department_id",
            "department_code",
            "class_groups",
            "class_group_names",
            "file",
            "file_name",
            "file_size",
            "mime_type",
            "status",
            "uploaded_by",
            "uploaded_by_name",
            "published_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "file_size",
            "mime_type",
            "status",
            "uploaded_by",
            "published_at",
            "created_at",
            "updated_at",
        ]

    def get_class_group_names(self, obj) -> list[str]:
        return [cg.name for cg in obj.class_groups.all()]

    def get_file_name(self, obj) -> str:
        if not obj.file:
            return ""
        return os.path.basename(obj.file.name)

    def validate_file(self, file_obj):
        if file_obj is None:
            return file_obj

        ext = os.path.splitext(file_obj.name)[1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise serializers.ValidationError(
                f"Unsupported file extension '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}."
            )

        if file_obj.size <= 0:
            raise serializers.ValidationError("Uploaded file cannot be empty.")

        if file_obj.size > MAX_MATERIAL_FILE_SIZE:
            raise serializers.ValidationError(
                f"File size ({file_obj.size} bytes) exceeds the 25MB limit."
            )

        content_type = getattr(file_obj, "content_type", "") or ""
        content_type_clean = content_type.split(";")[0].strip().lower()
        if content_type_clean and content_type_clean != "application/octet-stream":
            if content_type_clean not in ALLOWED_MIME_TYPES:
                raise serializers.ValidationError(
                    f"Unsupported MIME type '{content_type_clean}'."
                )

        return file_obj

    def _resolve_file_metadata(self, file_obj) -> tuple[int, str]:
        ext = os.path.splitext(file_obj.name)[1].lower()
        content_type = (getattr(file_obj, "content_type", "") or "").split(";")[0].strip().lower()
        if content_type and content_type in ALLOWED_MIME_TYPES:
            mime = content_type
        else:
            guessed, _ = mimetypes.guess_type(file_obj.name)
            mime = guessed or EXTENSION_TO_MIME.get(ext, "application/octet-stream")
        return file_obj.size, mime

    def create(self, validated_data):
        class_groups = validated_data.pop("class_groups", [])
        file_obj = validated_data.get("file")
        if file_obj is not None:
            file_size, mime_type = self._resolve_file_metadata(file_obj)
            validated_data["file_size"] = file_size
            validated_data["mime_type"] = mime_type
        instance = StudyMaterial.objects.create(**validated_data)
        if class_groups:
            instance.class_groups.set(class_groups)
        return instance

    def update(self, instance, validated_data):
        class_groups = validated_data.pop("class_groups", None)
        file_obj = validated_data.get("file")
        if file_obj is not None:
            file_size, mime_type = self._resolve_file_metadata(file_obj)
            validated_data["file_size"] = file_size
            validated_data["mime_type"] = mime_type
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if class_groups is not None:
            instance.class_groups.set(class_groups)
        return instance
