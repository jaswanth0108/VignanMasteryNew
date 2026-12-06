import ast
import hashlib
import json
import os
import re
import urllib.error
import urllib.request
from typing import Any

from django.conf import settings
from django.db import transaction

from .mock_evaluator import (
    MockCompileError,
    MockRuntimeError,
    MockTimeLimitError,
    evaluate_mock_program,
)
from .models import CodeSubmission, TestCaseResult


class Judge0Client:
    """
    Client for Judge0 Community Edition REST API with a deterministic mock mode.

    IMPORTANT: Student code is NEVER executed on the application server
    (no subprocess/os.system). In mock mode, outcomes are simulated safely.
    """

    LANGUAGE_IDS = {
        CodeSubmission.Language.C: 50,
        CodeSubmission.Language.CPP: 54,
        CodeSubmission.Language.JAVA: 62,
        CodeSubmission.Language.PYTHON: 71,
    }

    STATUS_MAP = {
        1: CodeSubmission.Status.QUEUED,
        2: CodeSubmission.Status.RUNNING,
        3: CodeSubmission.Status.ACCEPTED,
        4: CodeSubmission.Status.WRONG_ANSWER,
        5: CodeSubmission.Status.TIME_LIMIT_EXCEEDED,
        6: CodeSubmission.Status.COMPILE_ERROR,
        7: CodeSubmission.Status.RUNTIME_ERROR,
        8: CodeSubmission.Status.RUNTIME_ERROR,
        9: CodeSubmission.Status.RUNTIME_ERROR,
        10: CodeSubmission.Status.RUNTIME_ERROR,
        11: CodeSubmission.Status.RUNTIME_ERROR,
        12: CodeSubmission.Status.RUNTIME_ERROR,
        13: CodeSubmission.Status.INTERNAL_ERROR,
        14: CodeSubmission.Status.RUNTIME_ERROR,
    }

    def __init__(
        self,
        base_url: str | None = None,
        auth_token: str | None = None,
        mode: str | None = None,
        timeout: int = 15,
    ) -> None:
        self.base_url = (
            base_url
            or getattr(settings, "JUDGE0_URL", "")
            or os.environ.get("JUDGE0_URL", "http://localhost:2358")
        ).rstrip("/")
        self.auth_token = (
            auth_token
            if auth_token is not None
            else (
                getattr(settings, "JUDGE0_AUTH_TOKEN", "")
                or os.environ.get("JUDGE0_AUTH_TOKEN", "")
            )
        )
        raw_mode = (
            mode
            if mode is not None
            else (
                getattr(settings, "JUDGE0_MODE", "")
                or os.environ.get("JUDGE0_MODE", "")
            )
        )
        self.mode = raw_mode.strip().lower() if raw_mode else "mock"
        self.timeout = timeout

    def execute(
        self,
        language: str,
        source_code: str,
        stdin: str = "",
        time_limit_ms: int = 2000,
        memory_limit_kb: int = 262144,
    ) -> dict[str, Any]:
        """Execute source_code via Judge0 REST API or deterministic mock simulator."""
        if language not in self.LANGUAGE_IDS:
            raise ValueError(f"Unsupported language: {language}")

        if self.mode in {"live", "judge0", "http", "real"}:
            return self._execute_remote(
                language=language,
                source_code=source_code,
                stdin=stdin,
                time_limit_ms=time_limit_ms,
                memory_limit_kb=memory_limit_kb,
            )
        return self._execute_mock(
            language=language,
            source_code=source_code,
            stdin=stdin,
            time_limit_ms=time_limit_ms,
            memory_limit_kb=memory_limit_kb,
        )

    def _execute_remote(
        self,
        language: str,
        source_code: str,
        stdin: str,
        time_limit_ms: int,
        memory_limit_kb: int,
    ) -> dict[str, Any]:
        url = f"{self.base_url}/submissions?base64_encoded=false&wait=true"
        payload = {
            "language_id": self.LANGUAGE_IDS[language],
            "source_code": source_code,
            "stdin": stdin,
            "cpu_time_limit": max(0.1, round(time_limit_ms / 1000.0, 3)),
            "memory_limit": memory_limit_kb,
        }
        headers = {"Content-Type": "application/json"}
        if self.auth_token:
            headers["X-Auth-Token"] = self.auth_token

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
            return {
                "token": "",
                "status": CodeSubmission.Status.INTERNAL_ERROR,
                "stdout": "",
                "stderr": f"Judge0 request failed: {exc}",
                "compile_output": "",
                "execution_time_ms": None,
                "memory_kb": None,
            }

        status_id = (data.get("status") or {}).get("id", 13)
        status = self.STATUS_MAP.get(status_id, CodeSubmission.Status.INTERNAL_ERROR)
        raw_time = data.get("time")
        time_ms = round(float(raw_time) * 1000.0, 2) if raw_time is not None else None
        memory_kb = data.get("memory")
        if memory_kb is not None:
            memory_kb = int(memory_kb)
            if memory_kb > memory_limit_kb and status == CodeSubmission.Status.RUNTIME_ERROR:
                status = CodeSubmission.Status.MEMORY_LIMIT_EXCEEDED

        return {
            "token": data.get("token") or "",
            "status": status,
            "stdout": data.get("stdout") or "",
            "stderr": data.get("stderr") or "",
            "compile_output": data.get("compile_output") or "",
            "execution_time_ms": time_ms,
            "memory_kb": memory_kb,
        }

    def _execute_mock(
        self,
        language: str,
        source_code: str,
        stdin: str,
        time_limit_ms: int,
        memory_limit_kb: int,
    ) -> dict[str, Any]:
        digest = hashlib.sha256(
            f"{language}:{source_code}:{stdin}".encode("utf-8")
        ).hexdigest()[:12]
        token = f"mock-{digest}"
        code = source_code or ""

        if not code.strip():
            return {
                "token": token,
                "status": CodeSubmission.Status.COMPILE_ERROR,
                "stdout": "",
                "stderr": "",
                "compile_output": "Compilation error: empty source code.",
                "execution_time_ms": 0.0,
                "memory_kb": 0,
            }

        if "__MLE__" in code or "MEMORY_LIMIT_EXCEEDED" in code:
            return {
                "token": token,
                "status": CodeSubmission.Status.MEMORY_LIMIT_EXCEEDED,
                "stdout": "",
                "stderr": "Memory limit exceeded.",
                "compile_output": "",
                "execution_time_ms": 50.0,
                "memory_kb": memory_limit_kb + 1024,
            }

        if (
            "__TLE__" in code
            or "TIME_LIMIT_EXCEEDED" in code
            or "while True: pass" in code
            or "while(1){}" in code
            or "while (1) {}" in code
        ):
            return {
                "token": token,
                "status": CodeSubmission.Status.TIME_LIMIT_EXCEEDED,
                "stdout": "",
                "stderr": "Time limit exceeded.",
                "compile_output": "",
                "execution_time_ms": float(time_limit_ms) + 10.0,
                "memory_kb": 1024,
            }

        if "__CE__" in code or "COMPILE_ERROR" in code or "SYNTAX_ERROR" in code:
            return {
                "token": token,
                "status": CodeSubmission.Status.COMPILE_ERROR,
                "stdout": "",
                "stderr": "",
                "compile_output": f"Mock {language} compilation error.",
                "execution_time_ms": 0.0,
                "memory_kb": 0,
            }

        if language == CodeSubmission.Language.PYTHON:
            try:
                ast.parse(code)
            except SyntaxError as exc:
                return {
                    "token": token,
                    "status": CodeSubmission.Status.COMPILE_ERROR,
                    "stdout": "",
                    "stderr": "",
                    "compile_output": f"SyntaxError: {exc.msg} (line {exc.lineno})",
                    "execution_time_ms": 0.0,
                    "memory_kb": 0,
                }

        if (
            "__RE__" in code
            or "RUNTIME_ERROR" in code
            or "1/0" in code
            or "1 / 0" in code
            or "ZeroDivisionError" in code
            or "raise RuntimeError" in code
        ):
            return {
                "token": token,
                "status": CodeSubmission.Status.RUNTIME_ERROR,
                "stdout": "",
                "stderr": f"Mock {language} runtime error: abnormal termination.",
                "compile_output": "",
                "execution_time_ms": 15.0,
                "memory_kb": 1024,
            }

        try:
            stdout = self._simulate_mock_stdout(language, code, stdin)
        except MockCompileError as exc:
            return {
                "token": token,
                "status": CodeSubmission.Status.COMPILE_ERROR,
                "stdout": "",
                "stderr": "",
                "compile_output": str(exc),
                "execution_time_ms": 0.0,
                "memory_kb": 0,
            }
        except MockTimeLimitError as exc:
            return {
                "token": token,
                "status": CodeSubmission.Status.TIME_LIMIT_EXCEEDED,
                "stdout": "",
                "stderr": str(exc),
                "compile_output": "",
                "execution_time_ms": float(time_limit_ms) + 10.0,
                "memory_kb": 1024,
            }
        except MockRuntimeError as exc:
            return {
                "token": token,
                "status": CodeSubmission.Status.RUNTIME_ERROR,
                "stdout": "",
                "stderr": str(exc),
                "compile_output": "",
                "execution_time_ms": 15.0,
                "memory_kb": 1024,
            }

        return {
            "token": token,
            "status": CodeSubmission.Status.ACCEPTED,
            "stdout": stdout,
            "stderr": "",
            "compile_output": "",
            "execution_time_ms": 12.0,
            "memory_kb": 1024,
        }

    @staticmethod
    def _simulate_mock_stdout(language: str, code: str, stdin: str) -> str:
        if "__WRONG_ANSWER__" in code:
            return "WRONG_OUTPUT\n"

        explicit = re.search(r"__OUTPUT__:([^\n\r]*)", code)
        if explicit:
            return explicit.group(1) + "\n"

        if "__ECHO__" in code or "print(input())" in code:
            return stdin if stdin.endswith("\n") or not stdin else f"{stdin}\n"

        evaluated = evaluate_mock_program(language, code, stdin)
        if evaluated:
            return evaluated if evaluated.endswith("\n") else f"{evaluated}\n"

        literals: list[str] = []
        if language == CodeSubmission.Language.PYTHON:
            literals = re.findall(r"""print\(\s*(['"])(.*?)\1\s*\)""", code)
            literals = [m[1] for m in literals]
        elif language == CodeSubmission.Language.C:
            literals = re.findall(r'printf\(\s*"([^"]*)"\s*\)', code)
            literals = [m.replace("\\n", "\n") for m in literals]
            if literals:
                return "".join(literals)
        elif language == CodeSubmission.Language.CPP:
            literals = re.findall(r'cout\s*<<\s*"([^"]*)"', code)
            literals = [m.replace("\\n", "\n") for m in literals]
            if literals:
                joined = "".join(literals)
                return joined if joined.endswith("\n") else f"{joined}\n"
        elif language == CodeSubmission.Language.JAVA:
            literals = re.findall(r'System\.out\.println?\(\s*"([^"]*)"\s*\)', code)

        if literals:
            return "\n".join(literals) + "\n"

        if stdin:
            return stdin if stdin.endswith("\n") else f"{stdin}\n"

        return ""


