from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear, ClassGroup, Semester, StudentProfile, TeacherProfile
from institution.models import Department
from notifications.models import Announcement, EmailDeliveryLog, Notification
from notifications.services import notify_users, send_email_with_log

User = get_user_model()


class NotificationsAndAnnouncementsTests(APITestCase):
    def setUp(self):
        self.dept_cse = Department.objects.create(code="CSE", name="Computer Science")
        self.dept_ece = Department.objects.create(code="ECE", name="Electronics")

        self.ay = AcademicYear.objects.create(name="2026-27", is_current=True)
        self.sem = Semester.objects.create(academic_year=self.ay, number=1, name="Sem 1")

        self.admin = User.objects.create_user(
            login_id="ADMIN1", full_name="Admin", role=User.Role.ADMIN, email="admin@viit.edu.in"
        )
        self.principal = User.objects.create_user(
            login_id="PRIN1",
            full_name="Principal",
            role=User.Role.PRINCIPAL,
            email="prin@viit.edu.in",
        )
        self.hod_cse = User.objects.create_user(
            login_id="HOD1", full_name="HOD CSE", role=User.Role.HOD, email="hodcse@viit.edu.in"
        )
        self.dept_cse.hod = self.hod_cse
        self.dept_cse.save(update_fields=["hod"])

        self.teacher_user = User.objects.create_user(
            login_id="TCH1",
            full_name="Teacher CSE",
            role=User.Role.TEACHER,
            email="tch1@viit.edu.in",
        )
        self.teacher_profile = TeacherProfile.objects.create(
            user=self.teacher_user, employee_id="TCH1", department=self.dept_cse
        )

        self.cg_cse = ClassGroup.objects.create(
            department=self.dept_cse,
            academic_year=self.ay,
            year_of_study=3,
            semester=self.sem,
            section="A",
            name="III CSE A",
            class_teacher=self.teacher_profile,
        )
        self.cg_ece = ClassGroup.objects.create(
            department=self.dept_ece,
            academic_year=self.ay,
            year_of_study=3,
            semester=self.sem,
            section="A",
            name="III ECE A",
        )

        self.stu_cse = User.objects.create_user(
            login_id="STU_CSE",
            full_name="Student CSE",
            role=User.Role.STUDENT,
            email="stucse@viit.edu.in",
        )
        StudentProfile.objects.create(
            user=self.stu_cse,
            reg_no="STU_CSE",
            department=self.dept_cse,
            class_group=self.cg_cse,
        )

        self.stu_ece = User.objects.create_user(
            login_id="STU_ECE",
            full_name="Student ECE",
            role=User.Role.STUDENT,
            email="stuece@viit.edu.in",
        )
        StudentProfile.objects.create(
            user=self.stu_ece,
            reg_no="STU_ECE",
            department=self.dept_ece,
            class_group=self.cg_ece,
        )

    def test_notify_users_and_unread_count_and_mark_read(self):
        created = notify_users(
            [self.stu_cse, self.stu_cse, self.stu_ece],
            title="Exam Schedule Out",
            body="Mid-1 timetable published",
            link="/portal/student/calendar",
        )
        self.assertEqual(len(created), 2)

        self.client.force_authenticate(user=self.stu_cse)
        res = self.client.get("/api/notifications/unread-count/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["unread_count"], 1)

        list_res = self.client.get("/api/notifications/?is_read=false")
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data["count"], 1)
        notif_id = list_res.data["results"][0]["id"]

        # Cannot mark another user's notification
        ece_notif = Notification.objects.get(recipient=self.stu_ece)
        other_res = self.client.post(f"/api/notifications/{ece_notif.id}/mark-read/")
        self.assertEqual(other_res.status_code, status.HTTP_404_NOT_FOUND)

        # Mark own notification read
        mark_res = self.client.post(f"/api/notifications/{notif_id}/mark-read/")
        self.assertEqual(mark_res.status_code, status.HTTP_200_OK)
        self.assertTrue(mark_res.data["is_read"])

        res_after = self.client.get("/api/notifications/unread-count/")
        self.assertEqual(res_after.data["unread_count"], 0)

        # Mark all read
        notify_users([self.stu_cse], title="Second")
        notify_users([self.stu_cse], title="Third")
        all_res = self.client.post("/api/notifications/mark-all-read/")
        self.assertEqual(all_res.status_code, status.HTTP_200_OK)
        self.assertEqual(all_res.data["updated"], 2)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_send_email_with_log_real_send_dedupe_and_failure(self):
        log1 = send_email_with_log(
            recipient_email="stucse@viit.edu.in",
            subject="Welcome",
            body="Hello student",
            dedupe_key="welcome-stucse",
        )
        self.assertEqual(log1.status, EmailDeliveryLog.Status.SENT)
        self.assertIsNotNone(log1.sent_at)
        self.assertEqual(len(mail.outbox), 1)

        # Deduplication returns existing sent log without sending again
        log2 = send_email_with_log(
            recipient_email="stucse@viit.edu.in",
            subject="Welcome",
            body="Hello student",
            dedupe_key="welcome-stucse",
        )
        self.assertEqual(log2.id, log1.id)
        self.assertEqual(len(mail.outbox), 1)

        # Real failure is recorded honestly, never faked
        with patch("notifications.services.send_mail", side_effect=RuntimeError("SMTP down")):
            fail_log = send_email_with_log(
                recipient_email="stucse@viit.edu.in",
                subject="Alert",
                body="Body",
                dedupe_key="alert-1",
            )
        self.assertEqual(fail_log.status, EmailDeliveryLog.Status.FAILED)
        self.assertIn("SMTP down", fail_log.error_message)
        self.assertEqual(fail_log.retries, 1)
        self.assertIsNone(fail_log.sent_at)

    def test_announcement_rbac_publish_and_scoping(self):
        # Student cannot create announcement
        self.client.force_authenticate(user=self.stu_cse)
        res = self.client.post(
            "/api/notifications/announcements/",
            {"title": "Nope", "body": "Forbidden", "category": "college", "target_scope": "all"},
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

        # Teacher cannot target college-wide 'all'
        self.client.force_authenticate(user=self.teacher_user)
        res = self.client.post(
            "/api/notifications/announcements/",
            {"title": "Bad", "body": "Scope", "category": "college", "target_scope": "all"},
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        # Teacher can create class_group announcement for assigned class
        res = self.client.post(
            "/api/notifications/announcements/",
            {
                "title": "Class Lab",
                "body": "Bring records",
                "category": "class",
                "target_scope": "class_group",
                "target_class_group": self.cg_cse.id,
                "status": "draft",
            },
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        class_ann_id = res.data["id"]

        # Publish triggers notification to CSE student only (not ECE student)
        pub_res = self.client.post(f"/api/notifications/announcements/{class_ann_id}/publish/")
        self.assertEqual(pub_res.status_code, status.HTTP_200_OK)
        self.assertEqual(pub_res.data["status"], "published")
        self.assertTrue(Notification.objects.filter(recipient=self.stu_cse, title="Class Lab").exists())
        self.assertFalse(Notification.objects.filter(recipient=self.stu_ece, title="Class Lab").exists())

        # HOD cannot target other department
        self.client.force_authenticate(user=self.hod_cse)
        bad_hod = self.client.post(
            "/api/notifications/announcements/",
            {
                "title": "ECE Notice",
                "body": "Wrong dept",
                "category": "department",
                "target_scope": "department",
                "target_department": self.dept_ece.id,
            },
        )
        self.assertEqual(bad_hod.status_code, status.HTTP_400_BAD_REQUEST)

        # Principal creates & publishes college-wide announcement + expired announcement
        self.client.force_authenticate(user=self.principal)
        self.client.post(
            "/api/notifications/announcements/",
            {
                "title": "College Fest",
                "body": "All invited",
                "category": "college",
                "target_scope": "all",
                "status": "published",
            },
        )
        self.client.post(
            "/api/notifications/announcements/",
            {
                "title": "Expired Notice",
                "body": "Old",
                "category": "college",
                "target_scope": "all",
                "status": "published",
                "expires_at": (timezone.now() - timedelta(days=1)).isoformat(),
            },
        )

        # Student CSE sees Class Lab + College Fest, NOT Expired Notice
        self.client.force_authenticate(user=self.stu_cse)
        stu_list = self.client.get("/api/notifications/announcements/")
        titles = {item["title"] for item in stu_list.data["results"]}
        self.assertEqual(titles, {"Class Lab", "College Fest"})

        # Student ECE sees only College Fest
        self.client.force_authenticate(user=self.stu_ece)
        ece_list = self.client.get("/api/notifications/announcements/")
        ece_titles = {item["title"] for item in ece_list.data["results"]}
        self.assertEqual(ece_titles, {"College Fest"})

        # Archive by teacher
        self.client.force_authenticate(user=self.teacher_user)
        arch_res = self.client.post(f"/api/notifications/announcements/{class_ann_id}/archive/")
        self.assertEqual(arch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(arch_res.data["status"], Announcement.Status.ARCHIVED)
