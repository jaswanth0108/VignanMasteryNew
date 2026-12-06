import tempfile

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from academics.models import AcademicYear, ClassGroup, Semester, StudentProfile, Subject, TeacherProfile
from institution.models import Department
from materials.serializers import MAX_MATERIAL_FILE_SIZE

User = get_user_model()


class MaterialsAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            login_id="MAT-ADMIN", password="pw", full_name="Admin", role=User.Role.ADMIN
        )
        cls.hod_cse = User.objects.create_user(
            login_id="MAT-HOD-CSE", password="pw", full_name="HOD CSE", role=User.Role.HOD
        )
        cls.hod_ece = User.objects.create_user(
            login_id="MAT-HOD-ECE", password="pw", full_name="HOD ECE", role=User.Role.HOD
        )
        cls.teacher_cse = User.objects.create_user(
            login_id="MAT-TCH-CSE", password="pw", full_name="Teacher CSE", role=User.Role.TEACHER
        )
        cls.student_cse = User.objects.create_user(
            login_id="MAT-STU-CSE", password="pw", full_name="Student CSE", role=User.Role.STUDENT
        )

        cls.cse = Department.objects.create(code="CSE", name="Computer Science", hod=cls.hod_cse)
        cls.ece = Department.objects.create(code="ECE", name="Electronics", hod=cls.hod_ece)

        ay = AcademicYear.objects.create(name="2026-27", is_current=True)
        sem = Semester.objects.create(academic_year=ay, number=1, name="Sem 1")
        cls.cse_class = ClassGroup.objects.create(
            department=cls.cse, academic_year=ay, year_of_study=3, semester=sem, section="A", name="III CSE A"
        )
        cls.ece_class = ClassGroup.objects.create(
            department=cls.ece, academic_year=ay, year_of_study=3, semester=sem, section="A", name="III ECE A"
        )
        cls.cse_subject = Subject.objects.create(code="CS301", name="Algorithms", department=cls.cse, semester=sem)
        cls.ece_subject = Subject.objects.create(code="EC301", name="Signals", department=cls.ece, semester=sem)

        TeacherProfile.objects.create(user=cls.teacher_cse, employee_id="E-MAT-1", department=cls.cse)
        StudentProfile.objects.create(
            user=cls.student_cse, reg_no="S-MAT-1", department=cls.cse, class_group=cls.cse_class
        )

    def setUp(self):
        self.temp_media = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_media.cleanup)
        self.media_override = override_settings(MEDIA_ROOT=self.temp_media.name)
        self.media_override.enable()
        self.addCleanup(self.media_override.disable)

    def test_upload_validation_rejects_bad_extensions_empty_and_oversized(self):
        self.client.force_login(self.teacher_cse)

        # Bad extension
        bad_ext = SimpleUploadedFile("malware.exe", b"MZ...", content_type="application/octet-stream")
        res = self.client.post(
            "/api/materials/",
            {
                "title": "Bad File",
                "subject": self.cse_subject.id,
                "class_groups": [self.cse_class.id],
                "file": bad_ext,
            },
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("file", res.json())

        # Empty file
        empty_file = SimpleUploadedFile("notes.pdf", b"", content_type="application/pdf")
        res_empty = self.client.post(
            "/api/materials/",
            {
                "title": "Empty File",
                "subject": self.cse_subject.id,
                "class_groups": [self.cse_class.id],
                "file": empty_file,
            },
        )
        self.assertEqual(res_empty.status_code, 400)

        # Bad MIME type
        bad_mime = SimpleUploadedFile("notes.pdf", b"%PDF-1.4", content_type="application/x-msdownload")
        res_mime = self.client.post(
            "/api/materials/",
            {
                "title": "Bad Mime",
                "subject": self.cse_subject.id,
                "class_groups": [self.cse_class.id],
                "file": bad_mime,
            },
        )
        self.assertEqual(res_mime.status_code, 400)

        # Oversized file (> max limit)
        from unittest.mock import patch

        oversized = SimpleUploadedFile("big.pdf", b"%PDF-1.4-too-big", content_type="application/pdf")
        with patch("materials.serializers.MAX_MATERIAL_FILE_SIZE", 10):
            res_big = self.client.post(
                "/api/materials/",
                {
                    "title": "Huge File",
                    "subject": self.cse_subject.id,
                    "class_groups": [self.cse_class.id],
                    "file": oversized,
                },
            )
        self.assertEqual(res_big.status_code, 400)

    def test_publish_search_and_student_download_rbac(self):
        # Student cannot upload
        self.client.force_login(self.student_cse)
        pdf = SimpleUploadedFile("unit1.pdf", b"%PDF-1.4 unit1 content", content_type="application/pdf")
        res_stu_post = self.client.post(
            "/api/materials/",
            {"title": "Student Upload", "subject": self.cse_subject.id, "file": pdf},
        )
        self.assertEqual(res_stu_post.status_code, 403)

        # Teacher uploads a draft material
        self.client.force_login(self.teacher_cse)
        pdf2 = SimpleUploadedFile("unit1.pdf", b"%PDF-1.4 unit1 content", content_type="application/pdf")
        res_up = self.client.post(
            "/api/materials/",
            {
                "title": "Unit 1 Lecture Notes",
                "description": "Introduction to algorithms",
                "subject": self.cse_subject.id,
                "class_groups": [self.cse_class.id],
                "file": pdf2,
            },
        )
        self.assertEqual(res_up.status_code, 201)
        mat_id = res_up.json()["id"]
        self.assertEqual(res_up.json()["status"], "draft")
        self.assertEqual(res_up.json()["mime_type"], "application/pdf")
        self.assertGreater(res_up.json()["file_size"], 0)

        # Student cannot see or download draft material
        self.client.force_login(self.student_cse)
        self.assertEqual(self.client.get("/api/materials/").json()["count"], 0)
        self.assertEqual(self.client.get(f"/api/materials/{mat_id}/download/").status_code, 404)

        # Teacher publishes material
        self.client.force_login(self.teacher_cse)
        res_pub = self.client.post(f"/api/materials/{mat_id}/publish/")
        self.assertEqual(res_pub.status_code, 200)
        self.assertEqual(res_pub.json()["status"], "published")
        self.assertIsNotNone(res_pub.json()["published_at"])

        # Another published material for ECE class only
        self.client.force_login(self.hod_ece)
        ece_pdf = SimpleUploadedFile("ece.pdf", b"%PDF-1.4 ece", content_type="application/pdf")
        res_ece = self.client.post(
            "/api/materials/",
            {
                "title": "ECE Signals",
                "subject": self.ece_subject.id,
                "class_groups": [self.ece_class.id],
                "file": ece_pdf,
            },
        )
        ece_id = res_ece.json()["id"]
        self.client.post(f"/api/materials/{ece_id}/publish/")

        # Student searches and downloads own class published material
        self.client.force_login(self.student_cse)
        res_list = self.client.get(f"/api/materials/?subject={self.cse_subject.id}&search=Lecture")
        self.assertEqual(res_list.status_code, 200)
        self.assertEqual(res_list.json()["count"], 1)

        # Student cannot see or download ECE material
        self.assertEqual(self.client.get(f"/api/materials/{ece_id}/download/").status_code, 404)

        # Student downloads CSE material
        res_dl = self.client.get(f"/api/materials/{mat_id}/download/")
        self.assertEqual(res_dl.status_code, 200)
        self.assertEqual(res_dl["Content-Type"], "application/pdf")
        self.assertIn("attachment;", res_dl["Content-Disposition"])
        content = b"".join(res_dl.streaming_content)
        self.assertEqual(content, b"%PDF-1.4 unit1 content")

        # Teacher archives material -> student can no longer see it
        self.client.force_login(self.teacher_cse)
        res_arch = self.client.post(f"/api/materials/{mat_id}/archive/")
        self.assertEqual(res_arch.status_code, 200)
        self.assertEqual(res_arch.json()["status"], "archived")

        self.client.force_login(self.student_cse)
        self.assertEqual(self.client.get("/api/materials/").json()["count"], 0)
