from django.contrib.auth import get_user_model
from django.db.models import Q
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import (
    AcademicYear,
    Batch,
    ClassGroup,
    Course,
    Semester,
    StudentClassAssignment,
    StudentProfile,
    Subject,
    TeacherProfile,
    TeacherSubjectAssignment,
)
from academics.serializers import (
    AcademicYearSerializer,
    BatchSerializer,
    ClassGroupSerializer,
    CourseSerializer,
    LeadershipUserSerializer,
    SemesterSerializer,
    StudentClassAssignmentSerializer,
    StudentCreateSerializer,
    StudentProfileSerializer,
    StudentUpdateSerializer,
    SubjectSerializer,
    TeacherCreateSerializer,
    TeacherProfileSerializer,
    TeacherSubjectAssignmentSerializer,
    TeacherUpdateSerializer,
)
from accounts.permissions import (
    IsAdmin,
    IsHODOrAdmin,
    IsStaffImportPermitted,
    IsTeacherOrAbove,
    can_manage_department,
    get_teacher_assigned_class_ids,
    get_user_department,
    is_admin,
    is_hod,
    is_principal,
    is_teacher,
    scope_class_groups_queryset,
    scope_students_queryset,
    scope_teachers_queryset,
)
from audit.services import log_audit

User = get_user_model()


class AdminWriteTeacherReadViewSet(viewsets.ModelViewSet):
    """Base ViewSet: Admin can write; Teacher/HOD/Principal/Admin can read."""

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsAdmin()]
        return [IsTeacherOrAbove()]


