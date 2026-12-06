from django.contrib.auth import get_user_model
from django.test import TestCase

from academics.models import AcademicYear, ClassGroup, Semester, StudentProfile, TeacherProfile
from calendar.models import CalendarEvent
from institution.models import Department

User = get_user_model()


class CalendarAPITests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            login_id="CAL-ADMIN", password="pw", full_name="Admin", role=User.Role.ADMIN
        )
        cls.principal = User.objects.create_user(
            login_id="CAL-PRIN", password="pw", full_name="Principal", role=User.Role.PRINCIPAL
        )
        cls.hod_cse = User.objects.create_user(
            login_id="CAL-HOD-CSE", password="pw", full_name="HOD CSE", role=User.Role.HOD
        )
        cls.hod_ece = User.objects.create_user(
            login_id="CAL-HOD-ECE", password="pw", full_name="HOD ECE", role=User.Role.HOD
        )
        cls.teacher_cse = User.objects.create_user(
            login_id="CAL-TCH-CSE", password="pw", full_name="Teacher CSE", role=User.Role.TEACHER
        )
        cls.student_cse = User.objects.create_user(
            login_id="CAL-STU-CSE", password="pw", full_name="Student CSE", role=User.Role.STUDENT
        )

        cls.cse = Department.objects.create(code="CSE", name="Computer Science", hod=cls.hod_cse)
        cls.ece = Department.objects.create(code="ECE", name="Electronics", hod=cls.hod_ece)

        ay = AcademicYear.objects.create(name="2026-27", is_current=True)
        sem = Semester.objects.create(academic_year=ay, number=1, name="Sem 1")
        cse_class = ClassGroup.objects.create(
            department=cls.cse, academic_year=ay, year_of_study=3, semester=sem, section="A", name="III CSE A"
        )
        TeacherProfile.objects.create(user=cls.teacher_cse, employee_id="E-CAL-1", department=cls.cse)
        StudentProfile.objects.create(
            user=cls.student_cse, reg_no="S-CAL-1", department=cls.cse, class_group=cse_class
        )

        cls.college_event = CalendarEvent.objects.create(
            title="Republic Day Holiday",
            event_type=CalendarEvent.EventType.HOLIDAY,
            start_date="2026-01-26",
            end_date="2026-01-26",
            scope=CalendarEvent.Scope.COLLEGE,
            created_by=cls.admin,
        )
        cls.cse_event = CalendarEvent.objects.create(
            title="CSE Internal Exam 1",
            event_type=CalendarEvent.EventType.INTERNAL_EXAM,
            start_date="2026-03-10",
            end_date="2026-03-12",
            scope=CalendarEvent.Scope.DEPARTMENT,
            department=cls.cse,
            created_by=cls.hod_cse,
        )
        cls.ece_event = CalendarEvent.objects.create(
            title="ECE Lab Exam",
            event_type=CalendarEvent.EventType.LAB_EXAM,
            start_date="2026-03-15",
            end_date="2026-03-16",
            scope=CalendarEvent.Scope.DEPARTMENT,
            department=cls.ece,
            created_by=cls.hod_ece,
        )

    def test_student_and_teacher_read_scoping(self):
        for user in (self.student_cse, self.teacher_cse):
            self.client.force_login(user)
            res = self.client.get("/api/calendar/events/")
            self.assertEqual(res.status_code, 200)
            titles = {e["title"] for e in res.json()["results"]}
            self.assertIn("Republic Day Holiday", titles)
            self.assertIn("CSE Internal Exam 1", titles)
            self.assertNotIn("ECE Lab Exam", titles)

            # Cannot create
            res_post = self.client.post(
                "/api/calendar/events/",
                {
                    "title": "Unauthorized",
                    "event_type": "event",
                    "start_date": "2026-04-01",
                    "end_date": "2026-04-01",
                    "scope": "college",
                },
                content_type="application/json",
            )
            self.assertEqual(res_post.status_code, 403)

    def test_hod_department_management_scoping(self):
        self.client.force_login(self.hod_cse)
        # Can create in own department
        res_ok = self.client.post(
            "/api/calendar/events/",
            {
                "title": "CSE Symposium",
                "event_type": "event",
                "start_date": "2026-04-10",
                "end_date": "2026-04-11",
                "scope": "department",
                "department": self.cse.id,
            },
            content_type="application/json",
        )
        self.assertEqual(res_ok.status_code, 201)

        # Cannot create college-wide event
        res_college = self.client.post(
            "/api/calendar/events/",
            {
                "title": "College Event by HOD",
                "event_type": "event",
                "start_date": "2026-04-12",
                "end_date": "2026-04-12",
                "scope": "college",
            },
            content_type="application/json",
        )
        self.assertEqual(res_college.status_code, 403)

        # Cannot create in ECE department
        res_ece = self.client.post(
            "/api/calendar/events/",
            {
                "title": "ECE Event by CSE HOD",
                "event_type": "event",
                "start_date": "2026-04-12",
                "end_date": "2026-04-12",
                "scope": "department",
                "department": self.ece.id,
            },
            content_type="application/json",
        )
        self.assertEqual(res_ece.status_code, 403)

    def test_principal_and_validation(self):
        self.client.force_login(self.principal)
        res_all = self.client.get("/api/calendar/events/")
        self.assertEqual(res_all.status_code, 200)
        self.assertEqual(res_all.json()["count"], 3)

        # Validation: end_date < start_date
        res_bad_dates = self.client.post(
            "/api/calendar/events/",
            {
                "title": "Invalid Dates",
                "event_type": "semester_date",
                "start_date": "2026-05-10",
                "end_date": "2026-05-01",
                "scope": "college",
            },
            content_type="application/json",
        )
        self.assertEqual(res_bad_dates.status_code, 400)

        # Filter by month
        res_month = self.client.get("/api/calendar/events/?month=2026-03")
        self.assertEqual(res_month.status_code, 200)
        self.assertEqual(res_month.json()["count"], 2)
