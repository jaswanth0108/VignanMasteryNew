"""
Locust load test for Vignan Mastery 2.0 targeting 100 concurrent users.

Simulates realistic traffic across all institutional roles:
- StudentUser (weight 80): login, dashboard, timetable, exam start/state,
  MCQ/coding autosave, practice compiler run, and attendance.
- TeacherUser (weight 12): login, dashboard, questionbank, and exam analytics.
- LeadershipUser (weight 8): Admin, HOD, and Principal dashboards & reports.

Run with:
    locust -f infra/loadtest/locustfile.py --host=http://localhost:8000 -u 100 -r 10
"""

from __future__ import annotations

import itertools
import os
import random
from typing import Any

from locust import HttpUser, between, task

DEFAULT_PASSWORD = os.environ.get("LOADTEST_PASSWORD", "Demo@1234")
STUDENT_IDS = [
    s.strip()
    for s in os.environ.get("LOADTEST_STUDENT_IDS", "23L31A0501").split(",")
    if s.strip()
]
TEACHER_IDS = [
    t.strip()
    for t in os.environ.get("LOADTEST_TEACHER_IDS", "TCH-CSE-01").split(",")
    if t.strip()
]
LEADERSHIP_ACCOUNTS = [
    ("ADMIN", os.environ.get("LOADTEST_ADMIN_ID", "ADMIN001"), "/api/reports/dashboard/admin/"),
    ("HOD", os.environ.get("LOADTEST_HOD_ID", "HOD-CSE"), "/api/reports/dashboard/hod/"),
    ("PRINCIPAL", os.environ.get("LOADTEST_PRINCIPAL_ID", "PRIN001"), "/api/reports/dashboard/principal/"),
]

_student_cycle = itertools.cycle(STUDENT_IDS)
_teacher_cycle = itertools.cycle(TEACHER_IDS)
_leadership_cycle = itertools.cycle(LEADERSHIP_ACCOUNTS)


def _extract_results(payload: Any) -> list[dict[str, Any]]:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict) and isinstance(payload.get("results"), list):
        return payload["results"]
    return []


class AuthenticatedRoleUser(HttpUser):
    """Base Locust user handling token-based session login and auth headers."""

    abstract = True
    wait_time = between(1.0, 3.5)
    token: str | None = None
    headers: dict[str, str]

    def login_as(self, role: str, login_id: str, password: str = DEFAULT_PASSWORD) -> bool:
        self.headers = {"Content-Type": "application/json"}
        with self.client.post(
            "/api/accounts/login/",
            json={
                "role": role,
                "login_id": login_id,
                "password": password,
                "invalidate_other_sessions": False,
            },
            name=f"/api/accounts/login/ [{role}]",
            catch_response=True,
        ) as resp:
            if resp.status_code == 200:
                data = resp.json()
                self.token = data.get("token")
                if self.token:
                    self.headers["Authorization"] = f"Bearer {self.token}"
                    resp.success()
                    return True
                resp.failure("Login succeeded without session token")
                return False
            if resp.status_code == 429:
                # Expected when LOGIN_THROTTLE_RATE is intentionally reached under load
                resp.success()
                return False
            resp.failure(f"Unexpected login status {resp.status_code}: {resp.text[:200]}")
            return False


class StudentUser(AuthenticatedRoleUser):
    """Simulates concurrent students taking exams, running practice code, and viewing portal data."""

    weight = 80

    def on_start(self) -> None:
        self.login_id = next(_student_cycle)
        self.exam_id: int | None = None
        self.attempt_id: int | None = None
        self.session_token: str = ""
        self.mcq_question_id: int | None = None
        self.coding_question_id: int | None = None

        if self.login_as("STUDENT", self.login_id):
            self._discover_exam()

    def _discover_exam(self) -> None:
        resp = self.client.get(
            "/api/exams/",
            headers=self.headers,
            name="/api/exams/ [STUDENT]",
        )
        if resp.status_code != 200:
            return
        exams = _extract_results(resp.json())
        for exam in exams:
            if exam.get("security_mode") != "seb":
                self.exam_id = exam.get("id")
                break
        if self.exam_id is None and exams:
            self.exam_id = exams[0].get("id")

    def _ensure_attempt(self) -> None:
        if not self.token or self.exam_id is None or self.attempt_id is not None:
            return

        with self.client.post(
            f"/api/exams/{self.exam_id}/start/",
            json={},
            headers=self.headers,
            name="/api/exams/[id]/start/",
            catch_response=True,
        ) as resp:
            if resp.status_code == 200:
                data = resp.json()
                self.attempt_id = data.get("attempt_id")
                self.session_token = data.get("session_token") or ""
                resp.success()
            elif resp.status_code in (403, 409):
                # 403: max attempts / SEB / window closed; 409: concurrent demo session
                resp.success()
                return
            else:
                resp.failure(f"Exam start failed ({resp.status_code})")
                return

        if self.attempt_id is not None:
            state_headers = dict(self.headers)
            if self.session_token:
                state_headers["X-Exam-Session"] = self.session_token
            state_resp = self.client.get(
                f"/api/exams/attempts/{self.attempt_id}/state/",
                headers=state_headers,
                name="/api/exams/attempts/[id]/state/",
            )
            if state_resp.status_code == 200:
                for q in state_resp.json().get("questions", []):
                    q_detail = q.get("question_detail") or {}
                    q_type = q_detail.get("question_type", "")
                    qid = q.get("question")
                    if q_type.startswith("mcq") and self.mcq_question_id is None:
                        self.mcq_question_id = qid
                    elif q_type == "coding" and self.coding_question_id is None:
                        self.coding_question_id = qid

    @task(4)
    def view_dashboard(self) -> None:
        if not self.token:
            return
        self.client.get(
            "/api/reports/dashboard/student/",
            headers=self.headers,
            name="/api/reports/dashboard/student/",
        )

    @task(2)
    def view_timetable(self) -> None:
        if not self.token:
            return
        self.client.get(
            "/api/timetable/schedule/",
            headers=self.headers,
            name="/api/timetable/schedule/",
        )

    @task(2)
    def view_attendance(self) -> None:
        if not self.token:
            return
        self.client.get(
            "/api/attendance/me/",
            headers=self.headers,
            name="/api/attendance/me/",
        )

    @task(2)
    def start_or_resume_exam(self) -> None:
        if not self.token:
            return
        if self.exam_id is None:
            self._discover_exam()
        self._ensure_attempt()

    @task(4)
    def exam_autosave(self) -> None:
        if not self.token:
            return
        self._ensure_attempt()
        if self.attempt_id is None:
            return

        payload: dict[str, Any]
        if self.mcq_question_id is not None and (
            self.coding_question_id is None or random.random() < 0.6
        ):
            payload = {
                "question_id": self.mcq_question_id,
                "mcq_selected": ["a"],
            }
        elif self.coding_question_id is not None:
            payload = {
                "question_id": self.coding_question_id,
                "language": "python",
                "code_draft": "a, b = map(int, input().split())\nprint(a + b)\n",
            }
        else:
            return

        with self.client.post(
            f"/api/exams/attempts/{self.attempt_id}/autosave/",
            json=payload,
            headers=self.headers,
            name="/api/exams/attempts/[id]/autosave/",
            catch_response=True,
        ) as resp:
            if resp.status_code in (200, 400, 403):
                # 400/403 can occur if attempt finished or deadline elapsed during load test
                resp.success()
            else:
                resp.failure(f"Autosave error {resp.status_code}")

    @task(2)
    def practice_compiler_run(self) -> None:
        if not self.token:
            return
        with self.client.post(
            "/api/judge/practice/run/",
            json={
                "language": "python",
                "source_code": "print(sum(map(int, input().split())))",
                "stdin": "10 20",
            },
            headers=self.headers,
            name="/api/judge/practice/run/",
            catch_response=True,
        ) as resp:
            if resp.status_code in (200, 429):
                # 429 is expected when PracticeJudgeRateThrottle triggers
                resp.success()
            else:
                resp.failure(f"Practice run error {resp.status_code}")


