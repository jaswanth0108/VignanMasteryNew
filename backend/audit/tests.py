from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from rest_framework.test import APITestCase

from audit.models import AuditLog
from audit.services import log_audit

User = get_user_model()
DEMO_PASSWORD = "Demo@1234"


class AuditLogsTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_demo", stdout=StringIO())

    def _auth_as(self, role: str, login_id: str):
        res = self.client.post(
            "/api/accounts/login/",
            {"role": role, "login_id": login_id, "password": DEMO_PASSWORD},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['token']}")

    def test_log_audit_and_admin_filtering(self):
        admin = User.objects.get(login_id="ADMIN001")
        log_audit(
            actor=admin,
            action="CUSTOM_TEST_ACTION",
            target_type="Department",
            target_id="CSE",
            details={"note": "audit unit test"},
        )

        self._auth_as(User.Role.ADMIN, "ADMIN001")
        res = self.client.get("/api/audit/logs/?action=CUSTOM_TEST_ACTION")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["count"], 1)
        self.assertEqual(res.data["results"][0]["action"], "CUSTOM_TEST_ACTION")
        self.assertEqual(res.data["results"][0]["actor_login_id"], "ADMIN001")
        self.assertTrue(AuditLog.objects.filter(action="LOGIN_SUCCESS").exists())

    def test_non_admin_cannot_read_audit_logs(self):
        unauth = self.client.get("/api/audit/logs/")
        self.assertEqual(unauth.status_code, 401)

        for role, login_id in [
            (User.Role.STUDENT, "23L31A0501"),
            (User.Role.TEACHER, "TCH-CSE-01"),
            (User.Role.HOD, "HOD-CSE"),
            (User.Role.PRINCIPAL, "PRIN001"),
        ]:
            self._auth_as(role, login_id)
            res = self.client.get("/api/audit/logs/")
            self.assertEqual(res.status_code, 403, f"Expected 403 for {role}, got {res.status_code}")
            self.client.credentials()
