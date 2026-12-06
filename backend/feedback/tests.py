from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear, ClassGroup, Semester, StudentProfile, Subject, TeacherProfile
from feedback.models import FeedbackAccessLog, FeedbackEntry
from institution.models import Department

User = get_user_model()


class FeedbackTests(APITestCase):
    def setUp(self):
        self.dept_cse = Department.objects.create(code="CSE", name="Computer Science")
        self.dept_ece = Department.objects.create(code="ECE", name="Electronics")

        self.ay = AcademicYear.objects.create(name="2026-27", is_current=True)
        self.sem = Semester.objects.create(academic_year=self.ay, number=1, name="Sem 1")

        self.admin = User.objects.create_user(
            login_id="ADMIN1", full_name="Admin", role=User.Role.ADMIN
        )
        self.principal = User.objects.create_user(
            login_id="PRIN1", full_name="Principal", role=User.Role.PRINCIPAL
        )
        self.hod_cse = User.objects.create_user(
            login_id="HOD_CSE", full_name="HOD CSE", role=User.Role.HOD
        )
        self.dept_cse.hod = self.hod_cse
        self.dept_cse.save(update_fields=["hod"])

        self.teacher_user = User.objects.create_user(
            login_id="TCH1", full_name="Teacher CSE", role=User.Role.TEACHER
        )
        self.teacher_profile = TeacherProfile.objects.create(
            user=self.teacher_user, employee_id="TCH1", department=self.dept_cse
        )
        self.subject_cse = Subject.objects.create(
            code="CSE-301", name="Algorithms", department=self.dept_cse, semester=self.sem
        )

        self.cg_cse = ClassGroup.objects.create(
            department=self.dept_cse,
            academic_year=self.ay,
            year_of_study=3,
            semester=self.sem,
            section="A",
            name="III CSE A",
        )
        self.stu_cse = User.objects.create_user(
            login_id="STU_CSE", full_name="Student CSE", role=User.Role.STUDENT
        )
        StudentProfile.objects.create(
            user=self.stu_cse, reg_no="STU_CSE", department=self.dept_cse, class_group=self.cg_cse
        )

        self.stu_ece = User.objects.create_user(
            login_id="STU_ECE", full_name="Student ECE", role=User.Role.STUDENT
        )
        StudentProfile.objects.create(
            user=self.stu_ece, reg_no="STU_ECE", department=self.dept_ece
        )

    def test_anonymous_feedback_never_stores_student_id(self):
        # 1. Model-level invariant: even if student is passed, save() strips it
        direct = FeedbackEntry.objects.create(
            category=FeedbackEntry.Category.ANON_COMPLAINT,
            rating=2,
            description="Projector broken in room 201",
            is_anonymous=False,
            student=self.stu_cse,
            department=self.dept_cse,
        )
        direct.refresh_from_db()
        self.assertTrue(direct.is_anonymous)
        self.assertIsNone(direct.student_id)

        # 2. API-level invariant with is_anonymous=True
        self.client.force_authenticate(user=self.stu_cse)
        res = self.client.post(
            "/api/feedback/",
            {
                "category": "teacher",
                "rating": 4,
                "description": "Clear lectures",
                "is_anonymous": True,
                "target_teacher": self.teacher_profile.id,
            },
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res.data["is_anonymous"])
        self.assertIsNone(res.data["student"])
        self.assertIsNone(res.data["student_name"])
        entry = FeedbackEntry.objects.get(pk=res.data["id"])
        self.assertIsNone(entry.student_id)

        # 3. API-level invariant with anon_suggestion even when is_anonymous=False in payload
        res2 = self.client.post(
            "/api/feedback/",
            {
                "category": "anon_suggestion",
                "rating": 5,
                "description": "Extend library hours",
                "is_anonymous": False,
            },
        )
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)
        self.assertTrue(res2.data["is_anonymous"])
        self.assertIsNone(res2.data["student"])
        entry2 = FeedbackEntry.objects.get(pk=res2.data["id"])
        self.assertIsNone(entry2.student_id)

    def test_feedback_rbac_and_access_logging(self):
        # Student CSE submits one identified and one anonymous feedback
        self.client.force_authenticate(user=self.stu_cse)
        self.client.post(
            "/api/feedback/",
            {
                "category": "subject",
                "rating": 5,
                "description": "Great course",
                "is_anonymous": False,
                "target_subject": self.subject_cse.id,
            },
        )
        self.client.post(
            "/api/feedback/",
            {
                "category": "anon_complaint",
                "rating": 2,
                "description": "Lab AC issue",
                "is_anonymous": True,
                "department": self.dept_cse.id,
            },
        )

        # Student ECE submits one identified feedback in ECE
        self.client.force_authenticate(user=self.stu_ece)
        self.client.post(
            "/api/feedback/",
            {
                "category": "infrastructure",
                "rating": 3,
                "description": "ECE block Wi-Fi slow",
                "is_anonymous": False,
            },
        )

        # Student CSE sees only own non-anonymous feedback (1 item)
        self.client.force_authenticate(user=self.stu_cse)
        stu_res = self.client.get("/api/feedback/")
        self.assertEqual(stu_res.status_code, status.HTTP_200_OK)
        self.assertEqual(stu_res.data["count"], 1)
        self.assertEqual(stu_res.data["results"][0]["description"], "Great course")

        # Teacher has NO access (403 Forbidden)
        self.client.force_authenticate(user=self.teacher_user)
        tch_res = self.client.get("/api/feedback/")
        self.assertEqual(tch_res.status_code, status.HTTP_403_FORBIDDEN)

        # HOD CSE sees only CSE feedback (2 items), not ECE
        self.client.force_authenticate(user=self.hod_cse)
        hod_res = self.client.get("/api/feedback/?department=" + str(self.dept_cse.id))
        self.assertEqual(hod_res.status_code, status.HTTP_200_OK)
        self.assertEqual(hod_res.data["count"], 2)

        # Principal sees all 3 items
        self.client.force_authenticate(user=self.principal)
        prin_res = self.client.get("/api/feedback/")
        self.assertEqual(prin_res.status_code, status.HTTP_200_OK)
        self.assertEqual(prin_res.data["count"], 3)

        # FeedbackAccessLog recorded every read/list access
        self.assertTrue(FeedbackAccessLog.objects.filter(user=self.hod_cse).exists())
        self.assertTrue(FeedbackAccessLog.objects.filter(user=self.principal).exists())
        hod_log = FeedbackAccessLog.objects.filter(user=self.hod_cse).first()
        self.assertEqual(hod_log.filters.get("department"), str(self.dept_cse.id))