class TeacherUser(AuthenticatedRoleUser):
    """Simulates faculty reviewing dashboards, question bank, and exam analytics."""

    weight = 12

    def on_start(self) -> None:
        self.login_id = next(_teacher_cycle)
        self.exam_ids: list[int] = []
        if self.login_as("TEACHER", self.login_id):
            self._discover_exams()

    def _discover_exams(self) -> None:
        resp = self.client.get(
            "/api/exams/",
            headers=self.headers,
            name="/api/exams/ [TEACHER]",
        )
        if resp.status_code == 200:
            self.exam_ids = [e["id"] for e in _extract_results(resp.json()) if "id" in e]

    @task(3)
    def view_dashboard(self) -> None:
        if not self.token:
            return
        self.client.get(
            "/api/reports/dashboard/teacher/",
            headers=self.headers,
            name="/api/reports/dashboard/teacher/",
        )

    @task(3)
    def browse_questionbank(self) -> None:
        if not self.token:
            return
        self.client.get(
            "/api/questionbank/questions/",
            headers=self.headers,
            name="/api/questionbank/questions/",
        )

    @task(2)
    def view_exam_analytics(self) -> None:
        if not self.token:
            return
        if not self.exam_ids:
            self._discover_exams()
        if not self.exam_ids:
            return
        exam_id = random.choice(self.exam_ids)
        with self.client.get(
            f"/api/reports/exams/{exam_id}/analytics/",
            headers=self.headers,
            name="/api/reports/exams/[id]/analytics/",
            catch_response=True,
        ) as resp:
            if resp.status_code in (200, 403):
                resp.success()
            else:
                resp.failure(f"Exam analytics error {resp.status_code}")


class LeadershipUser(AuthenticatedRoleUser):
    """Simulates Admin, HOD, and Principal users viewing dashboards and reports."""

    weight = 8

    def on_start(self) -> None:
        self.role, self.login_id, self.dashboard_path = next(_leadership_cycle)
        self.exam_ids: list[int] = []
        if self.login_as(self.role, self.login_id):
            self._discover_exams()

    def _discover_exams(self) -> None:
        resp = self.client.get(
            "/api/exams/",
            headers=self.headers,
            name=f"/api/exams/ [{self.role}]",
        )
        if resp.status_code == 200:
            self.exam_ids = [e["id"] for e in _extract_results(resp.json()) if "id" in e]

    @task(4)
    def view_dashboard(self) -> None:
        if not self.token:
            return
        self.client.get(
            self.dashboard_path,
            headers=self.headers,
            name=self.dashboard_path,
        )

    @task(3)
    def view_exam_analytics_report(self) -> None:
        if not self.token:
            return
        if not self.exam_ids:
            self._discover_exams()
        if not self.exam_ids:
            return
        exam_id = random.choice(self.exam_ids)
        with self.client.get(
            f"/api/reports/exams/{exam_id}/analytics/",
            headers=self.headers,
            name=f"/api/reports/exams/[id]/analytics/ [{self.role}]",
            catch_response=True,
        ) as resp:
            if resp.status_code in (200, 403):
                resp.success()
            else:
                resp.failure(f"Leadership analytics error {resp.status_code}")

    @task(1)
    def view_admin_health(self) -> None:
        if not self.token or self.role != "ADMIN":
            return
        self.client.get(
            "/api/institution/health/detailed/",
            headers=self.headers,
            name="/api/institution/health/detailed/",
        )
