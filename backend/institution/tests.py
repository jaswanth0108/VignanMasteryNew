from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase

from academics.models import (
    AcademicYear,
    ClassGroup,
    Semester,
    StudentProfile,
    Subject,
    TeacherProfile,
)
from institution.models import Department, SystemConfig

User = get_user_model()

EXPECTED_DEPT_CODES = {
    "CSE",
    "CSE-AI",
    "CSE-DS",
    "AIDS",
    "ECE",
    "ECM",
    "EEE",
    "CE",
    "MECH",
    "CSE-CS",
    "IT",
}


class P0FoundationsTests(TestCase):
    def test_health_endpoint(self):
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                "status": "ok",
                "demo_mode": True,
                "service": "vignan-mastery-backend",
            },
        )

    def test_seed_demo_creates_11_departments_and_5_roles(self):
        call_command("seed_demo", stdout=StringIO())

        self.assertEqual(Department.objects.count(), 11)
        self.assertEqual(
            set(Department.objects.values_list("code", flat=True)),
            EXPECTED_DEPT_CODES,
        )

        config = SystemConfig.get_solo()
        self.assertTrue(config.demo_mode)

        for role in User.Role.values:
            self.assertTrue(
                User.objects.filter(role=role).exists(),
                f"Expected seeded user for role {role}",
            )

        self.assertTrue(User.objects.filter(login_id="ADMIN001", role=User.Role.ADMIN).exists())
        self.assertTrue(User.objects.filter(login_id="PRIN001", role=User.Role.PRINCIPAL).exists())
        self.assertTrue(User.objects.filter(login_id="HOD-CSE", role=User.Role.HOD).exists())
        self.assertTrue(User.objects.filter(login_id="TCH-CSE-01", role=User.Role.TEACHER).exists())
        self.assertTrue(User.objects.filter(login_id="23L31A0501", role=User.Role.STUDENT).exists())

    def test_seed_demo_is_idempotent(self):
        call_command("seed_demo", stdout=StringIO())
        first_counts = {
            "config": SystemConfig.objects.count(),
            "departments": Department.objects.count(),
            "years": AcademicYear.objects.count(),
            "semesters": Semester.objects.count(),
            "class_groups": ClassGroup.objects.count(),
            "subjects": Subject.objects.count(),
            "users": User.objects.count(),
            "students": StudentProfile.objects.count(),
            "teachers": TeacherProfile.objects.count(),
        }

        call_command("seed_demo", stdout=StringIO())
        second_counts = {
            "config": SystemConfig.objects.count(),
            "departments": Department.objects.count(),
            "years": AcademicYear.objects.count(),
            "semesters": Semester.objects.count(),
            "class_groups": ClassGroup.objects.count(),
            "subjects": Subject.objects.count(),
            "users": User.objects.count(),
            "students": StudentProfile.objects.count(),
            "teachers": TeacherProfile.objects.count(),
        }

        self.assertEqual(first_counts, second_counts)


class InstitutionAPITests(TestCase):
    def setUp(self):
        call_command("seed_demo", stdout=StringIO())
        self.admin = User.objects.get(login_id="ADMIN001")
        self.principal = User.objects.get(login_id="PRIN001")
        self.hod_cse = User.objects.get(login_id="HOD-CSE")
        self.teacher_cse = User.objects.get(login_id="TCH-CSE-01")
        self.student = User.objects.get(login_id="23L31A0501")
        self.cse = Department.objects.get(code="CSE")
        self.ece = Department.objects.get(code="ECE")

    def test_department_list_scoping_by_role(self):
        self.client.force_login(self.admin)
        res = self.client.get("/api/institution/departments/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.json()), 11)

        self.client.force_login(self.principal)
        res = self.client.get("/api/institution/departments/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.json()), 11)

        self.client.force_login(self.hod_cse)
        res = self.client.get("/api/institution/departments/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([d["code"] for d in res.json()], ["CSE"])

        self.client.force_login(self.teacher_cse)
        res = self.client.get("/api/institution/departments/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([d["code"] for d in res.json()], ["CSE"])

        self.client.force_login(self.student)
        res = self.client.get("/api/institution/departments/")
        self.assertEqual(res.status_code, 403)

    def test_department_crud_and_assign_hod_admin_only(self):
        self.client.force_login(self.hod_cse)
        res = self.client.post(
            "/api/institution/departments/", {"code": "BIO", "name": "Biotech"}, format="json"
        )
        self.assertEqual(res.status_code, 403)

        self.client.force_login(self.admin)
        res = self.client.post(
            "/api/institution/departments/",
            {"code": "BIO", "name": "Biotechnology"},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 201)
        dept_id = res.json()["id"]

        res = self.client.post(
            f"/api/institution/departments/{dept_id}/assign-hod/",
            {"hod_id": self.hod_cse.id},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["hod"], self.hod_cse.id)

        self.client.force_login(self.hod_cse)
        res = self.client.post(
            f"/api/institution/departments/{self.cse.id}/assign-hod/",
            {"hod_id": None},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 403)

    def test_system_config_admin_only(self):
        self.client.force_login(self.principal)
        self.assertEqual(self.client.get("/api/institution/config/").status_code, 403)

        self.client.force_login(self.admin)
        res = self.client.get("/api/institution/config/")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["demo_mode"])

        res = self.client.patch(
            "/api/institution/config/",
            {"enable_ocr": True},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()["enable_ocr"])

    def test_detailed_health_and_backup_trigger_admin_only(self):
        from audit.models import AuditLog

        self.client.force_login(self.principal)
        self.assertEqual(self.client.get("/api/institution/health/detailed/").status_code, 403)
        self.assertEqual(self.client.post("/api/institution/backup/trigger/").status_code, 403)

        self.client.force_login(self.admin)
        health_res = self.client.get("/api/institution/health/detailed/")
        self.assertEqual(health_res.status_code, 200)
        health_data = health_res.json()
        self.assertEqual(health_data["db"]["status"], "ok")
        self.assertIn("system_config", health_data)
        self.assertIn("judge0", health_data)
        self.assertEqual(set(health_data["code_submissions"].keys()) >= {"queued", "running", "accepted", "error"}, True)
        self.assertIn("active", health_data["exam_attempts"])
        self.assertEqual(set(health_data["email_delivery"].keys()) >= {"queued", "sent", "failed"}, True)

        backup_res = self.client.post("/api/institution/backup/trigger/")
        self.assertEqual(backup_res.status_code, 201)
        backup_data = backup_res.json()
        self.assertEqual(backup_data["status"], "snapshot_created")
        self.assertIn("db_engine", backup_data)
        self.assertEqual(set(backup_data["counts"].keys()), {"users", "departments", "exams", "questions"})
        self.assertTrue(AuditLog.objects.filter(action="SYSTEM_BACKUP_TRIGGERED").exists())