def _normalize_output(text: str) -> str:
    return (text or "").replace("\r\n", "\n").strip()


def execute_practice_code(
    user,
    language: str,
    source_code: str,
    stdin: str = "",
    client: Judge0Client | None = None,
) -> CodeSubmission:
    """Create a practice CodeSubmission and run it through Judge0Client."""
    submission = CodeSubmission.objects.create(
        student=user,
        language=language,
        source_code=source_code,
        stdin=stdin or "",
        is_practice=True,
        status=CodeSubmission.Status.QUEUED,
    )
    judge_client = client or Judge0Client()
    result = judge_client.execute(
        language=language,
        source_code=source_code,
        stdin=stdin or "",
    )
    submission.judge0_token = result["token"]
    submission.status = result["status"]
    submission.stdout = result["stdout"]
    submission.stderr = result["stderr"]
    submission.compile_output = result["compile_output"]
    submission.execution_time_ms = result["execution_time_ms"]
    submission.memory_kb = result["memory_kb"]
    submission.save()
    return submission


def evaluate_submission_against_testcases(
    submission: CodeSubmission,
    test_cases: list[dict[str, Any]],
    max_marks: float = 10.0,
    time_limit_ms: int = 2000,
    memory_limit_kb: int = 262144,
    client: Judge0Client | None = None,
) -> CodeSubmission:
    """
    Evaluate a CodeSubmission against a list of test case dicts.

    Each test case dict may contain:
      - id / test_case_id (int)
      - input_data / stdin (str)
      - expected_output (str)
      - is_hidden (bool, default False)
      - weight (float, default 1.0)
    Computes partial marks = (passed_weight / total_weight) * max_marks.
    """
    judge_client = client or Judge0Client()
    total_tests = len(test_cases)
    passed_tests = 0
    total_weight = 0.0
    passed_weight = 0.0
    statuses: list[str] = []
    max_time_ms: float | None = None
    max_memory_kb: int | None = None
    first_stdout = ""
    first_stderr = ""
    first_compile_output = ""
    first_token = ""

    results_to_create: list[TestCaseResult] = []

    for idx, tc in enumerate(test_cases, start=1):
        tc_id = int(tc.get("id") or tc.get("test_case_id") or idx)
        tc_input = tc.get("input_data") if "input_data" in tc else tc.get("stdin", "")
        tc_expected = tc.get("expected_output", "")
        is_hidden = bool(tc.get("is_hidden", False))
        weight = float(tc.get("weight", 1.0) or 1.0)
        total_weight += weight

        res = judge_client.execute(
            language=submission.language,
            source_code=submission.source_code,
            stdin=tc_input or "",
            time_limit_ms=time_limit_ms,
            memory_limit_kb=memory_limit_kb,
        )

        if idx == 1:
            first_token = res["token"]
            first_stdout = res["stdout"]
            first_stderr = res["stderr"]
            first_compile_output = res["compile_output"]

        tc_status = res["status"]
        passed = False
        if tc_status == CodeSubmission.Status.ACCEPTED:
            if _normalize_output(res["stdout"]) == _normalize_output(tc_expected):
                passed = True
                passed_tests += 1
                passed_weight += weight
            else:
                tc_status = CodeSubmission.Status.WRONG_ANSWER

        statuses.append(tc_status)
        if res["execution_time_ms"] is not None:
            max_time_ms = (
                res["execution_time_ms"]
                if max_time_ms is None
                else max(max_time_ms, res["execution_time_ms"])
            )
        if res["memory_kb"] is not None:
            max_memory_kb = (
                res["memory_kb"]
                if max_memory_kb is None
                else max(max_memory_kb, res["memory_kb"])
            )

        results_to_create.append(
            TestCaseResult(
                submission=submission,
                test_case_id=tc_id,
                is_hidden=is_hidden,
                passed=passed,
                status=tc_status,
                stdout=res["stdout"],
                stderr=res["stderr"],
                time_ms=res["execution_time_ms"],
                memory_kb=res["memory_kb"],
            )
        )

    if total_tests > 0 and passed_tests == total_tests:
        overall_status = CodeSubmission.Status.ACCEPTED
    elif CodeSubmission.Status.COMPILE_ERROR in statuses:
        overall_status = CodeSubmission.Status.COMPILE_ERROR
    elif CodeSubmission.Status.TIME_LIMIT_EXCEEDED in statuses:
        overall_status = CodeSubmission.Status.TIME_LIMIT_EXCEEDED
    elif CodeSubmission.Status.MEMORY_LIMIT_EXCEEDED in statuses:
        overall_status = CodeSubmission.Status.MEMORY_LIMIT_EXCEEDED
    elif CodeSubmission.Status.RUNTIME_ERROR in statuses:
        overall_status = CodeSubmission.Status.RUNTIME_ERROR
    elif CodeSubmission.Status.INTERNAL_ERROR in statuses:
        overall_status = CodeSubmission.Status.INTERNAL_ERROR
    else:
        overall_status = CodeSubmission.Status.WRONG_ANSWER

    score = round((passed_weight / total_weight) * float(max_marks), 2) if total_weight > 0 else 0.0

    with transaction.atomic():
        submission.test_results.all().delete()
        TestCaseResult.objects.bulk_create(results_to_create)
        submission.judge0_token = first_token
        submission.status = overall_status
        submission.stdout = first_stdout
        submission.stderr = first_stderr
        submission.compile_output = first_compile_output
        submission.execution_time_ms = max_time_ms
        submission.memory_kb = max_memory_kb
        submission.passed_tests = passed_tests
        submission.total_tests = total_tests
        submission.score = score
        submission.save()

    return submission
