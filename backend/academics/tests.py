from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase

from academics.models import (
    AcademicYear,
    Batch,
    ClassGroup,
    Course,
    Semester,
    StudentProfile,
    Subject,
    TeacherProfile,
    TeacherSubjectAssignment,
)
from institution.models import Department

User = get_user_model()


class AcademicsAPITests(TestCase):
    def setUp(self):
        call_command("seed_demo", stdout=StringIO())
        self.admin = User.objects.get(login_id="ADMIN001")
        self.principal = User.objects.get(login_id="PRIN001")
        self.hod_cse = User.objects.get(login_id="HOD-CSE")
        self.hod_ece = User.objects.get(login_id="HOD-ECE")
        self.teacher_cse = User.objects.get(login_id="TCH-CSE-01")
        self.student_cse = User.objects.get(login_id="23L31A0501")

        self.cse = Department.objects.get(code="CSE")
        self.ece = Department.objects.get(code="ECE")
        self.ay = AcademicYear.objects.get(name="2026-27")
        self.sem1 = Semester.objects.get(academic_year=self.ay, number=1)
        self.cse_class = ClassGroup.objects.filter(department=self.cse).first()
        self.ece_class = ClassGroup.objects.filter(department=self.ece).first()
        self.cse_subject = Subject.objects.filter(department=self.cse).first()
        self.cse_teacher_profile = TeacherProfile.objects.get(user=self.teacher_cse)

        # Assign teacher_cse to cse_class so teacher scoping is testable
        TeacherSubjectAssignment.objects.get_or_create(
            teacher=self.cse_teacher_profile,
            subject=self.cse_subject,
            class_group=self.cse_class,
        )

    def test_academic_year_semester_course_subject_batch_admin_crud(self):
        self.client.force_login(self.hod_cse)
        self.assertEqual(
            self.client.post(
                "/api/academics/academic-years/",
                {"name": "2027-28"},
                content_type="application/json",
            ).status_code,
            403,
        )

        self.client.force_login(self.admin)
        res = self.client.post(
            "/api/academics/batches/",
            {"name": "2024-2028", "start_year": 2024, "end_year": 2028},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 201)

        res = self.client.post(
            "/api/academics/academic-years/",
            {"name": "2027-28", "is_current": False},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 201)

    def test_teacher_assignment_hod_scoping(self):
        self.client.force_login(self.hod_cse)
        # HOD-CSE cannot assign into ECE class
        ece_subject = Subject.objects.filter(department=self.ece).first()
        ece_teacher = TeacherProfile.objects.filter(department=self.ece).first()
        res = self.client.post(
            "/api/academics/teacher-assignments/",
            {
                "teacher": ece_teacher.id,
                "subject": ece_subject.id,
                "class_group": self.ece_class.id,
            },
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 403)

        # HOD-CSE can list own department's assignments
        res = self.client.get("/api/academics/teacher-assignments/")
        self.assertEqual(res.status_code, 200)
        for row in res.json()["results"]:
            self.assertEqual(row["department_id"], self.cse.id)

    def test_student_rbac_scoping_and_lifecycle(self):
        # HOD-CSE sees only CSE students
        self.client.force_login(self.hod_cse)
        res = self.client.get("/api/academics/students/")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(
            all(s["department"] == self.cse.id for s in res.json()["results"])
        )

        # HOD-CSE cannot create student in ECE
        res = self.client.post(
            "/api/academics/students/",
            {
                "reg_no": "23L31A0499",
                "full_name": "ECE Student",
                "department": self.ece.id,
            },
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 403)

        # HOD-CSE can create, deactivate, and reactivate student in CSE
        res = self.client.post(
            "/api/academics/students/",
            {
                "reg_no": "23L31A0599",
                "full_name": "New CSE Student",
                "department": self.cse.id,
                "class_group": self.cse_class.id,
                "college_email": "23l31a0599@viit.edu.in",
            },
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 201)
        student_id = res.json()["id"]

        res = self.client.post(f"/api/academics/students/{student_id}/deactivate/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.json()["is_active"])

        res = self.client.post(f"/api/academics/students/{student_id}/reactivate/")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["is_active"])

        # Teacher can view assigned class students and edit permitted fields, not department
        self.client.force_login(self.teacher_cse)
        res = self.client.get("/api/academics/students/")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(
            all(s["class_group"] == self.cse_class.id for s in res.json()["results"])
        )
        res = self.client.patch(
            f"/api/academics/students/{student_id}/",
            {"mobile": "9876543210"},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 200)
        res = self.client.patch(
            f"/api/academics/students/{student_id}/",
            {"department": self.ece.id},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 403)

    def test_teacher_and_leadership_management(self):
        self.client.force_login(self.hod_cse)
        res = self.client.get("/api/academics/teachers/")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(
            all(t["department"] == self.cse.id for t in res.json()["results"])
        )

        # HOD cannot access leadership endpoint (Admin only)
        self.assertEqual(self.client.get("/api/academics/leadership/").status_code, 403)

        self.client.force_login(self.admin)
        res = self.client.post(
            "/api/academics/leadership/",
            {
                "login_id": "PRIN002",
                "full_name": "Vice Principal",
                "email": "vp@viit.edu.in",
                "role": "PRINCIPAL",
            },
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()["role"], "PRINCIPAL")
