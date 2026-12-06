from datetime import time
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from academics.models import (
    AcademicYear,
    ClassGroup,
    Semester,
    StudentProfile,
    Subject,
    TeacherProfile,
)
from institution.models import Department
from timetable.models import PeriodSlot, RoomLab, TimetableVersion

User = get_user_model()


class TimetableAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            login_id="TT-ADMIN", password="pw", full_name="Admin", role=User.Role.ADMIN
        )
        cls.principal = User.objects.create_user(
            login_id="TT-PRIN", password="pw", full_name="Principal", role=User.Role.PRINCIPAL
        )
        cls.hod_cse = User.objects.create_user(
            login_id="TT-HOD-CSE", password="pw", full_name="HOD CSE", role=User.Role.HOD
        )
        cls.hod_ece = User.objects.create_user(
            login_id="TT-HOD-ECE", password="pw", full_name="HOD ECE", role=User.Role.HOD
        )
        cls.teacher_cse = User.objects.create_user(
            login_id="TT-TCH-CSE", password="pw", full_name="Teacher CSE", role=User.Role.TEACHER
        )
        cls.teacher_ece = User.objects.create_user(
            login_id="TT-TCH-ECE", password="pw", full_name="Teacher ECE", role=User.Role.TEACHER
        )
        cls.student_cse = User.objects.create_user(
            login_id="TT-STU-CSE", password="pw", full_name="Student CSE", role=User.Role.STUDENT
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

        cls.teacher_cse_profile = TeacherProfile.objects.create(
            user=cls.teacher_cse, employee_id="E-CSE-1", department=cls.cse
        )
        cls.teacher_ece_profile = TeacherProfile.objects.create(
            user=cls.teacher_ece, employee_id="E-ECE-1", department=cls.ece
        )
        StudentProfile.objects.create(
            user=cls.student_cse, reg_no="S-CSE-1", department=cls.cse, class_group=cls.cse_class
        )

        cls.p1 = PeriodSlot.objects.create(
            period_number=1, start_time=time(9, 0), end_time=time(9, 50), label="P1"
        )
        cls.p2 = PeriodSlot.objects.create(
            period_number=2, start_time=time(9, 50), end_time=time(10, 40), label="P2"
        )
        cls.room_cse = RoomLab.objects.create(
            code="C-101", name="CSE Hall 1", room_type="classroom", capacity=60, department=cls.cse
        )
        cls.lab_ece = RoomLab.objects.create(
            code="E-LAB1", name="ECE Lab 1", room_type="lab", capacity=30, department=cls.ece
        )

    def test_period_slot_and_room_rbac(self):
        self.client.force_login(self.student_cse)
        self.assertEqual(self.client.get("/api/timetable/period-slots/").status_code, 200)
        self.assertEqual(
            self.client.post(
                "/api/timetable/period-slots/",
                {"period_number": 3, "start_time": "10:40:00", "end_time": "11:30:00"},
                content_type="application/json",
            ).status_code,
            403,
        )

        # HOD cannot create period slots (admin/principal only), but can create rooms in own dept
        self.client.force_login(self.hod_cse)
        self.assertEqual(
            self.client.post(
                "/api/timetable/period-slots/",
                {"period_number": 3, "start_time": "10:40:00", "end_time": "11:30:00"},
                content_type="application/json",
            ).status_code,
            403,
        )
        res = self.client.post(
            "/api/timetable/rooms/",
            {"code": "C-102", "name": "CSE Hall 2", "room_type": "classroom", "department": self.cse.id},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 201)

        # HOD cannot create room in another department
        res = self.client.post(
            "/api/timetable/rooms/",
            {"code": "E-102", "name": "ECE Hall 2", "room_type": "classroom", "department": self.ece.id},
            content_type="application/json",
        )
        self.assertEqual(res.status_code, 403)

    def test_conflict_detection_teacher_room_and_class_group(self):
        self.client.force_login(self.admin)
        v_cse = self.client.post(
            "/api/timetable/versions/",
            {"class_group": self.cse_class.id},
            content_type="application/json",
        )
        self.assertEqual(v_cse.status_code, 201)
        v_cse_id = v_cse.json()["id"]

        v_ece = self.client.post(
            "/api/timetable/versions/",
            {"class_group": self.ece_class.id},
            content_type="application/json",
        )
        self.assertEqual(v_ece.status_code, 201)
        v_ece_id = v_ece.json()["id"]

        # Create first entry for CSE
        res1 = self.client.post(
            "/api/timetable/entries/",
            {
                "version": v_cse_id,
                "day_of_week": 0,
                "period_slot": self.p1.id,
                "subject": self.cse_subject.id,
                "teacher": self.teacher_cse_profile.id,
                "room_lab": self.room_cse.id,
            },
            content_type="application/json",
        )
        self.assertEqual(res1.status_code, 201)

        # 1. Class group conflict in same version at day 0, p1
        res_cg = self.client.post(
            "/api/timetable/entries/",
            {
                "version": v_cse_id,
                "day_of_week": 0,
                "period_slot": self.p1.id,
                "subject": self.cse_subject.id,
                "teacher": self.teacher_ece_profile.id,
                "room_lab": self.lab_ece.id,
            },
            content_type="application/json",
        )
        self.assertEqual(res_cg.status_code, 400)
        self.assertEqual(res_cg.json()["conflicts"][0]["type"], "class_group")

        # 2. Teacher conflict across ECE version at day 0, p1
        res_tch = self.client.post(
            "/api/timetable/entries/",
            {
                "version": v_ece_id,
                "day_of_week": 0,
                "period_slot": self.p1.id,
                "subject": self.ece_subject.id,
                "teacher": self.teacher_cse_profile.id,
                "room_lab": self.lab_ece.id,
            },
            content_type="application/json",
        )
        self.assertEqual(res_tch.status_code, 400)
        self.assertEqual(res_tch.json()["conflicts"][0]["type"], "teacher")

        # 3. Room conflict across ECE version at day 0, p1
        res_room = self.client.post(
            "/api/timetable/entries/",
            {
                "version": v_ece_id,
                "day_of_week": 0,
                "period_slot": self.p1.id,
                "subject": self.ece_subject.id,
                "teacher": self.teacher_ece_profile.id,
                "room_lab": self.room_cse.id,
            },
            content_type="application/json",
        )
        self.assertEqual(res_room.status_code, 400)
        self.assertEqual(res_room.json()["conflicts"][0]["type"], "room_lab")

        # 4. Check-conflicts endpoint reports conflict and clear slot
        chk_bad = self.client.post(
            "/api/timetable/entries/check-conflicts/",
            {
                "version": v_ece_id,
                "day_of_week": 0,
                "period_slot": self.p1.id,
                "teacher": self.teacher_cse_profile.id,
                "room_lab": self.room_cse.id,
            },
            content_type="application/json",
        )
        self.assertEqual(chk_bad.status_code, 200)
        self.assertTrue(chk_bad.json()["has_conflicts"])
        self.assertEqual(len(chk_bad.json()["conflicts"]), 2)

        chk_ok = self.client.post(
            "/api/timetable/entries/check-conflicts/",
            {
                "version": v_ece_id,
                "day_of_week": 0,
                "period_slot": self.p2.id,
                "teacher": self.teacher_cse_profile.id,
                "room_lab": self.room_cse.id,
            },
            content_type="application/json",
        )
        self.assertEqual(chk_ok.status_code, 200)
        self.assertFalse(chk_ok.json()["has_conflicts"])

    def test_publish_lifecycle_and_rbac_schedule(self):
        self.client.force_login(self.hod_cse)
        # HOD-CSE cannot create version for ECE
        res_forbidden = self.client.post(
            "/api/timetable/versions/",
            {"class_group": self.ece_class.id},
            content_type="application/json",
        )
        self.assertEqual(res_forbidden.status_code, 403)

        # Create v1 for CSE
        v1_res = self.client.post(
            "/api/timetable/versions/",
            {"class_group": self.cse_class.id},
            content_type="application/json",
        )
        self.assertEqual(v1_res.status_code, 201)
        v1_id = v1_res.json()["id"]
        self.assertEqual(v1_res.json()["version_number"], 1)

        self.client.post(
            "/api/timetable/entries/",
            {
                "version": v1_id,
                "day_of_week": 1,
                "period_slot": self.p1.id,
                "subject": self.cse_subject.id,
                "teacher": self.teacher_cse_profile.id,
                "room_lab": self.room_cse.id,
            },
            content_type="application/json",
        )

        # Before publishing, student sees 0 entries
        self.client.force_login(self.student_cse)
        sched_before = self.client.get("/api/timetable/schedule/")
        self.assertEqual(sched_before.status_code, 200)
        self.assertEqual(sched_before.json()["count"], 0)

        # Publish v1 as HOD-CSE (with mocked notifications.services)
        self.client.force_login(self.hod_cse)
        mock_notif = MagicMock()
        with patch("timetable.services.importlib.import_module", return_value=mock_notif):
            pub_res = self.client.post(f"/api/timetable/versions/{v1_id}/publish/")
        self.assertEqual(pub_res.status_code, 200)
        self.assertEqual(pub_res.json()["status"], "published")
        self.assertIsNotNone(pub_res.json()["published_at"])

        # Student now sees published timetable
        self.client.force_login(self.student_cse)
        sched_after = self.client.get("/api/timetable/schedule/")
        self.assertEqual(sched_after.status_code, 200)
        self.assertEqual(sched_after.json()["count"], 1)
        self.assertEqual(sched_after.json()["entries"][0]["subject_code"], self.cse_subject.code)

        # Teacher sees own teaching schedule
        self.client.force_login(self.teacher_cse)
        sched_tch = self.client.get("/api/timetable/schedule/")
        self.assertEqual(sched_tch.status_code, 200)
        self.assertEqual(sched_tch.json()["count"], 1)

        # Create v2 for CSE and publish -> archives v1
        self.client.force_login(self.hod_cse)
        v2_res = self.client.post(
            "/api/timetable/versions/",
            {"class_group": self.cse_class.id},
            content_type="application/json",
        )
        self.assertEqual(v2_res.status_code, 201)
        v2_id = v2_res.json()["id"]
        self.assertEqual(v2_res.json()["version_number"], 2)

        pub2_res = self.client.post(f"/api/timetable/versions/{v2_id}/publish/")
        self.assertEqual(pub2_res.status_code, 200)

        v1_obj = TimetableVersion.objects.get(id=v1_id)
        self.assertEqual(v1_obj.status, TimetableVersion.Status.ARCHIVED)
