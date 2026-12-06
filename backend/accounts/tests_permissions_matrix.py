from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import override_settings
from rest_framework.test import APITestCase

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
class RoleEndpointPermissionMatrixTests(APITestCase):
    """Automated role x endpoint RBAC matrix across all 5 roles + unauthenticated."""

    @classmethod
    def setUpTestData(cls):
        call_command("seed_demo", stdout=StringIO())

    def setUp(self):
        self.tokens = {}
        for role, login_id in [
            (User.Role.STUDENT, "23L31A0501"),
            (User.Role.TEACHER, "TCH-CSE-01"),
            (User.Role.HOD, "HOD-CSE"),
            (User.Role.PRINCIPAL, "PRIN001"),
            (User.Role.ADMIN, "ADMIN001"),
        ]:
            res = self.client.post(
                "/api/accounts/login/",
                {"role": role, "login_id": login_id, "password": DEMO_PASSWORD},
                format="json",
            )
            self.assertEqual(res.status_code, 200)
            self.tokens[role] = res.data["token"]
        self.client.cookies.clear()

        self.cse_student = User.objects.get(login_id="23L31A0501")
        # Create a separate CSE student as the target of activate/deactivate/reset-password
        # so self.tokens[STUDENT] remains valid throughout the matrix.
        from academics.models import StudentProfile
        from institution.models import Department

        cse_dept = Department.objects.get(code="CSE")
        self.target_cse_student = User.objects.create_user(
            login_id="23L31A0599",
            password=DEMO_PASSWORD,
            full_name="Matrix Target CSE Student",
            role=User.Role.STUDENT,
        )
        StudentProfile.objects.create(
            user=self.target_cse_student,
            reg_no="23L31A0599",
            department=cse_dept,
        )
        self.other_student = (
            User.objects.filter(role=User.Role.STUDENT)
            .exclude(login_id__in=["23L31A0501", "23L31A0599"])
            .first()
        )

    def _call(self, role, method: str, path: str, data=None):
        if role is None:
            self.client.credentials()
        else:
            self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {self.tokens[role]}")
        fn = getattr(self.client, method.lower())
        return fn(path, data or {}, format="json")

    def test_p1_accounts_and_audit_matrix(self):
        # Matrix: (method, path, {role_or_None: expected_status_set})
        matrix = [
            (
                "GET",
                "/api/accounts/me/",
                {
                    None: {401},
                    User.Role.STUDENT: {200},
                    User.Role.TEACHER: {200},
                    User.Role.HOD: {200},
                    User.Role.PRINCIPAL: {200},
                    User.Role.ADMIN: {200},
                },
            ),
            (
                "GET",
                "/api/accounts/recovery-requests/",
                {
                    None: {401},
                    User.Role.STUDENT: {403},
                    User.Role.TEACHER: {403},
                    User.Role.HOD: {200},
                    User.Role.PRINCIPAL: {403},
                    User.Role.ADMIN: {200},
                },
            ),
            (
                "POST",
                f"/api/accounts/users/{self.target_cse_student.id}/deactivate/",
                {
                    None: {401},
                    User.Role.STUDENT: {403},
                    User.Role.TEACHER: {403},
                    User.Role.HOD: {200},
                    User.Role.PRINCIPAL: {403},
                    User.Role.ADMIN: {200},
                },
            ),
            (
                "POST",
                f"/api/accounts/users/{self.target_cse_student.id}/activate/",
                {
                    None: {401},
                    User.Role.STUDENT: {403},
                    User.Role.TEACHER: {403},
                    User.Role.HOD: {200},
                    User.Role.PRINCIPAL: {403},
                    User.Role.ADMIN: {200},
                },
            ),
            (
                "POST",
                f"/api/accounts/users/{self.other_student.id}/deactivate/",
                {
                    None: {401},
                    User.Role.STUDENT: {403},
                    User.Role.TEACHER: {403},
                    User.Role.HOD: {403},  # Cross-department student forbidden for HOD-CSE
                    User.Role.PRINCIPAL: {403},
                    User.Role.ADMIN: {200},
                },
            ),
            (
                "POST",
                f"/api/accounts/users/{self.target_cse_student.id}/admin-reset-password/",
                {
                    None: {401},
                    User.Role.STUDENT: {403},
                    User.Role.TEACHER: {403},
                    User.Role.HOD: {200},
                    User.Role.PRINCIPAL: {403},
                    User.Role.ADMIN: {200},
                },
            ),
            (
                "GET",
                "/api/audit/logs/",
                {
                    None: {401},
                    User.Role.STUDENT: {403},
                    User.Role.TEACHER: {403},
                    User.Role.HOD: {403},
                    User.Role.PRINCIPAL: {403},
                    User.Role.ADMIN: {200},
                },
            ),
        ]

        for method, path, expectations in matrix:
            for role, allowed_statuses in expectations.items():
                res = self._call(role, method, path)
                self.assertIn(
                    res.status_code,
                    allowed_statuses,
                    f"RBAC mismatch for role={role} on {method} {path}: "
                    f"got {res.status_code}, expected {allowed_statuses}",
                )
