from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear, ClassGroup, Semester, StudentProfile, Subject, TeacherProfile
from exams.models import Exam, ExamAttempt, ExamBlueprintSection, ExamQuestion, ExamViolationEvent
from institution.models import Department
from questionbank.models import CodingQuestionDetail, MCQQuestionDetail, Question, TestCase

User = get_user_model()


class ExamEngineTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(code="CSE", name="CSE")
        self.ay = AcademicYear.objects.create(name="2026-27", is_current=True)
        self.sem = Semester.objects.create(academic_year=self.ay, number=1, name="Sem 1")
        self.subject = Subject.objects.create(
            code="CSE-301", name="Algorithms", department=self.dept, semester=self.sem
        )
        self.cg = ClassGroup.objects.create(
            department=self.dept,
            academic_year=self.ay,
            year_of_study=3,
            semester=self.sem,
            section="A",
            name="III CSE A",
        )

        self.teacher = User.objects.create_user(
            login_id="TCH-1", full_name="Teacher One", role=User.Role.TEACHER
        )
        TeacherProfile.objects.create(user=self.teacher, employee_id="TCH-1", department=self.dept)

        self.student1 = User.objects.create_user(
            login_id="STU-1", full_name="Student One", role=User.Role.STUDENT
        )
        StudentProfile.objects.create(
            user=self.student1, reg_no="STU-1", department=self.dept, class_group=self.cg
        )

        self.student2 = User.objects.create_user(
            login_id="STU-2", full_name="Student Two", role=User.Role.STUDENT
        )
        StudentProfile.objects.create(
            user=self.student2, reg_no="STU-2", department=self.dept, class_group=self.cg
        )

        # 1 MCQ question
        self.mcq = Question.objects.create(
            title="MCQ 1",
            question_type=Question.QuestionType.MCQ_SINGLE,
            subject=self.subject,
            marks=4,
            negative_marks=1,
            status=Question.Status.PUBLISHED,
            created_by=self.teacher,
        )
        MCQQuestionDetail.objects.create(
            question=self.mcq,
            statement="2 + 2 = ?",
            options=[{"id": "a", "text": "3"}, {"id": "b", "text": "4"}],
            correct_answers=["b"],
        )

        # 1 Coding question with public & hidden test cases
        self.coding = Question.objects.create(
            title="Add Two",
            question_type=Question.QuestionType.CODING,
            subject=self.subject,
            marks=10,
            status=Question.Status.PUBLISHED,
            created_by=self.teacher,
        )
        CodingQuestionDetail.objects.create(
            question=self.coding,
            statement="Print sum of two ints.",
            allowed_languages=["python", "c"],
        )
        self.pub_tc = TestCase.objects.create(
            question=self.coding,
            input_data="1 2",
            expected_output="3",
            is_hidden=False,
            weight=1,
            order=0,
        )
        self.hid_tc = TestCase.objects.create(
            question=self.coding,
            input_data="10 20",
            expected_output="30",
            is_hidden=True,
            weight=1,
            order=1,
        )

        now = timezone.now()
        self.exam = Exam.objects.create(
            title="Combined Mid-Term",
            exam_type=Exam.ExamType.COMBINED,
            subject=self.subject,
            department=self.dept,
            year_of_study=3,
            semester=self.sem,
            section="A",
            start_at=now - timedelta(minutes=10),
            end_at=now + timedelta(hours=2),
            duration_minutes=60,
            total_marks=14,
            negative_marking=True,
            allowed_languages=["python", "c"],
            max_attempts=1,
            status=Exam.Status.PUBLISHED,
            created_by=self.teacher,
        )
        sec_a = ExamBlueprintSection.objects.create(
            exam=self.exam, name="Section A: MCQ", section_type="mcq", order=0
        )
        sec_b = ExamBlueprintSection.objects.create(
            exam=self.exam, name="Section B: Coding", section_type="coding", order=1
        )
        ExamQuestion.objects.create(exam=self.exam, section=sec_a, question=self.mcq, order=0)
        ExamQuestion.objects.create(exam=self.exam, section=sec_b, question=self.coding, order=1)

    def _mock_judge_execute(self, language, source_code, stdin="", **kwargs):
        if stdin.strip() == "1 2":
            return {
                "status": "accepted",
                "stdout": "3\n",
                "stderr": "",
                "compile_output": "",
                "execution_time_ms": 12,
                "memory_kb": 1024,
                "token": "mock-pub",
            }
        return {
            "status": "accepted",
            "stdout": "30\n",
            "stderr": "",
            "compile_output": "",
            "execution_time_ms": 15,
            "memory_kb": 1024,
            "token": "mock-hid",
        }

    def test_e2e_combined_exam_and_hidden_test_isolation(self):
        self.client.force_authenticate(user=self.student1)

        # Start exam
        start_resp = self.client.post(f"/api/exams/{self.exam.id}/start/")
        self.assertEqual(start_resp.status_code, status.HTTP_201_CREATED)
        attempt_id = start_resp.data["attempt_id"]

        # State never leaks hidden test cases or MCQ correct_answers
        state_resp = self.client.get(f"/api/exams/attempts/{attempt_id}/state/")
        self.assertEqual(state_resp.status_code, status.HTTP_200_OK)
        questions = state_resp.data["questions"]
        self.assertEqual(len(questions), 2)
        mcq_q = next(q for q in questions if q["question_detail"]["question_type"] == "mcq_single")
        coding_q = next(q for q in questions if q["question_detail"]["question_type"] == "coding")
        self.assertNotIn("correct_answers", mcq_q["question_detail"]["mcq_detail"])
        self.assertEqual(len(coding_q["question_detail"]["public_test_cases"]), 1)
        self.assertEqual(coding_q["question_detail"]["public_test_cases"][0]["input_data"], "1 2")

        # Autosave MCQ answer (correct)
        auto_resp = self.client.post(
            f"/api/exams/attempts/{attempt_id}/autosave/",
            {"question_id": self.mcq.id, "mcq_selected": ["b"], "is_marked_for_review": False},
            format="json",
        )
        self.assertEqual(auto_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(auto_resp.data["answer"]["is_saved"])

        # Run code (public tests only)
        with patch("judge.services.Judge0Client.execute", side_effect=self._mock_judge_execute):
            run_resp = self.client.post(
                f"/api/exams/attempts/{attempt_id}/run-code/",
                {"question_id": self.coding.id, "language": "python", "source_code": "print(3)"},
                format="json",
            )
            self.assertEqual(run_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(run_resp.data["total_tests"], 1)
            self.assertEqual(run_resp.data["passed_tests"], 1)

            # Submit code (all tests, hidden output masked)
            sub_code_resp = self.client.post(
                f"/api/exams/attempts/{attempt_id}/submit-code/",
                {"question_id": self.coding.id, "language": "python", "source_code": "a,b=map(int,input().split());print(a+b)"},
                format="json",
            )
            self.assertEqual(sub_code_resp.status_code, status.HTTP_200_OK)
            self.assertEqual(sub_code_resp.data["total_tests"], 2)
            self.assertEqual(sub_code_resp.data["passed_tests"], 2)
            self.assertEqual(sub_code_resp.data["score"], 10.0)
            hidden_res = next(r for r in sub_code_resp.data["test_results"] if r["is_hidden"])
            self.assertEqual(hidden_res["stdout"], "")

        # Submit exam
        submit_resp = self.client.post(f"/api/exams/attempts/{attempt_id}/submit/")
        self.assertEqual(submit_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(submit_resp.data["status"], ExamAttempt.Status.SUBMITTED)

        # Teacher views report
        self.client.force_authenticate(user=self.teacher)
        rep_resp = self.client.get(f"/api/exams/{self.exam.id}/report/")
        self.assertEqual(rep_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(rep_resp.data["events_label"], "Detected Browser Events")
        self.assertEqual(rep_resp.data["total_attempts"], 1)
        self.assertEqual(rep_resp.data["attempts"][0]["total_score"], 14.0)
        self.assertEqual(rep_resp.data["attempts"][0]["mcq_score"], 4.0)
        self.assertEqual(rep_resp.data["attempts"][0]["coding_score"], 10.0)

    def test_three_strike_fullscreen_exit_auto_submits(self):
        self.client.force_authenticate(user=self.student1)
        start_resp = self.client.post(f"/api/exams/{self.exam.id}/start/")
        attempt_id = start_resp.data["attempt_id"]

        v1 = self.client.post(
            f"/api/exams/attempts/{attempt_id}/violation/",
            {"event_type": "fullscreen_exit"},
            format="json",
        )
        self.assertEqual(v1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(v1.data["strike_count"], 1)
        self.assertEqual(v1.data["action"], "warning")

        v2 = self.client.post(
            f"/api/exams/attempts/{attempt_id}/violation/",
            {"event_type": "fullscreen_exit"},
            format="json",
        )
        self.assertEqual(v2.data["strike_count"], 2)
        self.assertEqual(v2.data["action"], "final_warning")

        v3 = self.client.post(
            f"/api/exams/attempts/{attempt_id}/violation/",
            {"event_type": "fullscreen_exit"},
            format="json",
        )
        self.assertEqual(v3.data["strike_count"], 3)
        self.assertEqual(v3.data["action"], "auto_submitted")
        self.assertEqual(v3.data["attempt_status"], ExamAttempt.Status.AUTO_SUBMITTED)

        attempt = ExamAttempt.objects.get(pk=attempt_id)
        self.assertTrue(attempt.is_flagged)
        self.assertEqual(attempt.submit_reason, "fullscreen_3_strikes")

    def test_timer_expiry_rejects_autosave_and_auto_submits(self):
        self.client.force_authenticate(user=self.student1)
        start_resp = self.client.post(f"/api/exams/{self.exam.id}/start/")
        attempt_id = start_resp.data["attempt_id"]

        # Simulate server deadline expired
        ExamAttempt.objects.filter(pk=attempt_id).update(
            server_deadline=timezone.now() - timedelta(seconds=5)
        )

        auto_resp = self.client.post(
            f"/api/exams/attempts/{attempt_id}/autosave/",
            {"question_id": self.mcq.id, "mcq_selected": ["b"]},
            format="json",
        )
        self.assertEqual(auto_resp.status_code, status.HTTP_403_FORBIDDEN)
        attempt = ExamAttempt.objects.get(pk=attempt_id)
        self.assertEqual(attempt.status, ExamAttempt.Status.AUTO_SUBMITTED)
        self.assertTrue(attempt.is_flagged)
        self.assertEqual(attempt.submit_reason, "late_disconnect")

    def test_negative_marking_on_wrong_mcq(self):
        self.client.force_authenticate(user=self.student1)
        start_resp = self.client.post(f"/api/exams/{self.exam.id}/start/")
        attempt_id = start_resp.data["attempt_id"]

        # Wrong option "a" -> -1.00
        self.client.post(
            f"/api/exams/attempts/{attempt_id}/autosave/",
            {"question_id": self.mcq.id, "mcq_selected": ["a"]},
            format="json",
        )
        self.client.post(f"/api/exams/attempts/{attempt_id}/submit/")

        attempt = ExamAttempt.objects.get(pk=attempt_id)
        self.assertEqual(float(attempt.mcq_score), -1.0)
        self.assertEqual(float(attempt.total_score), -1.0)

    def test_desktop_check_and_duplicate_session_block(self):
        self.client.force_authenticate(user=self.student1)
        mobile_resp = self.client.post(
            f"/api/exams/{self.exam.id}/start/",
            HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)",
        )
        self.assertEqual(mobile_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Valid desktop start
        ok_resp = self.client.post(f"/api/exams/{self.exam.id}/start/")
        self.assertEqual(ok_resp.status_code, status.HTTP_201_CREATED)

        # Mismatched session token triggers duplicate_session 409
        dup_resp = self.client.post(
            f"/api/exams/{self.exam.id}/start/",
            HTTP_X_EXAM_SESSION="wrong-token-123",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(
            ExamViolationEvent.objects.filter(
                attempt_id=ok_resp.data["attempt_id"],
                event_type=ExamViolationEvent.EventType.DUPLICATE_SESSION,
            ).exists()
        )

    def test_leaderboard_tie_break_and_visibility(self):
        now = timezone.now()
        # Student 1: total 10 (coding 10, mcq 0), submitted later
        ExamAttempt.objects.create(
            exam=self.exam,
            student=self.student1,
            server_deadline=now + timedelta(minutes=30),
            submitted_at=now - timedelta(minutes=5),
            status=ExamAttempt.Status.SUBMITTED,
            total_score=10,
            coding_score=10,
            mcq_score=0,
        )
        # Student 2: total 10 (coding 6, mcq 4), submitted earlier -> Student 1 wins on higher coding_score!
        ExamAttempt.objects.create(
            exam=self.exam,
            student=self.student2,
            server_deadline=now + timedelta(minutes=30),
            submitted_at=now - timedelta(minutes=10),
            status=ExamAttempt.Status.SUBMITTED,
            total_score=10,
            coding_score=6,
            mcq_score=4,
        )

        # Hidden for student while exam is still active
        self.client.force_authenticate(user=self.student1)
        hidden_lb = self.client.get(f"/api/exams/{self.exam.id}/leaderboard/")
        self.assertEqual(hidden_lb.status_code, status.HTTP_403_FORBIDDEN)

        # Close exam -> visible to student
        self.client.force_authenticate(user=self.teacher)
        self.client.post(f"/api/exams/{self.exam.id}/close/")

        self.client.force_authenticate(user=self.student1)
        lb_resp = self.client.get(f"/api/exams/{self.exam.id}/leaderboard/")
        self.assertEqual(lb_resp.status_code, status.HTTP_200_OK)
        entries = lb_resp.data["entries"]
        self.assertEqual(len(entries), 2)
        self.assertEqual(entries[0]["student_id"], self.student1.id)
        self.assertEqual(entries[1]["student_id"], self.student2.id)

    def test_lab_marks_update_by_teacher(self):
        now = timezone.now()
        att = ExamAttempt.objects.create(
            exam=self.exam,
            student=self.student1,
            server_deadline=now + timedelta(minutes=30),
            status=ExamAttempt.Status.SUBMITTED,
            coding_score=5,
        )
        self.client.force_authenticate(user=self.teacher)
        resp = self.client.patch(
            f"/api/exams/attempts/{att.id}/lab-marks/",
            {"lab_manual_marks": "10.00", "viva_marks": "5.00", "practical_marks": "10.00"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(float(resp.data["total_score"]), 30.0)

    def test_seb_config_and_header_enforcement(self):
        # Standard exam rejects seb-config
        self.client.force_authenticate(user=self.student1)
        std_resp = self.client.get(f"/api/exams/{self.exam.id}/seb-config/")
        self.assertEqual(std_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Switch exam to SEB mode
        self.exam.security_mode = Exam.SecurityMode.SEB
        self.exam.save(update_fields=["security_mode"])

        # Downloadable .seb XML plist configuration
        seb_resp = self.client.get(f"/api/exams/{self.exam.id}/seb-config/")
        self.assertEqual(seb_resp.status_code, status.HTTP_200_OK)
        self.assertIn("attachment; filename=", seb_resp["Content-Disposition"])
        body = seb_resp.content.decode("utf-8")
        self.assertIn("<plist version=\"1.0\">", body)
        self.assertIn(f"/exams/{self.exam.id}</string>", body)

        # Start without SEB header/User-Agent -> 403 with download instruction
        blocked_resp = self.client.post(f"/api/exams/{self.exam.id}/start/")
        self.assertEqual(blocked_resp.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(blocked_resp.data["seb_required"])
        self.assertIn(".seb", blocked_resp.data["detail"])
        self.assertIn("seb-config", blocked_resp.data["seb_config_url"])

        # Start with X-SafeExamBrowser-RequestHash -> allowed
        ok_hash_resp = self.client.post(
            f"/api/exams/{self.exam.id}/start/",
            HTTP_X_SAFEEXAMBROWSER_REQUESTHASH="abc123hash",
        )
        self.assertEqual(ok_hash_resp.status_code, status.HTTP_201_CREATED)

        # Student2 with SafeExamBrowser User-Agent -> allowed
        self.client.force_authenticate(user=self.student2)
        ok_ua_resp = self.client.post(
            f"/api/exams/{self.exam.id}/start/",
            HTTP_USER_AGENT="Mozilla/5.0 SafeExamBrowser/3.7.0",
        )
        self.assertEqual(ok_ua_resp.status_code, status.HTTP_201_CREATED)
