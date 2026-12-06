from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear, ClassGroup, Semester, StudentProfile, Subject, TeacherProfile
from institution.models import Department
from questionbank.models import CodingQuestionDetail, MCQQuestionDetail, Question, QuestionImportBatch, TestCase
from questionbank.serializers import StudentQuestionSerializer

User = get_user_model()


class QuestionBankTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(code="CSE", name="CSE")
        self.ay = AcademicYear.objects.create(name="2026-27", is_current=True)
        self.sem = Semester.objects.create(academic_year=self.ay, number=1, name="Sem 1")
        self.subject = Subject.objects.create(
            code="CSE-301",
            name="Algorithms",
            department=self.dept,
            semester=self.sem,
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

        self.student = User.objects.create_user(
            login_id="STU-1", full_name="Student One", role=User.Role.STUDENT
        )
        StudentProfile.objects.create(
            user=self.student, reg_no="STU-1", department=self.dept, class_group=self.cg
        )

    def test_teacher_can_crud_search_filter_and_archive_questions(self):
        self.client.force_authenticate(user=self.teacher)
        # Create coding question with public & hidden test cases
        resp = self.client.post(
            "/api/questionbank/questions/",
            {
                "title": "Two Sum",
                "question_type": "coding",
                "subject": self.subject.id,
                "topic": "Arrays",
                "difficulty": "easy",
                "marks": "10.00",
                "status": "published",
                "coding_detail": {
                    "statement": "Find two numbers adding to target.",
                    "allowed_languages": ["python", "cpp"],
                    "time_limit_ms": 2000,
                    "memory_limit_kb": 262144,
                },
                "test_cases": [
                    {"input_data": "1 2", "expected_output": "3", "is_hidden": False, "weight": "1.00"},
                    {"input_data": "10 20", "expected_output": "30", "is_hidden": True, "weight": "2.00"},
                ],
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        q_id = resp.data["id"]
        self.assertEqual(len(resp.data["test_cases"]), 2)

        # Create MCQ question
        mcq_resp = self.client.post(
            "/api/questionbank/questions/",
            {
                "title": "Binary Search Complexity",
                "question_type": "mcq_single",
                "subject": self.subject.id,
                "topic": "Searching",
                "difficulty": "easy",
                "marks": "2.00",
                "negative_marks": "0.50",
                "status": "published",
                "mcq_detail": {
                    "statement": "Worst-case complexity?",
                    "options": [{"id": "a", "text": "O(1)"}, {"id": "b", "text": "O(log n)"}],
                    "correct_answers": ["b"],
                    "explanation": "Halves every step.",
                },
            },
            format="json",
        )
        self.assertEqual(mcq_resp.status_code, status.HTTP_201_CREATED)

        # Search & filter
        search_resp = self.client.get("/api/questionbank/questions/?question_type=coding&search=Two")
        self.assertEqual(search_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(search_resp.data["count"], 1)

        # Archive
        arch_resp = self.client.post(f"/api/questionbank/questions/{q_id}/archive/")
        self.assertEqual(arch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(arch_resp.data["status"], Question.Status.ARCHIVED)

    def test_student_forbidden_from_questionbank_and_hidden_fields_stripped(self):
        q = Question.objects.create(
            title="Secret Coding",
            question_type=Question.QuestionType.CODING,
            subject=self.subject,
            status=Question.Status.PUBLISHED,
            marks=10,
        )
        CodingQuestionDetail.objects.create(question=q, statement="Solve it.")
        TestCase.objects.create(question=q, input_data="pub", expected_output="pub_out", is_hidden=False)
        TestCase.objects.create(question=q, input_data="secret_in", expected_output="secret_out", is_hidden=True)

        mcq = Question.objects.create(
            title="Secret MCQ",
            question_type=Question.QuestionType.MCQ_SINGLE,
            subject=self.subject,
            status=Question.Status.PUBLISHED,
            marks=2,
        )
        MCQQuestionDetail.objects.create(
            question=mcq,
            statement="Pick one",
            options=[{"id": "a", "text": "A"}, {"id": "b", "text": "B"}],
            correct_answers=["a"],
            explanation="Secret explanation",
        )

        # Student blocked from direct questionbank endpoints
        self.client.force_authenticate(user=self.student)
        self.assertEqual(self.client.get("/api/questionbank/questions/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(f"/api/questionbank/questions/{q.id}/").status_code, status.HTTP_403_FORBIDDEN)

        # Student serializer never leaks hidden test cases or correct_answers
        serialized_coding = StudentQuestionSerializer(q).data
        self.assertEqual(len(serialized_coding["public_test_cases"]), 1)
        self.assertEqual(serialized_coding["public_test_cases"][0]["input_data"], "pub")

        serialized_mcq = StudentQuestionSerializer(mcq).data
        self.assertNotIn("correct_answers", serialized_mcq["mcq_detail"])
        self.assertNotIn("explanation", serialized_mcq["mcq_detail"])

    def test_docx_import_stages_pending_review_without_auto_publishing(self):
        self.client.force_authenticate(user=self.teacher)
        sample_text = (
            "1. What is the time complexity of binary search?\n"
            "a) O(n)\n"
            "b) O(log n)\n"
            "2. Write a function to reverse a string.\n"
            "```python\n"
            "def rev(s): return s[::-1]\n"
            "```\n"
        )
        fake_docx = SimpleUploadedFile(
            "questions.docx",
            b"PK\x03\x04dummy-docx-bytes",
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        with patch("questionbank.views.extract_text_from_docx", return_value=sample_text):
            resp = self.client.post(
                "/api/questionbank/import/upload/",
                {"file": fake_docx, "subject": self.subject.id},
                format="multipart",
            )

        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data["status"], QuestionImportBatch.Status.PENDING_REVIEW)
        self.assertEqual(resp.data["file_type"], "docx")
        self.assertFalse(resp.data["ocr_used"])
        self.assertEqual(len(resp.data["extracted_items"]), 2)
        self.assertEqual(resp.data["extracted_items"][0]["question_type"], "mcq_single")
        self.assertEqual(resp.data["extracted_items"][1]["question_type"], "coding")
        # Never auto-publishes or auto-creates Question rows on upload
        self.assertEqual(Question.objects.count(), 0)

        batch_id = resp.data["id"]
        detail_resp = self.client.get(f"/api/questionbank/import/{batch_id}/")
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_resp.data["id"], batch_id)

        approve_resp = self.client.post(
            f"/api/questionbank/import/{batch_id}/approve/",
            {
                "items": [
                    {
                        "title": "Binary Search Time Complexity",
                        "question_type": "mcq_single",
                        "statement": "What is the time complexity of binary search?",
                        "marks": "2.00",
                        "status": "published",
                        "options": [{"id": "a", "text": "O(n)"}, {"id": "b", "text": "O(log n)"}],
                        "correct_answers": ["b"],
                    },
                    {
                        "title": "Reverse String",
                        "question_type": "coding",
                        "statement": "Write a function to reverse a string.",
                        "marks": "10.00",
                        "status": "draft",
                        "allowed_languages": ["python"],
                    },
                ]
            },
            format="json",
        )
        self.assertEqual(approve_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(approve_resp.data["status"], QuestionImportBatch.Status.COMPLETED)
        self.assertEqual(approve_resp.data["created_count"], 2)
        self.assertEqual(Question.objects.count(), 2)
        self.assertEqual(Question.objects.filter(status=Question.Status.PUBLISHED).count(), 1)
        self.assertEqual(Question.objects.filter(status=Question.Status.DRAFT).count(), 1)

    def test_pdf_import_and_scanned_pdf_ocr_flag_check(self):
        self.client.force_authenticate(user=self.teacher)
        fake_pdf = SimpleUploadedFile(
            "exam.pdf",
            b"%PDF-1.4 dummy",
            content_type="application/pdf",
        )
        with patch("questionbank.views.extract_text_from_pdf", return_value=("1. Capital of India?\na) Delhi\nb) Mumbai", False)):
            resp = self.client.post(
                "/api/questionbank/import/upload/",
                {"file": fake_pdf},
                format="multipart",
            )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data["file_type"], "pdf")
        self.assertEqual(len(resp.data["extracted_items"]), 1)
        self.assertEqual(Question.objects.count(), 0)

        # Scanned PDF when ENABLE_OCR=False returns clear note
        from questionbank.services import OCRDisabledError

        scanned_pdf = SimpleUploadedFile("scanned.pdf", b"%PDF-1.4 scanned", content_type="application/pdf")
        with override_settings(ENABLE_OCR=False):
            with patch(
                "questionbank.views.extract_text_from_pdf",
                side_effect=OCRDisabledError("Scanned PDF detected, but OCR is disabled behind feature flag ENABLE_OCR."),
            ):
                ocr_resp = self.client.post(
                    "/api/questionbank/import/upload/",
                    {"file": scanned_pdf},
                    format="multipart",
                )
        self.assertEqual(ocr_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("ENABLE_OCR", ocr_resp.data["detail"])

        # Student forbidden
        self.client.force_authenticate(user=self.student)
        self.assertEqual(
            self.client.post("/api/questionbank/import/upload/", {}, format="multipart").status_code,
            status.HTTP_403_FORBIDDEN,
        )
