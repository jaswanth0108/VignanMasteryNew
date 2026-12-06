from datetime import timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import LoginAttempt, PasswordResetRequest, UserSession

User = get_user_model()
DEMO_PASSWORD = "Demo@1234"


@override_settings(
    REST_FRAMEWORK={
        "DEFAULT_AUTHENTICATION_CLASSES": [
            "accounts.authentication.UserSessionAuthentication",
            "rest_framework.authentication.SessionAuthentication",
        ],
        "DEFAULT_PERMISSION_CLASSES": [
            "rest_framework.permissions.IsAuthenticated",
        ],
        "DEFAULT_THROTTLE_RATES": {
            "login": "1000/minute",
            "anon": "1000/minute",
            "user": "1000/minute",
        },
        "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
        "PAGE_SIZE": 25,
    }
)
class AccountsAuthTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_demo", stdout=StringIO())

    def _login(self, role: str, login_id: str, password: str = DEMO_PASSWORD, **extra):
        payload = {"role": role, "login_id": login_id, "password": password, **extra}
        return self.client.post("/api/accounts/login/", payload, format="json")

    def test_login_all_5_roles_and_me(self):
        cases = [
            (User.Role.STUDENT, "23L31A0501"),
            (User.Role.TEACHER, "TCH-CSE-01"),
            (User.Role.HOD, "HOD-CSE"),
            (User.Role.PRINCIPAL, "PRIN001"),
            (User.Role.ADMIN, "ADMIN001"),
        ]
        for role, login_id in cases:
            res = self._login(role, login_id)
            self.assertEqual(res.status_code, 200, f"Login failed for {role}: {res.content}")
            token = res.data["token"]
            self.assertEqual(res.data["user"]["role"], role)
            self.assertEqual(res.data["user"]["login_id"], login_id)

            self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
            me_res = self.client.get("/api/accounts/me/")
            self.assertEqual(me_res.status_code, 200)
            self.assertEqual(me_res.data["login_id"], login_id)
            self.client.credentials()

    def test_wrong_password_and_role_mismatch(self):
        res = self._login(User.Role.STUDENT, "23L31A0501", password="WrongPassword!")
        self.assertEqual(res.status_code, 401)
        self.assertTrue(
            LoginAttempt.objects.filter(
                login_id="23L31A0501", success=False, failure_reason="invalid_credentials"
            ).exists()
        )

        res_role = self._login(User.Role.ADMIN, "23L31A0501")
        self.assertEqual(res_role.status_code, 403)
        self.assertTrue(
            LoginAttempt.objects.filter(
                login_id="23L31A0501", success=False, failure_reason="role_mismatch"
            ).exists()
        )

    def test_inactive_user_cannot_login(self):
        user = User.objects.get(login_id="23L31A0501")
        user.is_active = False
        user.save(update_fields=["is_active"])

        res = self._login(User.Role.STUDENT, "23L31A0501")
        self.assertEqual(res.status_code, 403)

    def test_session_expiry_and_duplicate_session_detection_and_logout(self):
        first = self._login(User.Role.TEACHER, "TCH-CSE-01")
        self.assertEqual(first.status_code, 200)
        self.assertFalse(first.data["duplicate_session_detected"])
        first_token = first.data["token"]

        second = self._login(User.Role.TEACHER, "TCH-CSE-01")
        self.assertEqual(second.status_code, 200)
        self.assertTrue(second.data["duplicate_session_detected"])
        second_token = second.data["token"]

        # Logout revokes second_token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {second_token}")
        logout_res = self.client.post("/api/accounts/logout/")
        self.assertEqual(logout_res.status_code, 200)
        me_after_logout = self.client.get("/api/accounts/me/")
        self.assertEqual(me_after_logout.status_code, 401)

        # Force-expire first_token
        session = UserSession.objects.get(token=first_token)
        session.expires_at = timezone.now() - timedelta(minutes=1)
        session.save(update_fields=["expires_at"])
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {first_token}")
        me_expired = self.client.get("/api/accounts/me/")
        self.assertEqual(me_expired.status_code, 401)
        self.client.credentials()

    def test_rate_limiting_after_failed_attempts(self):
        for _ in range(5):
            res = self._login(User.Role.STUDENT, "23L31A0501", password="BadPassword123")
            self.assertEqual(res.status_code, 401)

        blocked = self._login(User.Role.STUDENT, "23L31A0501", password=DEMO_PASSWORD)
        self.assertEqual(blocked.status_code, 429)

    def test_change_password_and_forgot_reset_password(self):
        res = self._login(User.Role.STUDENT, "23L31A0501")
        token = res.data["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        bad_cp = self.client.post(
            "/api/accounts/change-password/",
            {"old_password": "wrong", "new_password": "NewStrong@Password99"},
            format="json",
        )
        self.assertEqual(bad_cp.status_code, 400)

        cp = self.client.post(
            "/api/accounts/change-password/",
            {"old_password": DEMO_PASSWORD, "new_password": "NewStrong@Password99"},
            format="json",
        )
        self.assertEqual(cp.status_code, 200)
        self.client.credentials()

        # Forgot & reset password
        fp = self.client.post(
            "/api/accounts/forgot-password/",
            {"login_id": "23L31A0501", "role": User.Role.STUDENT},
            format="json",
        )
        self.assertEqual(fp.status_code, 200)
        reset_req = PasswordResetRequest.objects.filter(
            user__login_id="23L31A0501", is_recovery_request=False, used=False
        ).first()
        self.assertIsNotNone(reset_req)

        rp = self.client.post(
            "/api/accounts/reset-password/",
            {"token": reset_req.token, "new_password": "ResetStrong@Password88"},
            format="json",
        )
        self.assertEqual(rp.status_code, 200)

        relogin = self._login(User.Role.STUDENT, "23L31A0501", password="ResetStrong@Password88")
        self.assertEqual(relogin.status_code, 200)

    def test_recovery_request_and_hod_scoping(self):
        # Student in CSE submits recovery request
        rec = self.client.post(
            "/api/accounts/recovery-request/",
            {"login_id": "23L31A0501", "role": User.Role.STUDENT, "reason": "Locked out"},
            format="json",
        )
        self.assertEqual(rec.status_code, 201)
        req_obj = PasswordResetRequest.objects.filter(
            user__login_id="23L31A0501", is_recovery_request=True, used=False
        ).first()
        self.assertIsNotNone(req_obj)

        # HOD-ECE cannot approve CSE student's recovery
        hod_ece = self._login(User.Role.HOD, "HOD-ECE").data["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {hod_ece}")
        forbidden_approve = self.client.post(f"/api/accounts/recovery-requests/{req_obj.id}/approve/")
        self.assertEqual(forbidden_approve.status_code, 403)

        # HOD-CSE can approve CSE student's recovery
        hod_cse = self._login(User.Role.HOD, "HOD-CSE").data["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {hod_cse}")
        ok_approve = self.client.post(f"/api/accounts/recovery-requests/{req_obj.id}/approve/")
        self.assertEqual(ok_approve.status_code, 200)
        self.assertIn("temporary_password", ok_approve.data)
        self.client.credentials()
