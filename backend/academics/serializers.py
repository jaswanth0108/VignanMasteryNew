from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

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
from institution.models import Department

User = get_user_model()


class AcademicYearSerializer(serializers.ModelSerializer):
    class Meta:
        model = AcademicYear
        fields = ["id", "name", "start_date", "end_date", "is_current"]


class SemesterSerializer(serializers.ModelSerializer):
    academic_year_name = serializers.CharField(source="academic_year.name", read_only=True)

    class Meta:
        model = Semester
        fields = ["id", "academic_year", "academic_year_name", "number", "name", "is_active"]


class CourseSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source="department.code", read_only=True, default=None)

    class Meta:
        model = Course
        fields = ["id", "code", "name", "department", "department_code"]


class SubjectSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source="department.code", read_only=True)
    semester_name = serializers.CharField(source="semester.name", read_only=True, default=None)

    class Meta:
        model = Subject
        fields = [
            "id",
            "code",
            "name",
            "department",
            "department_code",
            "semester",
            "semester_name",
            "credits",
        ]


class BatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Batch
        fields = ["id", "name", "start_year", "end_year", "is_active"]


class ClassGroupSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source="department.code", read_only=True)
    academic_year_name = serializers.CharField(source="academic_year.name", read_only=True)
    semester_name = serializers.CharField(source="semester.name", read_only=True, default=None)
    batch_name = serializers.CharField(source="batch.name", read_only=True, default=None)
    class_teacher_name = serializers.CharField(
        source="class_teacher.user.full_name", read_only=True, default=None
    )

    class Meta:
        model = ClassGroup
        fields = [
            "id",
            "department",
            "department_code",
            "academic_year",
            "academic_year_name",
            "batch",
            "batch_name",
            "year_of_study",
            "semester",
            "semester_name",
            "section",
            "name",
            "class_teacher",
            "class_teacher_name",
        ]


