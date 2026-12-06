from django.conf import settings
from django.db import models

from institution.models import Department


class AcademicYear(models.Model):
    """Academic year period (e.g. 2026-27)."""

    name = models.CharField(max_length=20, unique=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    is_current = models.BooleanField(default=False)

    class Meta:
        ordering = ["-name"]

    def __str__(self) -> str:
        return self.name


class Semester(models.Model):
    """Semester within an academic year."""

    academic_year = models.ForeignKey(
        AcademicYear,
        on_delete=models.CASCADE,
        related_name="semesters",
    )
    number = models.PositiveSmallIntegerField()
    name = models.CharField(max_length=50)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["academic_year", "number"]
        unique_together = ("academic_year", "number")

    def __str__(self) -> str:
        return f"{self.academic_year.name} - {self.name}"


class Course(models.Model):
    """Degree/program course offered by a department (e.g. B.Tech CSE)."""

    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=150)
    department = models.ForeignKey(
        Department,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="courses",
    )

    class Meta:
        ordering = ["code"]

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class Subject(models.Model):
    """Academic subject/course unit."""

    code = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=200)
    department = models.ForeignKey(
        Department,
        on_delete=models.CASCADE,
        related_name="subjects",
    )
    semester = models.ForeignKey(
        Semester,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="subjects",
    )
    credits = models.PositiveSmallIntegerField(default=3)

    class Meta:
        ordering = ["code"]

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class Batch(models.Model):
    """Admission/graduation cohort batch (e.g. 2023-2027)."""

    name = models.CharField(max_length=32, unique=True)
    start_year = models.PositiveSmallIntegerField()
    end_year = models.PositiveSmallIntegerField()
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["-start_year"]
        verbose_name_plural = "Batches"

    def __str__(self) -> str:
        return self.name


class ClassGroup(models.Model):
    """Student cohort/section (e.g. III B.Tech CSE - Section A)."""

    department = models.ForeignKey(
        Department,
        on_delete=models.CASCADE,
        related_name="class_groups",
    )
    academic_year = models.ForeignKey(
        AcademicYear,
        on_delete=models.CASCADE,
        related_name="class_groups",
    )
    batch = models.ForeignKey(
        Batch,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="class_groups",
    )
    year_of_study = models.PositiveSmallIntegerField(default=1)
    semester = models.ForeignKey(
        Semester,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="class_groups",
    )
    section = models.CharField(max_length=10, default="A")
    name = models.CharField(max_length=100)
    class_teacher = models.ForeignKey(
        "TeacherProfile",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="managed_classes",
    )

    class Meta:
        ordering = ["department__code", "year_of_study", "section"]
        unique_together = ("department", "academic_year", "year_of_study", "section")

    def __str__(self) -> str:
        return self.name


class StudentProfile(models.Model):
    """Extended profile for a student user."""

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        DETAINED = "DETAINED", "Detained"
        GRADUATED = "GRADUATED", "Graduated"
        INACTIVE = "INACTIVE", "Inactive"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="student_profile",
    )
    reg_no = models.CharField(max_length=64, unique=True)
    department = models.ForeignKey(
        Department,
        on_delete=models.PROTECT,
        related_name="students",
    )
    class_group = models.ForeignKey(
        ClassGroup,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="students",
    )
    college_email = models.EmailField(blank=True, default="")
    mobile = models.CharField(max_length=20, blank=True, default="")
    dob = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        ordering = ["reg_no"]

    def __str__(self) -> str:
        return f"{self.reg_no} ({self.department.code})"


class TeacherProfile(models.Model):
    """Extended profile for a faculty/teacher user."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="teacher_profile",
    )
    employee_id = models.CharField(max_length=64, unique=True)
    department = models.ForeignKey(
        Department,
        on_delete=models.PROTECT,
        related_name="teachers",
    )
    designation = models.CharField(max_length=100, default="Assistant Professor")

    class Meta:
        ordering = ["employee_id"]

    def __str__(self) -> str:
        return f"{self.employee_id} ({self.department.code})"


class TeacherSubjectAssignment(models.Model):
    """Maps a teacher to a subject and class group."""

    teacher = models.ForeignKey(
        TeacherProfile,
        on_delete=models.CASCADE,
        related_name="subject_assignments",
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.CASCADE,
        related_name="teacher_assignments",
    )
    class_group = models.ForeignKey(
        ClassGroup,
        on_delete=models.CASCADE,
        related_name="teacher_assignments",
    )
    is_active = models.BooleanField(default=True)
    assigned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["class_group__department__code", "class_group__name", "subject__code"]
        unique_together = ("teacher", "subject", "class_group")

    def __str__(self) -> str:
        return f"{self.teacher.employee_id} -> {self.subject.code} ({self.class_group.name})"


class StudentClassAssignment(models.Model):
    """Tracks a student's enrollment/assignment to a class group for an academic year."""

    student = models.ForeignKey(
        StudentProfile,
        on_delete=models.CASCADE,
        related_name="class_assignments",
    )
    class_group = models.ForeignKey(
        ClassGroup,
        on_delete=models.CASCADE,
        related_name="student_assignments",
    )
    academic_year = models.ForeignKey(
        AcademicYear,
        on_delete=models.CASCADE,
        related_name="student_assignments",
    )
    is_active = models.BooleanField(default=True)
    assigned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-assigned_at"]
        unique_together = ("student", "class_group", "academic_year")

    def __str__(self) -> str:
        return f"{self.student.reg_no} -> {self.class_group.name} ({self.academic_year.name})"
