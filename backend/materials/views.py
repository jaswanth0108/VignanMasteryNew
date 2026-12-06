import os

from django.db.models import Q
from django.http import FileResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import (
    IsStaffImportPermitted,
    can_manage_department,
    get_teacher_assigned_class_ids,
    get_user_department,
    is_admin,
    is_hod,
    is_principal,
    is_student,
    is_teacher,
)
from audit.services import log_audit
from materials.models import StudyMaterial
from materials.serializers import StudyMaterialSerializer


class StudyMaterialViewSet(viewsets.ModelViewSet):
    """
    Study materials repository with secure upload, RBAC scoping, publish/archive lifecycle,
    and student-scoped download endpoint.
    """

    queryset = StudyMaterial.objects.select_related(
        "subject", "subject__department", "uploaded_by"
    ).prefetch_related("class_groups").all()
    serializer_class = StudyMaterialSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy", "publish", "archive"}:
            return [IsStaffImportPermitted()]
        return [IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = super().get_queryset()

        if is_admin(user) or is_principal(user):
            pass
        elif is_hod(user):
            qs = qs.filter(
                Q(subject__department__hod=user) | Q(class_groups__department__hod=user)
            ).distinct()
        elif is_teacher(user):
            dept = get_user_department(user)
            assigned_class_ids = get_teacher_assigned_class_ids(user)
            teacher_filter = Q(uploaded_by=user)
            if dept is not None:
                teacher_filter |= Q(status=StudyMaterial.Status.PUBLISHED, subject__department=dept)
            if assigned_class_ids:
                teacher_filter |= Q(
                    status=StudyMaterial.Status.PUBLISHED,
                    class_groups__id__in=assigned_class_ids,
                )
            qs = qs.filter(teacher_filter).distinct()
        elif is_student(user) and hasattr(user, "student_profile") and user.student_profile.class_group_id:
            qs = qs.filter(
                status=StudyMaterial.Status.PUBLISHED,
                class_groups__id=user.student_profile.class_group_id,
            ).distinct()
        else:
            return qs.none()

        params = self.request.query_params
        if params.get("subject"):
            qs = qs.filter(subject_id=params["subject"])
        if params.get("class_group"):
            qs = qs.filter(class_groups__id=params["class_group"]).distinct()
        if params.get("department"):
            qs = qs.filter(subject__department_id=params["department"])
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        if params.get("title"):
            qs = qs.filter(title__icontains=params["title"].strip())
        if params.get("search"):
            term = params["search"].strip()
            qs = qs.filter(
                Q(title__icontains=term)
                | Q(description__icontains=term)
                | Q(subject__code__icontains=term)
                | Q(subject__name__icontains=term)
            )
        return qs

    def _assert_can_modify(self, material: StudyMaterial) -> None:
        user = self.request.user
        if is_admin(user):
            return
        if is_hod(user):
            if can_manage_department(user, material.subject.department):
                return
            raise PermissionDenied("HOD can only manage materials in their own department.")
        if is_teacher(user):
            if material.uploaded_by_id == user.id:
                return
            raise PermissionDenied("Teachers can only modify study materials they uploaded.")
        raise PermissionDenied("You do not have permission to modify this study material.")

    def perform_create(self, serializer):
        user = self.request.user
        subject = serializer.validated_data["subject"]
        if is_hod(user) and not can_manage_department(user, subject.department):
            raise PermissionDenied("HOD can only upload materials for their own department's subjects.")
        material = serializer.save(uploaded_by=user)
        log_audit(
            actor=user,
            action="materials.uploaded",
            target_type="StudyMaterial",
            target_id=material.id,
            details={"title": material.title, "subject_id": material.subject_id},
            request=self.request,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        self._assert_can_modify(instance)
        material = serializer.save()
        log_audit(
            actor=self.request.user,
            action="materials.updated",
            target_type="StudyMaterial",
            target_id=material.id,
            details={"title": material.title},
            request=self.request,
        )

    def perform_destroy(self, instance):
        self._assert_can_modify(instance)
        material_id = instance.id
        title = instance.title
        instance.delete()
        log_audit(
            actor=self.request.user,
            action="materials.deleted",
            target_type="StudyMaterial",
            target_id=material_id,
            details={"title": title},
            request=self.request,
        )

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        material = self.get_object()
        self._assert_can_modify(material)
        material.status = StudyMaterial.Status.PUBLISHED
        material.published_at = timezone.now()
        material.save(update_fields=["status", "published_at", "updated_at"])
        log_audit(
            actor=request.user,
            action="materials.published",
            target_type="StudyMaterial",
            target_id=material.id,
            details={"title": material.title},
            request=request,
        )
        return Response(self.get_serializer(material).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        material = self.get_object()
        self._assert_can_modify(material)
        material.status = StudyMaterial.Status.ARCHIVED
        material.save(update_fields=["status", "updated_at"])
        log_audit(
            actor=request.user,
            action="materials.archived",
            target_type="StudyMaterial",
            target_id=material.id,
            details={"title": material.title},
            request=request,
        )
        return Response(self.get_serializer(material).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"])
    def download(self, request, pk=None):
        """Serve the uploaded file securely to authorized users."""
        material = self.get_object()
        if is_student(request.user):
            if material.status != StudyMaterial.Status.PUBLISHED:
                raise PermissionDenied("Students can only download published materials.")
            cg_id = getattr(getattr(request.user, "student_profile", None), "class_group_id", None)
            if not cg_id or not material.class_groups.filter(id=cg_id).exists():
                raise PermissionDenied("This material is not assigned to your class group.")

        if not material.file:
            raise NotFound("No file attached to this study material.")

        try:
            file_handle = material.file.open("rb")
        except FileNotFoundError as exc:
            raise NotFound("Material file not found on storage.") from exc

        filename = os.path.basename(material.file.name)
        response = FileResponse(
            file_handle,
            content_type=material.mime_type or "application/octet-stream",
            as_attachment=True,
            filename=filename,
        )
        return response
