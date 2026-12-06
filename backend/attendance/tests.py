from datetime import timedelta
from unittest.mock import patch
from urllib.error import URLError

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.urls import include, path
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import AcademicYear, ClassGroup, Department, StudentProfile
from attendance.models import AttendanceAccessLog, AttendanceRecord
from attendance.providers import (
    DemoAttendanceProvider,
    PlaywrightAttendanceProvider,
    TrackerUnavailableError,
    get_attendance_provider,
)
from institution.models import SystemConfig

User = get_user_model()

# Local test URLConf so attendance tests do not depend on backend/config/urls.py edits.
urlpatterns = [
    path("api/attendance/", include("attendance.urls")),
]


class AttendanceProviderTests(TestCase):
    def test_demo_provider_returns_expected_structure(self):
        provider = DemoAttendanceProvider()
        data = provider.fetch_student_attendance("23L31A0501")

        self.assertEqual(data["verified_reg_no"], "23L31A0501")
        self.assertEqual(data["provider"], "demo")
        self.assertTrue(data["is_demo"])
        self.assertGreater(data["held"], 0)
        self.assertGreaterEqual(data["attended"], 0)
        self.assertGreater(data["overall_pct"], 0.0)
        self.assertIn("skippable", data)
        self.assertIsInstance(data["subject_wise"], list)
        self.assertGreater(len(data["subject_wise"]), 0)
        self.assertIsInstance(data["daily_history"], list)
        self.assertIsInstance(data["period_wise"], list)

    def test_playwright_provider_disabled_by_default(self):
        provider = PlaywrightAttendanceProvider()
        self.assertFalse(provider.is_enabled())
        with self.assertRaises(TrackerUnavailableError) as ctx:
            provider.fetch_student_attendance("23L31A0501")
        self.assertEqual(ctx.exception.code, "playwright_disabled")

    @override_settings(ATTENDANCE_PLAYWRIGHT_ENABLED=True)
    @patch("attendance.providers.urlopen", side_effect=URLError("network unreachable"))
    def test_playwright_provider_unreachable_raises_tracker_unavailable(self, _mock_urlopen):
        provider = PlaywrightAttendanceProvider()
        self.assertTrue(provider.is_enabled())
        with self.assertRaises(TrackerUnavailableError) as ctx:
            provider.fetch_student_attendance("23L31A0501")
        self.assertEqual(ctx.exception.code, "tracker_unreachable")

    def test_factory_reads_system_config_and_settings(self):
        self.assertIsInstance(get_attendance_provider(), DemoAttendanceProvider)

        config = SystemConfig.get_solo()
        config.attendance_provider = "playwright"
        config.save()
        self.assertIsInstance(get_attendance_provider(), PlaywrightAttendanceProvider)

        config.attendance_provider = "demo"
        config.save()
        with override_settings(ATTENDANCE_PROVIDER="playwright"):
            self.assertIsInstance(get_attendance_provider(), PlaywrightAttendanceProvider)


