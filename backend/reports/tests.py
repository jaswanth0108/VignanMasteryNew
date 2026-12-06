from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import (
    AcademicYear,
    ClassGroup,
    Semester,
    StudentProfile,
    Subject,
    TeacherProfile,
    TeacherSubjectAssignment,
)
from exams.models import (
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamQuestion,
    ExamViolationEvent,
)
from institution.models import Department
from judge.models import CodeSubmission
from questionbank.models import CodingQuestionDetail, MCQQuestionDetail, Question
from reports.models import ReportJob

User = get_user_model()


class ReportsAndDashboardsTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        now = timezone.now()

        self.cse = Department.objects.create(code="CSE", name="Computer Science")
        self.ece = Department.objects.create(code="ECE", name="Electronics")

        self.ay = AcademicYear.objects.create(name="2026-27", is_current=True)
        self.sem = Semester.objects.create(academic_year=self.ay, number=1, name="Sem 1")

        self.cse_cg_a = ClassGroup.objects.create(
            department=self.cse,
            academic_year=self.ay,
            year_of_study=3,
            semester=self.sem,
            section="A",
            name="III CSE A",
        )
        self.ece_cg_a = ClassGroup.objects.create(
            department=self.ece,
            academic_year=self.ay,
            year_of_study=3,
            semester=self.sem,
            section="A",
            name="III ECE A",
        )

        self.cse_sub = Subject.objects.create(
            code="CSE-301", name="Algorithms", department=self.cse, semester=self.sem
        )
        self.ece_sub = Subject.objects.create(
            code="ECE-301", name="Signals", department=self.ece, semester=self.sem
        )

        # Users
        self.admin = User.objects.create_user("ADMIN1", "Pass@123", full_name="Admin", role=User.Role.ADMIN)
        self.principal = User.objects.create_user("PRIN1", "Pass@123", full_name="Principal", role=User.Role.PRINCIPAL)

        self.hod_cse = User.objects.create_user("HOD_CSE", "Pass@123", full_name="HOD CSE", role=User.Role.HOD)
        self.cse.hod = self.hod_cse
        self.cse.save()

        self.hod_ece = User.objects.create_user("HOD_ECE", "Pass@123", full_name="HOD ECE", role=User.Role.HOD)
        self.ece.hod = self.hod_ece
        self.ece.save()

        self.teacher_cse = User.objects.create_user("TCH_CSE", "Pass@123", full_name="Teacher CSE", role=User.Role.TEACHER)
        self.teacher_cse_prof = TeacherProfile.objects.create(
            user=self.teacher_cse, employee_id="T001", department=self.cse
        )
        TeacherSubjectAssignment.objects.create(
            teacher=self.teacher_cse_prof, subject=self.cse_sub, class_group=self.cse_cg_a
        )

        self.teacher_ece = User.objects.create_user("TCH_ECE", "Pass@123", full_name="Teacher ECE", role=User.Role.TEACHER)
        self.teacher_ece_prof = TeacherProfile.objects.create(
            user=self.teacher_ece, employee_id="T002", department=self.ece
        )

        self.stu_cse = User.objects.create_user("23CSE01", "Pass@123", full_name="Student CSE 1", role=User.Role.STUDENT)
        StudentProfile.objects.create(
            user=self.stu_cse, reg_no="23CSE01", department=self.cse, class_group=self.cse_cg_a
        )

        self.stu_ece = User.objects.create_user("23ECE01", "Pass@123", full_name="Student ECE 1", role=User.Role.STUDENT)
        StudentProfile.objects.create(
            user=self.stu_ece, reg_no="23ECE01", department=self.ece, class_group=self.ece_cg_a
        )

        # Questions
        self.q_mcq = Question.objects.create(
            title="MCQ 1",
            question_type=Question.QuestionType.MCQ_SINGLE,
            subject=self.cse_sub,
            marks=5,
            status=Question.Status.PUBLISHED,
            created_by=self.teacher_cse,
        )
        MCQQuestionDetail.objects.create(
            question=self.q_mcq,
            statement="1+1?",
            options=[{"id": "a", "text": "2"}, {"id": "b", "text": "3"}],
            correct_answers=["a"],
        )
        self.q_code = Question.objects.create(
            title="Code 1",
            question_type=Question.QuestionType.CODING,
            subject=self.cse_sub,
            marks=10,
            status=Question.Status.PUBLISHED,
            created_by=self.teacher_cse,
        )
        CodingQuestionDetail.objects.create(question=self.q_code, statement="Print sum")

        # Released CSE Exam
        self.released_exam = Exam.objects.create(
            title="CSE Released Exam",
            exam_type=Exam.ExamType.COMBINED,
            subject=self.cse_sub,
            department=self.cse,
            start_at=now - timedelta(days=2),
            end_at=now - timedelta(days=1),
            duration_minutes=60,
            total_marks=15,
            result_published=True,
            status=Exam.Status.RELEASED,
            created_by=self.teacher_cse,
        )
        ExamQuestion.objects.create(exam=self.released_exam, question=self.q_mcq, order=0)
        ExamQuestion.objects.create(exam=self.released_exam, question=self.q_code, order=1)

        # Unreleased CSE Exam (must NOT show up in student summary/report card)
        self.unreleased_exam = Exam.objects.create(
            title="CSE Secret Unreleased Exam",
            exam_type=Exam.ExamType.MCQ,
            subject=self.cse_sub,
            department=self.cse,
            start_at=now - timedelta(days=1),
            end_at=now + timedelta(days=1),
            duration_minutes=30,
            total_marks=10,
            result_published=False,
            status=Exam.Status.EVALUATED,
            created_by=self.teacher_cse,
        )

        # ECE Exam (for cross-dept RBAC checks)
        self.ece_exam = Exam.objects.create(
            title="ECE Exam",
            exam_type=Exam.ExamType.MCQ,
            subject=self.ece_sub,
            department=self.ece,
            start_at=now - timedelta(days=2),
            end_at=now - timedelta(days=1),
            duration_minutes=30,
            total_marks=10,
            result_published=True,
            status=Exam.Status.RELEASED,
            created_by=self.teacher_ece,
        )

        # Attempts for stu_cse
        self.att_released = ExamAttempt.objects.create(
            exam=self.released_exam,
            student=self.stu_cse,
            server_deadline=now - timedelta(days=1, hours=23),
            submitted_at=now - timedelta(days=1, hours=23, minutes=30),
            status=ExamAttempt.Status.EVALUATED,
            total_score=13,
            coding_score=8,
            mcq_score=5,
        )
        ExamAnswer.objects.create(
            attempt=self.att_released, question=self.q_mcq, mcq_selected=["a"], is_saved=True, score=5
        )
        ExamAnswer.objects.create(
            attempt=self.att_released, question=self.q_code, code_draft="print(2)", is_saved=True, score=8
        )
        CodeSubmission.objects.create(
            student=self.stu_cse,
            question_id=self.q_code.id,
            attempt_id=self.att_released.id,
            language=CodeSubmission.Language.PYTHON,
            source_code="print(2)",
            status=CodeSubmission.Status.ACCEPTED,
            passed_tests=2,
            total_tests=2,
            score=8.0,
            is_practice=False,
        )
        ExamViolationEvent.objects.create(
            attempt=self.att_released,
            event_type=ExamViolationEvent.EventType.TAB_SWITCH,
            strike_number=1,
        )

        ExamAttempt.objects.create(
            exam=self.unreleased_exam,
            student=self.stu_cse,
            server_deadline=now + timedelta(hours=1),
            submitted_at=now,
            status=ExamAttempt.Status.EVALUATED,
            total_score=10,
            mcq_score=10,
        )

    def test_student_summary_returns_only_released_results(self):
        self.client.force_authenticate(user=self.stu_cse)
        resp = self.client.get("/api/reports/student/summary/")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(len(data["results"]), 1)
        self.assertEqual(data["results"][0]["exam_title"], "CSE Released Exam")
        self.assertEqual(data["results"][0]["total_score"], 13.0)
        self.assertTrue(data["attendance"]["is_demo"])
        self.assertIn("DEMO DATA", data["attendance"]["label"])

    def test_student_report_card_pdf_binary(self):
        self.client.force_authenticate(user=self.stu_cse)
        resp = self.client.get("/api/reports/student/report-card.pdf")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp["Content-Type"], "application/pdf")
        self.assertTrue(resp.content.startswith(b"%PDF-"))
        self.assertTrue(
            ReportJob.objects.filter(
                requested_by=self.stu_cse,
                report_type=ReportJob.ReportType.STUDENT_REPORT_CARD,
                format=ReportJob.Format.PDF,
                status=ReportJob.Status.COMPLETED,
            ).exists()
        )

    def test_exam_analytics_and_exports_pdf_xlsx(self):
        self.client.force_authenticate(user=self.teacher_cse)

        resp = self.client.get(f"/api/reports/exams/{self.released_exam.id}/analytics/")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual(data["participation"]["completed_attempts"], 1)
        self.assertEqual(data["score_summary"]["avg_score"], 13.0)
        self.assertEqual(data["mcq_accuracy"]["accuracy_percentage"], 100.0)
        self.assertEqual(data["test_cases_summary"]["passed_test_cases"], 2)
        self.assertEqual(data["violations"]["total_violations"], 1)
        self.assertEqual(len(data["per_question"]), 2)
        self.assertEqual(len(data["rankings"]), 1)
        self.assertEqual(len(data["class_comparison"]), 1)

        # Filter out by min_score=14
        resp_filtered = self.client.get(
            f"/api/reports/exams/{self.released_exam.id}/analytics/?min_score=14"
        )
        self.assertEqual(resp_filtered.status_code, 200)
        self.assertEqual(resp_filtered.json()["participation"]["completed_attempts"], 0)

        # PDF export
        pdf_resp = self.client.get(f"/api/reports/exams/{self.released_exam.id}/export/?format=pdf")
        self.assertEqual(pdf_resp.status_code, 200)
        self.assertEqual(pdf_resp["Content-Type"], "application/pdf")
        self.assertTrue(pdf_resp.content.startswith(b"%PDF-"))

        # XLSX export
        xlsx_resp = self.client.get(f"/api/reports/exams/{self.released_exam.id}/export/?format=xlsx")
        self.assertEqual(xlsx_resp.status_code, 200)
        self.assertEqual(
            xlsx_resp["Content-Type"],
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        self.assertTrue(xlsx_resp.content.startswith(b"PK"))

    def test_rbac_scoping(self):
        # Student 403 on other student & exam analytics/export
        self.client.force_authenticate(user=self.stu_cse)
        self.assertEqual(
            self.client.get(f"/api/reports/student/summary/?student_id={self.stu_ece.id}").status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/reports/student/report-card.pdf?student_id={self.stu_ece.id}").status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/reports/exams/{self.released_exam.id}/analytics/").status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/reports/exams/{self.released_exam.id}/export/?format=pdf").status_code,
            403,
        )

        # HOD 403 on other department's exam & student; 200 on own department
        self.client.force_authenticate(user=self.hod_cse)
        self.assertEqual(
            self.client.get(f"/api/reports/exams/{self.ece_exam.id}/analytics/").status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/reports/student/summary/?student_id={self.stu_ece.id}").status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/reports/exams/{self.released_exam.id}/analytics/").status_code,
            200,
        )
        self.assertEqual(
            self.client.get(f"/api/reports/student/summary/?student_id={self.stu_cse.id}").status_code,
            200,
        )

        # Teacher 403 on unassigned exam & student; 200 on assigned
        self.client.force_authenticate(user=self.teacher_cse)
        self.assertEqual(
            self.client.get(f"/api/reports/exams/{self.ece_exam.id}/analytics/").status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/reports/student/summary/?student_id={self.stu_ece.id}").status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/reports/student/summary/?student_id={self.stu_cse.id}").status_code,
            200,
        )

        # Principal & Admin 200 on any exam
        for user in (self.principal, self.admin):
            self.client.force_authenticate(user=user)
            self.assertEqual(
                self.client.get(f"/api/reports/exams/{self.ece_exam.id}/analytics/").status_code,
                200,
            )

    def test_all_five_dashboards_strict_role_check(self):
        role_endpoints = [
            (self.stu_cse, "/api/reports/dashboard/student/"),
            (self.teacher_cse, "/api/reports/dashboard/teacher/"),
            (self.hod_cse, "/api/reports/dashboard/hod/"),
            (self.principal, "/api/reports/dashboard/principal/"),
            (self.admin, "/api/reports/dashboard/admin/"),
        ]
        for allowed_user, url in role_endpoints:
            self.client.force_authenticate(user=allowed_user)
            resp = self.client.get(url)
            self.assertEqual(resp.status_code, 200, f"Expected 200 for {allowed_user.role} on {url}")
            self.assertEqual(resp.json()["role"], allowed_user.role)

            for other_user, _ in role_endpoints:
                if other_user != allowed_user:
                    self.client.force_authenticate(user=other_user)
                    denied = self.client.get(url)
                    self.assertEqual(
                        denied.status_code,
                        403,
                        f"Expected 403 for {other_user.role} on {url}",
                    )