class TeacherSubjectAssignmentSerializer(serializers.ModelSerializer):
    teacher_employee_id = serializers.CharField(source="teacher.employee_id", read_only=True)
    teacher_name = serializers.CharField(source="teacher.user.full_name", read_only=True)
    subject_code = serializers.CharField(source="subject.code", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    class_group_name = serializers.CharField(source="class_group.name", read_only=True)
    department_id = serializers.IntegerField(source="class_group.department_id", read_only=True)

    class Meta:
        model = TeacherSubjectAssignment
        fields = [
            "id",
            "teacher",
            "teacher_employee_id",
            "teacher_name",
            "subject",
            "subject_code",
            "subject_name",
            "class_group",
            "class_group_name",
            "department_id",
            "is_active",
            "assigned_at",
        ]
        read_only_fields = ["assigned_at"]


class StudentClassAssignmentSerializer(serializers.ModelSerializer):
    student_reg_no = serializers.CharField(source="student.reg_no", read_only=True)
    student_name = serializers.CharField(source="student.user.full_name", read_only=True)
    class_group_name = serializers.CharField(source="class_group.name", read_only=True)
    academic_year_name = serializers.CharField(source="academic_year.name", read_only=True)
    department_id = serializers.IntegerField(source="class_group.department_id", read_only=True)

    class Meta:
        model = StudentClassAssignment
        fields = [
            "id",
            "student",
            "student_reg_no",
            "student_name",
            "class_group",
            "class_group_name",
            "academic_year",
            "academic_year_name",
            "department_id",
            "is_active",
            "assigned_at",
        ]
        read_only_fields = ["assigned_at"]


class StudentProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source="user.id", read_only=True)
    login_id = serializers.CharField(source="user.login_id", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    is_active = serializers.BooleanField(source="user.is_active", read_only=True)
    department_code = serializers.CharField(source="department.code", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    class_group_name = serializers.CharField(
        source="class_group.name", read_only=True, default=None
    )

    class Meta:
        model = StudentProfile
        fields = [
            "id",
            "user_id",
            "login_id",
            "reg_no",
            "full_name",
            "email",
            "is_active",
            "department",
            "department_code",
            "department_name",
            "class_group",
            "class_group_name",
            "college_email",
            "mobile",
            "dob",
            "status",
        ]


class StudentCreateSerializer(serializers.Serializer):
    reg_no = serializers.CharField(max_length=64)
    full_name = serializers.CharField(max_length=255)
    department = serializers.PrimaryKeyRelatedField(queryset=Department.objects.all())
    class_group = serializers.PrimaryKeyRelatedField(
        queryset=ClassGroup.objects.all(), required=False, allow_null=True
    )
    college_email = serializers.EmailField(required=False, allow_blank=True, default="")
    mobile = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    dob = serializers.DateField(required=False, allow_null=True)
    status = serializers.ChoiceField(
        choices=StudentProfile.Status.choices, default=StudentProfile.Status.ACTIVE
    )
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)

    def validate_reg_no(self, value: str) -> str:
        reg_no = value.strip()
        if StudentProfile.objects.filter(reg_no__iexact=reg_no).exists() or User.objects.filter(
            login_id__iexact=reg_no
        ).exists():
            raise serializers.ValidationError("A student or user with this registration number already exists.")
        return reg_no

    @transaction.atomic
    def create(self, validated_data):
        password = validated_data.pop("password", "") or f"{validated_data['reg_no']}@123"
        college_email = validated_data.get("college_email", "")
        user = User.objects.create_user(
            login_id=validated_data["reg_no"],
            password=password,
            full_name=validated_data["full_name"],
            email=college_email,
            role=User.Role.STUDENT,
            is_active=validated_data.get("status", StudentProfile.Status.ACTIVE)
            == StudentProfile.Status.ACTIVE,
            must_change_password=True,
        )
        profile = StudentProfile.objects.create(
            user=user,
            reg_no=validated_data["reg_no"],
            department=validated_data["department"],
            class_group=validated_data.get("class_group"),
            college_email=college_email,
            mobile=validated_data.get("mobile", ""),
            dob=validated_data.get("dob"),
            status=validated_data.get("status", StudentProfile.Status.ACTIVE),
        )
        if profile.class_group is not None:
            StudentClassAssignment.objects.get_or_create(
                student=profile,
                class_group=profile.class_group,
                academic_year=profile.class_group.academic_year,
                defaults={"is_active": True},
            )
        return profile


class StudentUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=255, required=False)
    department = serializers.PrimaryKeyRelatedField(
        queryset=Department.objects.all(), required=False
    )
    class_group = serializers.PrimaryKeyRelatedField(
        queryset=ClassGroup.objects.all(), required=False, allow_null=True
    )
    college_email = serializers.EmailField(required=False, allow_blank=True)
    mobile = serializers.CharField(max_length=20, required=False, allow_blank=True)
    dob = serializers.DateField(required=False, allow_null=True)
    status = serializers.ChoiceField(choices=StudentProfile.Status.choices, required=False)

    @transaction.atomic
    def update(self, instance: StudentProfile, validated_data):
        user = instance.user
        user_changed = False
        if "full_name" in validated_data:
            user.full_name = validated_data["full_name"]
            user_changed = True
        if "college_email" in validated_data:
            instance.college_email = validated_data["college_email"]
            user.email = validated_data["college_email"]
            user_changed = True
        if "department" in validated_data:
            instance.department = validated_data["department"]
        if "class_group" in validated_data:
            instance.class_group = validated_data["class_group"]
        if "mobile" in validated_data:
            instance.mobile = validated_data["mobile"]
        if "dob" in validated_data:
            instance.dob = validated_data["dob"]
        if "status" in validated_data:
            instance.status = validated_data["status"]
            user.is_active = instance.status == StudentProfile.Status.ACTIVE
            user_changed = True

        if user_changed:
            user.save()
        instance.save()
        if instance.class_group is not None and "class_group" in validated_data:
            StudentClassAssignment.objects.get_or_create(
                student=instance,
                class_group=instance.class_group,
                academic_year=instance.class_group.academic_year,
                defaults={"is_active": True},
            )
        return instance


class TeacherProfileSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source="user.id", read_only=True)
    login_id = serializers.CharField(source="user.login_id", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    is_active = serializers.BooleanField(source="user.is_active", read_only=True)
    department_code = serializers.CharField(source="department.code", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)

    class Meta:
        model = TeacherProfile
        fields = [
            "id",
            "user_id",
            "login_id",
            "employee_id",
            "full_name",
            "email",
            "is_active",
            "department",
            "department_code",
            "department_name",
            "designation",
        ]


class TeacherCreateSerializer(serializers.Serializer):
    employee_id = serializers.CharField(max_length=64)
    full_name = serializers.CharField(max_length=255)
    email = serializers.EmailField(required=False, allow_blank=True, default="")
    department = serializers.PrimaryKeyRelatedField(queryset=Department.objects.all())
    designation = serializers.CharField(
        max_length=100, required=False, default="Assistant Professor"
    )
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)

    def validate_employee_id(self, value: str) -> str:
        emp_id = value.strip()
        if TeacherProfile.objects.filter(employee_id__iexact=emp_id).exists() or User.objects.filter(
            login_id__iexact=emp_id
        ).exists():
            raise serializers.ValidationError("A teacher or user with this employee ID already exists.")
        return emp_id

    @transaction.atomic
    def create(self, validated_data):
        password = validated_data.pop("password", "") or f"{validated_data['employee_id']}@123"
        user = User.objects.create_user(
            login_id=validated_data["employee_id"],
            password=password,
            full_name=validated_data["full_name"],
            email=validated_data.get("email", ""),
            role=User.Role.TEACHER,
            is_active=True,
            must_change_password=True,
        )
        return TeacherProfile.objects.create(
            user=user,
            employee_id=validated_data["employee_id"],
            department=validated_data["department"],
            designation=validated_data.get("designation", "Assistant Professor"),
        )


class TeacherUpdateSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=255, required=False)
    email = serializers.EmailField(required=False, allow_blank=True)
    department = serializers.PrimaryKeyRelatedField(
        queryset=Department.objects.all(), required=False
    )
    designation = serializers.CharField(max_length=100, required=False)
    is_active = serializers.BooleanField(required=False)

    @transaction.atomic
    def update(self, instance: TeacherProfile, validated_data):
        user = instance.user
        user_changed = False
        if "full_name" in validated_data:
            user.full_name = validated_data["full_name"]
            user_changed = True
        if "email" in validated_data:
            user.email = validated_data["email"]
            user_changed = True
        if "is_active" in validated_data:
            user.is_active = validated_data["is_active"]
            user_changed = True
        if "department" in validated_data:
            instance.department = validated_data["department"]
        if "designation" in validated_data:
            instance.designation = validated_data["designation"]

        if user_changed:
            user.save()
        instance.save()
        return instance


class LeadershipUserSerializer(serializers.ModelSerializer):
    """Serializer for HOD and Principal account management (Admin only)."""

    department_id = serializers.IntegerField(required=False, allow_null=True, write_only=True)
    headed_department = serializers.SerializerMethodField(read_only=True)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = User
        fields = [
            "id",
            "login_id",
            "full_name",
            "email",
            "role",
            "is_active",
            "department_id",
            "headed_department",
            "password",
            "date_joined",
        ]
        read_only_fields = ["id", "date_joined", "headed_department"]

    def get_headed_department(self, obj):
        dept = obj.headed_departments.first()
        if dept is None:
            return None
        return {"id": dept.id, "code": dept.code, "name": dept.name}

    def validate_role(self, value: str) -> str:
        if value not in {User.Role.HOD, User.Role.PRINCIPAL}:
            raise serializers.ValidationError("Role must be HOD or PRINCIPAL.")
        return value

    @transaction.atomic
    def create(self, validated_data):
        department_id = validated_data.pop("department_id", None)
        password = validated_data.pop("password", "") or f"{validated_data['login_id']}@123"
        user = User.objects.create_user(
            login_id=validated_data["login_id"],
            password=password,
            full_name=validated_data["full_name"],
            email=validated_data.get("email", ""),
            role=validated_data["role"],
            is_active=validated_data.get("is_active", True),
            is_staff=validated_data["role"] == User.Role.PRINCIPAL,
            must_change_password=True,
        )
        if department_id is not None and user.role == User.Role.HOD:
            Department.objects.filter(pk=department_id).update(hod=user)
        return user

    @transaction.atomic
    def update(self, instance, validated_data):
        department_id = validated_data.pop("department_id", serializers.empty)
        validated_data.pop("password", None)
        for attr in ("full_name", "email", "role", "is_active"):
            if attr in validated_data:
                setattr(instance, attr, validated_data[attr])
        instance.save()
        if department_id is not serializers.empty and instance.role == User.Role.HOD:
            Department.objects.filter(hod=instance).update(hod=None)
            if department_id is not None:
                Department.objects.filter(pk=department_id).update(hod=instance)
        return instance