@override_settings(ROOT_URLCONF=__name__)
class AttendanceApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.cse_hod = User.objects.create_user(
            login_id="HOD-CSE",
            password="Password123!",
            full_name="CSE HOD",
            role=User.Role.HOD,
        )
        self.ece_hod = User.objects.create_user(
            login_id="HOD-ECE",
            password="Password123!",
            full_name="ECE HOD",
            role=User.Role.HOD,
        )
        self.principal = User.objects.create_user(
            login_id="PRIN001",
            password="Password123!",
            full_name="Principal",
            role=User.Role.PRINCIPAL,
        )
        self.admin = User.objects.create_user(
            login_id="ADMIN001",
            password="Password123!",
            full_name="Admin",
            role=User.Role.ADMIN,
        )
        self.teacher = User.objects.create_user(
            login_id="TCH-CSE-01",
            password="Password123!",
            full_name="Teacher",
            role=User.Role.TEACHER,
        )

        self.dept_cse = Department.objects.create(code="CSE", name="Computer Science", hod=self.cse_hod)
        self.dept_ece = Department.objects.create(code="ECE", name="Electronics", hod=self.ece_hod)

        self.year = AcademicYear.objects.create(name="2026-27", is_current=True)
        self.cg_cse = ClassGroup.objects.create(
            department=self.dept_cse,
            academic_year=self.year,
            year_of_study=3,
            section="A",
            name="III CSE A",
        )
        self.cg_ece = ClassGroup.objects.create(
            department=self.dept_ece,
            academic_year=self.year,
            year_of_study=3,
            section="A",
            name="III ECE A",
        )

        self.student_cse_user = User.objects.create_user(
            login_id="23L31A0501",
            password="Password123!",
            full_name="Alice CSE",
            role=User.Role.STUDENT,
        )
        self.student_cse = StudentProfile.objects.create(
            user=self.student_cse_user,
            reg_no="23L31A0501",
            department=self.dept_cse,
            class_group=self.cg_cse,
        )

        self.student_ece_user = User.objects.create_user(
            login_id="23L31A0401",
            password="Password123!",
            full_name="Bob ECE",
            role=User.Role.STUDENT,
        )
        self.student_ece = StudentProfile.objects.create(
            user=self.student_ece_user,
            reg_no="23L31A0401",
            department=self.dept_ece,
            class_group=self.cg_ece,
        )

    def test_me_auto_syncs_and_logs_access(self):
        self.client.force_authenticate(user=self.student_cse_user)
        resp = self.client.get("/api/attendance/me/")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["reg_no"], "23L31A0501")
        self.assertTrue(body["is_demo"])
        self.assertEqual(body["provider"], "demo")
        self.assertEqual(AttendanceRecord.objects.filter(student=self.student_cse).count(), 1)
        self.assertEqual(
            AttendanceAccessLog.objects.filter(
                student=self.student_cse,
                accessed_by=self.student_cse_user,
                status=AttendanceAccessLog.Status.SUCCESS,
            ).count(),
            1,
        )

        # Second call within stale window reuses record and still logs access
        resp2 = self.client.get("/api/attendance/me/")
        self.assertEqual(resp2.status_code, 200)
        self.assertEqual(AttendanceRecord.objects.filter(student=self.student_cse).count(), 1)
        self.assertEqual(AttendanceAccessLog.objects.filter(student=self.student_cse).count(), 2)

    def test_me_resyncs_when_stale(self):
        self.client.force_authenticate(user=self.student_cse_user)
        self.client.get("/api/attendance/me/")
        rec = AttendanceRecord.objects.get(student=self.student_cse)
        rec.synced_at = timezone.now() - timedelta(minutes=30)
        rec.save(update_fields=["synced_at"])

        resp = self.client.get("/api/attendance/me/")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(AttendanceRecord.objects.filter(student=self.student_cse).count(), 2)

    @patch.object(DemoAttendanceProvider, "fetch_student_attendance")
    def test_reg_no_verification_rejects_mismatch(self, mock_fetch):
        mock_fetch.return_value = {
            "verified_reg_no": "99L99A9999",
            "provider": "demo",
            "is_demo": True,
            "overall_pct": 80.0,
            "attended": 40,
            "held": 50,
            "skippable": 3,
            "subject_wise": [],
            "daily_history": [],
            "period_wise": [],
        }
        self.client.force_authenticate(user=self.student_cse_user)
        resp = self.client.get("/api/attendance/me/")
        self.assertEqual(resp.status_code, 403)
        self.assertEqual(resp.json()["code"], "reg_no_mismatch")
        self.assertEqual(
            AttendanceAccessLog.objects.filter(
                student=self.student_cse,
                status=AttendanceAccessLog.Status.MISMATCH,
            ).count(),
            1,
        )

    @override_settings(ATTENDANCE_PROVIDER="playwright", ATTENDANCE_PLAYWRIGHT_ENABLED=False)
    def test_me_returns_503_and_logs_error_when_playwright_disabled(self):
        self.client.force_authenticate(user=self.student_cse_user)
        resp = self.client.get("/api/attendance/me/")
        self.assertEqual(resp.status_code, 503)
        self.assertEqual(resp.json()["code"], "playwright_disabled")
        self.assertEqual(
            AttendanceAccessLog.objects.filter(
                student=self.student_cse,
                status=AttendanceAccessLog.Status.ERROR,
            ).count(),
            1,
        )

    def test_refresh_throttling_and_cooldown_expiry(self):
        self.client.force_authenticate(user=self.student_cse_user)
        first = self.client.post("/api/attendance/refresh/")
        self.assertEqual(first.status_code, 200)

        throttled = self.client.post("/api/attendance/refresh/")
        self.assertEqual(throttled.status_code, 429)
        self.assertEqual(throttled.json()["code"], "refresh_throttled")
        self.assertGreaterEqual(throttled.json()["retry_after"], 1)
        self.assertEqual(
            AttendanceAccessLog.objects.filter(
                student=self.student_cse,
                status=AttendanceAccessLog.Status.THROTTLED,
            ).count(),
            1,
        )

        # Expire cooldown
        rec = AttendanceRecord.objects.filter(student=self.student_cse).order_by("-synced_at").first()
        rec.synced_at = timezone.now() - timedelta(seconds=65)
        rec.save(update_fields=["synced_at"])

        second = self.client.post("/api/attendance/refresh/")
        self.assertEqual(second.status_code, 200)
        self.assertEqual(AttendanceRecord.objects.filter(student=self.student_cse).count(), 2)

    def test_rbac_for_me_refresh_and_overview(self):
        # Unauthenticated
        self.assertEqual(self.client.get("/api/attendance/me/").status_code, 401)
        self.assertEqual(self.client.get("/api/attendance/overview/").status_code, 401)

        # Non-students cannot call /me/ or /refresh/
        for non_student in (self.teacher, self.cse_hod, self.principal, self.admin):
            self.client.force_authenticate(user=non_student)
            self.assertEqual(self.client.get("/api/attendance/me/").status_code, 403)
            self.assertEqual(self.client.post("/api/attendance/refresh/").status_code, 403)

        # Student and Teacher cannot call /overview/
        for unauthorized in (self.student_cse_user, self.teacher):
            self.client.force_authenticate(user=unauthorized)
            self.assertEqual(self.client.get("/api/attendance/overview/").status_code, 403)

        # Seed records for both students
        AttendanceRecord.objects.create(
            student=self.student_cse,
            reg_no=self.student_cse.reg_no,
            overall_pct=82.0,
            attended=82,
            held=100,
        )
        AttendanceRecord.objects.create(
            student=self.student_ece,
            reg_no=self.student_ece.reg_no,
            overall_pct=60.0,
            attended=60,
            held=100,
        )

        # HOD sees only own department (CSE)
        self.client.force_authenticate(user=self.cse_hod)
        hod_resp = self.client.get("/api/attendance/overview/")
        self.assertEqual(hod_resp.status_code, 200)
        hod_data = hod_resp.json()
        self.assertEqual(hod_data["total_students"], 1)
        self.assertEqual([s["reg_no"] for s in hod_data["students"]], ["23L31A0501"])

        # Principal & Admin see all departments
        for leader in (self.principal, self.admin):
            self.client.force_authenticate(user=leader)
            resp = self.client.get("/api/attendance/overview/")
            self.assertEqual(resp.status_code, 200)
            data = resp.json()
            self.assertEqual(data["total_students"], 2)
            self.assertEqual(data["eligible_count"], 1)
            self.assertEqual(data["shortage_count"], 1)
            self.assertEqual(len(data["department_breakdown"]), 2)