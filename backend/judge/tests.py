import io
import json
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import override_settings
from django.urls import include, path
from rest_framework import status
from rest_framework.test import APITestCase

from .models import CodeSubmission, TestCaseResult
from .serializers import TestCaseResultPublicSerializer
from .services import Judge0Client, evaluate_submission_against_testcases
from .tasks import evaluate_coding_submission_task

User = get_user_model()

urlpatterns = [
    path("api/judge/", include("judge.urls")),
]


@override_settings(ROOT_URLCONF=__name__)
class JudgeModuleTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.student = User.objects.create_user(
            login_id="student_judge",
            email="student_judge@viit.edu.in",
            password="Password123!",
            role="STUDENT",
            full_name="Judge Student",
        )
        self.other_student = User.objects.create_user(
            login_id="other_judge",
            email="other_judge@viit.edu.in",
            password="Password123!",
            role="STUDENT",
            full_name="Other Student",
        )
        self.client.force_authenticate(user=self.student)

    def test_practice_run_all_supported_languages(self):
        samples = [
            ("c", '#include <stdio.h>\nint main(){printf("Hello C\\n");return 0;}', "Hello C\n"),
            ("cpp", '#include <iostream>\nint main(){std::cout << "Hello Cpp";}', "Hello Cpp\n"),
            ("java", 'class Main { public static void main(String[] a){ System.out.println("Hello Java"); } }', "Hello Java\n"),
            ("python", 'print("Hello Python")', "Hello Python\n"),
        ]
        for lang, code, expected_stdout in samples:
            resp = self.client.post(
                "/api/judge/practice/run/",
                {"language": lang, "source_code": code, "stdin": ""},
                format="json",
            )
            self.assertEqual(resp.status_code, status.HTTP_200_OK, msg=lang)
            self.assertEqual(resp.data["language"], lang)
            self.assertEqual(resp.data["status"], CodeSubmission.Status.ACCEPTED)
            self.assertEqual(resp.data["stdout"], expected_stdout)
            self.assertTrue(resp.data["is_practice"])

    def test_practice_run_custom_stdin(self):
        resp = self.client.post(
            "/api/judge/practice/run/",
            {
                "language": "python",
                "source_code": "print(input())",
                "stdin": "42 99",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["status"], CodeSubmission.Status.ACCEPTED)
        self.assertEqual(resp.data["stdout"].strip(), "42 99")
        self.assertEqual(resp.data["stdin"], "42 99")

    def test_practice_run_compile_error(self):
        # Python AST syntax error
        resp_py = self.client.post(
            "/api/judge/practice/run/",
            {"language": "python", "source_code": "def broken(:\n    pass"},
            format="json",
        )
        self.assertEqual(resp_py.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_py.data["status"], CodeSubmission.Status.COMPILE_ERROR)
        self.assertIn("SyntaxError", resp_py.data["compile_output"])

        # C compile error marker
        resp_c = self.client.post(
            "/api/judge/practice/run/",
            {"language": "c", "source_code": "COMPILE_ERROR int main() {}"},
            format="json",
        )
        self.assertEqual(resp_c.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_c.data["status"], CodeSubmission.Status.COMPILE_ERROR)

    def test_practice_run_runtime_error_tle_mle(self):
        resp_re = self.client.post(
            "/api/judge/practice/run/",
            {"language": "python", "source_code": "x = 1 / 0"},
            format="json",
        )
        self.assertEqual(resp_re.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_re.data["status"], CodeSubmission.Status.RUNTIME_ERROR)
        self.assertTrue(resp_re.data["stderr"])

        resp_tle = self.client.post(
            "/api/judge/practice/run/",
            {"language": "python", "source_code": "while True: pass"},
            format="json",
        )
        self.assertEqual(resp_tle.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_tle.data["status"], CodeSubmission.Status.TIME_LIMIT_EXCEEDED)

        resp_mle = self.client.post(
            "/api/judge/practice/run/",
            {"language": "cpp", "source_code": "// __MLE__"},
            format="json",
        )
        self.assertEqual(resp_mle.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_mle.data["status"], CodeSubmission.Status.MEMORY_LIMIT_EXCEEDED)

    def test_practice_submissions_history_scoped_to_user(self):
        self.client.post(
            "/api/judge/practice/run/",
            {"language": "python", "source_code": 'print("mine")'},
            format="json",
        )
        CodeSubmission.objects.create(
            student=self.other_student,
            language="python",
            source_code='print("theirs")',
            is_practice=True,
            status=CodeSubmission.Status.ACCEPTED,
        )
        # Exam (non-practice) submission for same student should not appear
        CodeSubmission.objects.create(
            student=self.student,
            question_id=10,
            attempt_id=5,
            language="python",
            source_code='print("exam")',
            is_practice=False,
            status=CodeSubmission.Status.ACCEPTED,
        )

        resp = self.client.get("/api/judge/practice/submissions/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        results = resp.data["results"] if "results" in resp.data else resp.data
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["source_code"], 'print("mine")')

    def test_unauthenticated_practice_rejected(self):
        self.client.force_authenticate(user=None)
        resp = self.client.post(
            "/api/judge/practice/run/",
            {"language": "python", "source_code": 'print("hi")'},
            format="json",
        )
        self.assertIn(resp.status_code, (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN))

    def test_evaluate_testcases_partial_marks_and_hidden_masking(self):
        submission = CodeSubmission.objects.create(
            student=self.student,
            question_id=1,
            attempt_id=1,
            language="python",
            source_code="print(input())",
            is_practice=False,
        )
        test_cases = [
            {
                "id": 101,
                "input_data": "hello",
                "expected_output": "hello",
                "is_hidden": False,
                "weight": 2,
            },
            {
                "id": 102,
                "input_data": "secret_input",
                "expected_output": "different_output",
                "is_hidden": True,
                "weight": 3,
            },
        ]
        evaluate_submission_against_testcases(submission, test_cases, max_marks=10.0)
        submission.refresh_from_db()

        self.assertEqual(submission.status, CodeSubmission.Status.WRONG_ANSWER)
        self.assertEqual(submission.passed_tests, 1)
        self.assertEqual(submission.total_tests, 2)
        self.assertEqual(submission.score, 4.0)

        results = list(TestCaseResult.objects.filter(submission=submission).order_by("test_case_id"))
        self.assertEqual(len(results), 2)
        self.assertTrue(results[0].passed)
        self.assertFalse(results[0].is_hidden)
        self.assertFalse(results[1].passed)
        self.assertTrue(results[1].is_hidden)

        # Public serializer masks stdout/stderr for hidden test cases
        serialized = TestCaseResultPublicSerializer(results, many=True).data
        self.assertEqual(serialized[0]["stdout"].strip(), "hello")
        self.assertEqual(serialized[1]["stdout"], "")
        self.assertEqual(serialized[1]["stderr"], "")

    def test_celery_evaluate_coding_submission_task(self):
        submission = CodeSubmission.objects.create(
            student=self.student,
            question_id=2,
            attempt_id=2,
            language="python",
            source_code='print("42")',
            is_practice=False,
        )
        summary = evaluate_coding_submission_task(
            submission_id=submission.id,
            test_cases_payload=[
                {"id": 201, "input_data": "", "expected_output": "42", "is_hidden": False, "weight": 1}
            ],
            max_marks=5.0,
        )
        self.assertEqual(summary["status"], CodeSubmission.Status.ACCEPTED)
        self.assertEqual(summary["passed_tests"], 1)
        self.assertEqual(summary["score"], 5.0)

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
                "login": "30/minute",
                "anon": "120/minute",
                "user": "600/minute",
                "practice_judge": "2/minute",
            },
        }
    )
    def test_practice_judge_rate_limiting(self):
        cache.clear()
        payload = {"language": "python", "source_code": 'print("ok")'}
        r1 = self.client.post("/api/judge/practice/run/", payload, format="json")
        r2 = self.client.post("/api/judge/practice/run/", payload, format="json")
        r3 = self.client.post("/api/judge/practice/run/", payload, format="json")
        self.assertEqual(r1.status_code, status.HTTP_200_OK)
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertEqual(r3.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_judge0_live_mode_http_mapping(self):
        mock_response = MagicMock()
        mock_response.read.return_value = json.dumps(
            {
                "token": "abc-123",
                "status": {"id": 3, "description": "Accepted"},
                "stdout": "42\n",
                "stderr": None,
                "compile_output": None,
                "time": "0.015",
                "memory": 2048,
            }
        ).encode("utf-8")
        mock_cm = MagicMock()
        mock_cm.__enter__.return_value = mock_response
        mock_cm.__exit__.return_value = False

        with patch("urllib.request.urlopen", return_value=mock_cm) as mocked_urlopen:
            client = Judge0Client(base_url="http://judge0:2358", mode="live")
            res = client.execute("python", 'print("42")', stdin="")

        mocked_urlopen.assert_called_once()
        self.assertEqual(res["token"], "abc-123")
        self.assertEqual(res["status"], CodeSubmission.Status.ACCEPTED)
        self.assertEqual(res["stdout"], "42\n")
        self.assertEqual(res["execution_time_ms"], 15.0)
        self.assertEqual(res["memory_kb"], 2048)