class StudentAcademicContextView(APIView):
    """Student-scoped read-only academic context (own department, subjects, teachers) for filters."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        dept = get_user_department(user)
        if dept is None:
            return Response({"department": None, "subjects": [], "teachers": []})

        subjects = list(
            Subject.objects.filter(department=dept)
            .order_by("code")
            .values("id", "code", "name")
        )
        teachers = [
            {
                "id": t.user_id,
                "teacher_profile_id": t.id,
                "employee_id": t.employee_id,
                "full_name": t.user.full_name,
            }
            for t in TeacherProfile.objects.filter(department=dept).select_related("user").order_by("employee_id")
        ]
        return Response(
            {
                "department": {"id": dept.id, "code": dept.code, "name": dept.name},
                "subjects": subjects,
                "teachers": teachers,
            }
        )


class AcademicYearViewSet(AdminWriteTeacherReadViewSet):
    queryset = AcademicYear.objects.all()
    serializer_class = AcademicYearSerializer
    pagination_class = None


class SemesterViewSet(AdminWriteTeacherReadViewSet):
    queryset = Semester.objects.select_related("academic_year").all()
    serializer_class = SemesterSerializer
    pagination_class = None


class CourseViewSet(AdminWriteTeacherReadViewSet):
    queryset = Course.objects.select_related("department").all()
    serializer_class = CourseSerializer
    pagination_class = None


class SubjectViewSet(AdminWriteTeacherReadViewSet):
    queryset = Subject.objects.select_related("department", "semester").all()
    serializer_class = SubjectSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        dept_id = self.request.query_params.get("department")
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        return qs


class BatchViewSet(AdminWriteTeacherReadViewSet):
    queryset = Batch.objects.all()
    serializer_class = BatchSerializer
    pagination_class = None


class ClassGroupViewSet(viewsets.ModelViewSet):
    queryset = ClassGroup.objects.select_related(
        "department", "academic_year", "semester", "batch", "class_teacher__user"
    ).all()
    serializer_class = ClassGroupSerializer
    pagination_class = None

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsAdmin()]
        return [IsAuthenticated()]

    def get_queryset(self):
        qs = scope_class_groups_queryset(self.request.user, super().get_queryset())
        dept_id = self.request.query_params.get("department")
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        return qs


class TeacherSubjectAssignmentViewSet(viewsets.ModelViewSet):
    queryset = TeacherSubjectAssignment.objects.select_related(
        "teacher__user", "subject", "class_group__department"
    ).all()
    serializer_class = TeacherSubjectAssignmentSerializer

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsHODOrAdmin()]
        return [IsTeacherOrAbove()]

    def get_queryset(self):
        user = self.request.user
        qs = super().get_queryset()
        if is_admin(user) or is_principal(user):
            return qs
        if is_hod(user):
            return qs.filter(class_group__department__hod=user)
        if is_teacher(user):
            return qs.filter(teacher__user=user)
        return qs.none()

    def perform_create(self, serializer):
        class_group = serializer.validated_data["class_group"]
        if not can_manage_department(self.request.user, class_group.department):
            raise PermissionDenied("You can only assign teachers within your own department.")
        obj = serializer.save()
        log_audit(
            actor=self.request.user,
            action="TEACHER_SUBJECT_ASSIGNED",
            target_type="TeacherSubjectAssignment",
            target_id=obj.pk,
            details={
                "teacher_id": obj.teacher_id,
                "subject_id": obj.subject_id,
                "class_group_id": obj.class_group_id,
            },
            request=self.request,
        )

    def perform_update(self, serializer):
        class_group = serializer.validated_data.get("class_group", serializer.instance.class_group)
        if not can_manage_department(self.request.user, class_group.department):
            raise PermissionDenied("You can only update assignments within your own department.")
        obj = serializer.save()
        log_audit(
            actor=self.request.user,
            action="TEACHER_SUBJECT_UPDATED",
            target_type="TeacherSubjectAssignment",
            target_id=obj.pk,
            request=self.request,
        )

    def perform_destroy(self, instance):
        if not can_manage_department(self.request.user, instance.class_group.department):
            raise PermissionDenied("You can only remove assignments within your own department.")
        obj_id = instance.pk
        instance.delete()
        log_audit(
            actor=self.request.user,
            action="TEACHER_SUBJECT_REMOVED",
            target_type="TeacherSubjectAssignment",
            target_id=obj_id,
            request=self.request,
        )


class StudentClassAssignmentViewSet(viewsets.ModelViewSet):
    queryset = StudentClassAssignment.objects.select_related(
        "student__user", "class_group__department", "academic_year"
    ).all()
    serializer_class = StudentClassAssignmentSerializer

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsHODOrAdmin()]
        return [IsTeacherOrAbove()]

    def get_queryset(self):
        user = self.request.user
        qs = super().get_queryset()
        if is_admin(user) or is_principal(user):
            return qs
        if is_hod(user):
            return qs.filter(class_group__department__hod=user)
        if is_teacher(user):
            class_ids = get_teacher_assigned_class_ids(user)
            return qs.filter(class_group_id__in=class_ids) if class_ids else qs.none()
        return qs.none()

    def perform_create(self, serializer):
        class_group = serializer.validated_data["class_group"]
        if not can_manage_department(self.request.user, class_group.department):
            raise PermissionDenied("You can only assign students within your own department.")
        obj = serializer.save()
        if obj.is_active:
            obj.student.class_group = obj.class_group
            obj.student.save(update_fields=["class_group"])
        log_audit(
            actor=self.request.user,
            action="STUDENT_CLASS_ASSIGNED",
            target_type="StudentClassAssignment",
            target_id=obj.pk,
            details={"student_id": obj.student_id, "class_group_id": obj.class_group_id},
            request=self.request,
        )

    def perform_update(self, serializer):
        class_group = serializer.validated_data.get("class_group", serializer.instance.class_group)
        if not can_manage_department(self.request.user, class_group.department):
            raise PermissionDenied("You can only update assignments within your own department.")
        obj = serializer.save()
        if obj.is_active:
            obj.student.class_group = obj.class_group
            obj.student.save(update_fields=["class_group"])

    def perform_destroy(self, instance):
        if not can_manage_department(self.request.user, instance.class_group.department):
            raise PermissionDenied("You can only remove assignments within your own department.")
        instance.delete()


class StudentViewSet(viewsets.ModelViewSet):
    """Student management: Admin all, HOD own dept, Teacher assigned classes, Student self."""

    queryset = StudentProfile.objects.select_related(
        "user", "department", "class_group"
    ).all()

    def get_permissions(self):
        if self.action == "create":
            return [IsHODOrAdmin()]
        if self.action in {"update", "partial_update"}:
            return [IsStaffImportPermitted()]
        if self.action in {"deactivate", "reactivate"}:
            return [IsHODOrAdmin()]
        if self.action == "destroy":
            return [IsAdmin()]
        return [IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == "create":
            return StudentCreateSerializer
        if self.action in {"update", "partial_update"}:
            return StudentUpdateSerializer
        return StudentProfileSerializer

    def get_queryset(self):
        qs = scope_students_queryset(self.request.user, super().get_queryset())
        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(reg_no__icontains=search)
                | Q(user__full_name__icontains=search)
                | Q(college_email__icontains=search)
            )
        dept_id = self.request.query_params.get("department")
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        class_group_id = self.request.query_params.get("class_group")
        if class_group_id:
            qs = qs.filter(class_group_id=class_group_id)
        status_filter = self.request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = StudentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        dept = serializer.validated_data["department"]
        if not can_manage_department(request.user, dept):
            raise PermissionDenied("You can only create students in your own department.")
        class_group = serializer.validated_data.get("class_group")
        if class_group and class_group.department_id != dept.id:
            return Response(
                {"detail": "ClassGroup must belong to the selected department."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        profile = serializer.save()
        log_audit(
            actor=request.user,
            action="STUDENT_CREATED",
            target_type="StudentProfile",
            target_id=profile.pk,
            details={"reg_no": profile.reg_no, "department": dept.code},
            request=request,
        )
        return Response(StudentProfileSerializer(profile).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        user = request.user
        if is_teacher(user):
            forbidden_fields = {"department", "class_group", "reg_no"} & set(request.data.keys())
            if forbidden_fields:
                raise PermissionDenied(
                    f"Teachers cannot modify restricted fields: {', '.join(sorted(forbidden_fields))}."
                )
        elif not can_manage_department(user, instance.department):
            raise PermissionDenied("You can only edit students in your own department.")

        serializer = StudentUpdateSerializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        if is_hod(user) and "department" in serializer.validated_data:
            if serializer.validated_data["department"].id != instance.department_id:
                raise PermissionDenied("HOD cannot transfer a student to another department.")
        profile = serializer.save()
        log_audit(
            actor=request.user,
            action="STUDENT_UPDATED",
            target_type="StudentProfile",
            target_id=profile.pk,
            details={"reg_no": profile.reg_no},
            request=request,
        )
        return Response(StudentProfileSerializer(profile).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        profile = self.get_object()
        if not can_manage_department(request.user, profile.department):
            raise PermissionDenied("You can only deactivate students in your own department.")
        profile.status = StudentProfile.Status.INACTIVE
        profile.save(update_fields=["status"])
        profile.user.is_active = False
        profile.user.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="STUDENT_DEACTIVATED",
            target_type="StudentProfile",
            target_id=profile.pk,
            details={"reg_no": profile.reg_no},
            request=request,
        )
        return Response(StudentProfileSerializer(profile).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def reactivate(self, request, pk=None):
        profile = self.get_object()
        if not can_manage_department(request.user, profile.department):
            raise PermissionDenied("You can only reactivate students in your own department.")
        profile.status = StudentProfile.Status.ACTIVE
        profile.save(update_fields=["status"])
        profile.user.is_active = True
        profile.user.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="STUDENT_REACTIVATED",
            target_type="StudentProfile",
            target_id=profile.pk,
            details={"reg_no": profile.reg_no},
            request=request,
        )
        return Response(StudentProfileSerializer(profile).data, status=status.HTTP_200_OK)


class TeacherViewSet(viewsets.ModelViewSet):
    """Teacher management: Admin all, HOD own dept, Principal read-only, Teacher self."""

    queryset = TeacherProfile.objects.select_related("user", "department").all()

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "deactivate", "reactivate"}:
            return [IsHODOrAdmin()]
        if self.action == "destroy":
            return [IsAdmin()]
        return [IsTeacherOrAbove()]

    def get_serializer_class(self):
        if self.action == "create":
            return TeacherCreateSerializer
        if self.action in {"update", "partial_update"}:
            return TeacherUpdateSerializer
        return TeacherProfileSerializer

    def get_queryset(self):
        qs = scope_teachers_queryset(self.request.user, super().get_queryset())
        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(employee_id__icontains=search) | Q(user__full_name__icontains=search)
            )
        dept_id = self.request.query_params.get("department")
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = TeacherCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        dept = serializer.validated_data["department"]
        if not can_manage_department(request.user, dept):
            raise PermissionDenied("You can only create teachers in your own department.")
        profile = serializer.save()
        log_audit(
            actor=request.user,
            action="TEACHER_CREATED",
            target_type="TeacherProfile",
            target_id=profile.pk,
            details={"employee_id": profile.employee_id, "department": dept.code},
            request=request,
        )
        return Response(TeacherProfileSerializer(profile).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        if not can_manage_department(request.user, instance.department):
            raise PermissionDenied("You can only edit teachers in your own department.")
        serializer = TeacherUpdateSerializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        if is_hod(request.user) and "department" in serializer.validated_data:
            if serializer.validated_data["department"].id != instance.department_id:
                raise PermissionDenied("HOD cannot transfer a teacher to another department.")
        profile = serializer.save()
        log_audit(
            actor=request.user,
            action="TEACHER_UPDATED",
            target_type="TeacherProfile",
            target_id=profile.pk,
            details={"employee_id": profile.employee_id},
            request=request,
        )
        return Response(TeacherProfileSerializer(profile).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        profile = self.get_object()
        if not can_manage_department(request.user, profile.department):
            raise PermissionDenied("You can only deactivate teachers in your own department.")
        profile.user.is_active = False
        profile.user.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="TEACHER_DEACTIVATED",
            target_type="TeacherProfile",
            target_id=profile.pk,
            details={"employee_id": profile.employee_id},
            request=request,
        )
        return Response(TeacherProfileSerializer(profile).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def reactivate(self, request, pk=None):
        profile = self.get_object()
        if not can_manage_department(request.user, profile.department):
            raise PermissionDenied("You can only reactivate teachers in your own department.")
        profile.user.is_active = True
        profile.user.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="TEACHER_REACTIVATED",
            target_type="TeacherProfile",
            target_id=profile.pk,
            details={"employee_id": profile.employee_id},
            request=request,
        )
        return Response(TeacherProfileSerializer(profile).data, status=status.HTTP_200_OK)


class LeadershipViewSet(viewsets.ModelViewSet):
    """HOD and Principal account management (Admin only)."""

    permission_classes = [IsAdmin]
    serializer_class = LeadershipUserSerializer
    queryset = User.objects.filter(role__in=[User.Role.HOD, User.Role.PRINCIPAL]).order_by(
        "role", "login_id"
    )

    def get_queryset(self):
        qs = super().get_queryset()
        role = self.request.query_params.get("role")
        if role in {User.Role.HOD, User.Role.PRINCIPAL}:
            qs = qs.filter(role=role)
        search = self.request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(Q(login_id__icontains=search) | Q(full_name__icontains=search))
        return qs

    def perform_create(self, serializer):
        user = serializer.save()
        log_audit(
            actor=self.request.user,
            action="LEADERSHIP_CREATED",
            target_type="User",
            target_id=user.pk,
            details={"login_id": user.login_id, "role": user.role},
            request=self.request,
        )

    def perform_update(self, serializer):
        user = serializer.save()
        log_audit(
            actor=self.request.user,
            action="LEADERSHIP_UPDATED",
            target_type="User",
            target_id=user.pk,
            details={"login_id": user.login_id, "role": user.role},
            request=self.request,
        )

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        user = self.get_object()
        user.is_active = False
        user.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="LEADERSHIP_DEACTIVATED",
            target_type="User",
            target_id=user.pk,
            details={"login_id": user.login_id},
            request=request,
        )
        return Response(LeadershipUserSerializer(user).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def reactivate(self, request, pk=None):
        user = self.get_object()
        user.is_active = True
        user.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="LEADERSHIP_REACTIVATED",
            target_type="User",
            target_id=user.pk,
            details={"login_id": user.login_id},
            request=request,
        )
        return Response(LeadershipUserSerializer(user).data, status=status.HTTP_200_OK)
