from datetime import time, timedelta

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from academics.models import (
    AcademicYear,
    ClassGroup,
    Course,
    Semester,
    StudentProfile,
    Subject,
    TeacherProfile,
    TeacherSubjectAssignment,
)
from calendar.models import CalendarEvent
from exams.models import (
    Exam,
    ExamAnswer,
    ExamAttempt,
    ExamBlueprintSection,
    ExamQuestion,
)
from feedback.models import FeedbackEntry
from institution.models import Department, SystemConfig
from materials.models import StudyMaterial
from notifications.models import Announcement, Notification
from questionbank.models import (
    CodingQuestionDetail,
    MCQQuestionDetail,
    Question,
    TestCase,
)
from timetable.models import PeriodSlot, RoomLab, TimetableEntry, TimetableVersion

User = get_user_model()

DEPARTMENTS = [
    ("CSE", "Computer Science and Engineering"),
    ("CSE-AI", "Computer Science and Engineering (AI)"),
    ("CSE-DS", "Computer Science and Engineering (Data Science)"),
    ("AIDS", "Artificial Intelligence and Data Science"),
    ("ECE", "Electronics and Communication Engineering"),
    ("ECM", "Electronics and Computer Engineering"),
    ("EEE", "Electrical and Electronics Engineering"),
    ("CE", "Civil Engineering"),
    ("MECH", "Mechanical Engineering"),
    ("CSE-CS", "Computer Science and Engineering (Cyber Security)"),
    ("IT", "Information Technology"),
]

REAL_HOD_DIRECTORY = {
    "CSE": ("Mr. B. Dinesh Reddy", "hod_cse@vignaniit.edu.in"),
    "CSE-AI": ("Mrs. K. Swathi", "hod_acse@vignaniit.edu.in"),
    "CSE-DS": ("Dr. Y. Salini", "salini.cse@vignaniit.edu.in"),
    "CSE-CS": ("Dr. K. Rohith Kumar", "dr.rohithkumar@vignaniit.edu.in"),
    "AIDS": ("Dr. T. V. Madhusudan Rao", "hod_aids@vignaniit.edu.in"),
    "IT": ("Dr. G. Neelima", "hod_it@vignaniit.edu.in"),
    "ECE": ("Dr. R. Uma Maheswari", "hod_ece@vignaniit.edu.in"),
    "ECM": ("Dr. H. Devanna", "hod_ecm@vignaniit.edu.in"),
    "EEE": ("Dr. Pudi Sekhar", "hod_eee@vignaniit.edu.in"),
    "CE": ("Dr. M. Pavan Kumar", "hod_ce@vignaniit.edu.in"),
    "MECH": ("Dr. S. Rambabu", "hod_me@vignaniit.edu.in"),
}

DEMO_PASSWORD = "Demo@1234"


class Command(BaseCommand):
    help = "Idempotently seed demo institutional data for Vignan Mastery 2.0."

    def _get_or_create_user(
        self,
        login_id: str,
        full_name: str,
        role: str,
        email: str = "",
        is_staff: bool = False,
        is_superuser: bool = False,
    ):
        user, created = User.objects.get_or_create(
            login_id=login_id,
            defaults={
                "full_name": full_name,
                "role": role,
                "email": email,
                "is_staff": is_staff,
                "is_superuser": is_superuser,
                "is_active": True,
            },
        )
        if created:
            user.set_password(DEMO_PASSWORD)
            user.save(update_fields=["password"])
        else:
            changed = []
            if full_name and user.full_name != full_name:
                user.full_name = full_name
                changed.append("full_name")
            if email and user.email != email:
                user.email = email
                changed.append("email")
            if changed:
                user.save(update_fields=changed)
        return user

    @transaction.atomic
    def handle(self, *args, **options):
        # 1. SystemConfig
        config, _ = SystemConfig.objects.get_or_create(
            pk=1,
            defaults={
                "demo_mode": True,
                "leaderboard_tie_break": "earliest_submission",
                "leaderboard_display_policy": "top_10_plus_self",
                "enable_ocr": False,
                "attendance_provider": "rosy_tracker",
                "college_name": "Vignan's Institute of Information Technology (Autonomous)",
            },
        )
        if config.attendance_provider != "rosy_tracker":
            config.attendance_provider = "rosy_tracker"
            config.college_name = "Vignan's Institute of Information Technology (Autonomous)"
            config.save(update_fields=["attendance_provider", "college_name"])

        # 2. Admin & Principal
        self._get_or_create_user(
            login_id="ADMIN001",
            full_name="System Administrator",
            role=User.Role.ADMIN,
            email="vignaniit@yahoo.com",
            is_staff=True,
            is_superuser=True,
        )
        self._get_or_create_user(
            login_id="PRIN001",
            full_name="Dr. Sudhakar Jyothula",
            role=User.Role.PRINCIPAL,
            email="vignaniit@yahoo.com",
            is_staff=True,
        )

        # 3. Academic Year & Semesters
        academic_year, _ = AcademicYear.objects.get_or_create(
            name="2026-27",
            defaults={"is_current": True},
        )
        sem_1, _ = Semester.objects.get_or_create(
            academic_year=academic_year,
            number=1,
            defaults={"name": "Semester 1", "is_active": True},
        )
        sem_2, _ = Semester.objects.get_or_create(
            academic_year=academic_year,
            number=2,
            defaults={"name": "Semester 2", "is_active": False},
        )

        # 4. All 11 Departments + HODs + Courses + Sample ClassGroups, Subjects, Teachers, Students
        dept_map = {}
        for idx, (code, name) in enumerate(DEPARTMENTS, start=1):
            hod_name, hod_email = REAL_HOD_DIRECTORY.get(
                code, (f"Dr. HOD {code}", f"hod.{code.lower()}@vignaniit.edu.in")
            )
            hod_user = self._get_or_create_user(
                login_id=f"HOD-{code}",
                full_name=hod_name,
                role=User.Role.HOD,
                email=hod_email,
            )
            dept, _ = Department.objects.get_or_create(
                code=code,
                defaults={"name": name, "hod": hod_user},
            )
            if dept.hod_id != hod_user.id:
                dept.hod = hod_user
                dept.save(update_fields=["hod"])
            dept_map[code] = dept

            Course.objects.get_or_create(
                code=f"BTECH-{code}",
                defaults={"name": f"B.Tech {name}", "department": dept},
            )

            class_group, _ = ClassGroup.objects.get_or_create(
                department=dept,
                academic_year=academic_year,
                year_of_study=3,
                section="A",
                defaults={
                    "semester": sem_1,
                    "name": f"III B.Tech {code} - A",
                },
            )

            Subject.objects.get_or_create(
                code=f"{code}-301",
                defaults={
                    "name": f"Core Systems & Problem Solving ({code})",
                    "department": dept,
                    "semester": sem_1,
                    "credits": 4,
                },
            )
            Subject.objects.get_or_create(
                code=f"{code}-302",
                defaults={
                    "name": f"Applied Engineering Lab ({code})",
                    "department": dept,
                    "semester": sem_2,
                    "credits": 2,
                },
            )

            # Sample Teacher per department
            tch_id = f"TCH-{code}-01"
            tch_user = self._get_or_create_user(
                login_id=tch_id,
                full_name=f"Prof. Faculty {code}",
                role=User.Role.TEACHER,
                email=f"{tch_id.lower()}@viit.edu.in",
            )
            TeacherProfile.objects.get_or_create(
                user=tch_user,
                defaults={
                    "employee_id": tch_id,
                    "department": dept,
                    "designation": "Assistant Professor",
                },
            )

            # Sample Student per department (CSE gets 23L31A0501, ECE gets 23L31A1201, others deterministic)
            if code == "CSE":
                reg_no = "23L31A0501"
            elif code == "ECE":
                reg_no = "23L31A1201"
            else:
                reg_no = f"23L31A{idx:02d}01"

            stu_user = self._get_or_create_user(
                login_id=reg_no,
                full_name=f"Demo Student {code}",
                role=User.Role.STUDENT,
                email=f"{reg_no.lower()}@viit.edu.in",
            )
            StudentProfile.objects.get_or_create(
                user=stu_user,
                defaults={
                    "reg_no": reg_no,
                    "department": dept,
                    "class_group": class_group,
                    "college_email": f"{reg_no.lower()}@viit.edu.in",
                    "status": StudentProfile.Status.ACTIVE,
                },
            )

        self._seed_p2_questionbank_and_exams(dept_map, sem_1)
        self._seed_p3_academic_and_comms(dept_map)

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded demo data: config={config.pk}, departments={len(dept_map)}, "
                f"users={User.objects.count()}"
            )
        )

    def _seed_p2_questionbank_and_exams(self, dept_map, semester):
        cse_dept = dept_map.get("CSE")
        cse_subject = Subject.objects.filter(code="CSE-301").first()
        cse_lab_subject = Subject.objects.filter(code="CSE-302").first()
        cse_teacher = User.objects.filter(login_id="TCH-CSE-01").first()

        # 1. Sample Single-Choice MCQ
        mcq_single, _ = Question.objects.get_or_create(
            title="Time Complexity of Binary Search",
            defaults={
                "question_type": Question.QuestionType.MCQ_SINGLE,
                "subject": cse_subject,
                "topic": "Algorithms",
                "difficulty": Question.Difficulty.EASY,
                "marks": 2,
                "negative_marks": 0.5,
                "status": Question.Status.PUBLISHED,
                "created_by": cse_teacher,
            },
        )
        MCQQuestionDetail.objects.get_or_create(
            question=mcq_single,
            defaults={
                "statement": "What is the worst-case time complexity of Binary Search on a sorted array of size n?",
                "options": [
                    {"id": "a", "text": "O(1)"},
                    {"id": "b", "text": "O(log n)"},
                    {"id": "c", "text": "O(n)"},
                    {"id": "d", "text": "O(n log n)"},
                ],
                "correct_answers": ["b"],
                "explanation": "Binary search halves the search interval at every step.",
            },
        )

        # 2. Sample Multi-Choice MCQ
        mcq_multi, _ = Question.objects.get_or_create(
            title="Properties of Linear Data Structures",
            defaults={
                "question_type": Question.QuestionType.MCQ_MULTI,
                "subject": cse_subject,
                "topic": "Data Structures",
                "difficulty": Question.Difficulty.MEDIUM,
                "marks": 4,
                "negative_marks": 1,
                "status": Question.Status.PUBLISHED,
                "created_by": cse_teacher,
            },
        )
        MCQQuestionDetail.objects.get_or_create(
            question=mcq_multi,
            defaults={
                "statement": "Which of the following are linear data structures?",
                "options": [
                    {"id": "a", "text": "Stack"},
                    {"id": "b", "text": "Queue"},
                    {"id": "c", "text": "Binary Search Tree"},
                    {"id": "d", "text": "Linked List"},
                ],
                "correct_answers": ["a", "b", "d"],
                "explanation": "Stack, Queue, and Linked List organize elements sequentially.",
            },
        )

        # 3. Sample Coding Question 1: Sum of Two Numbers
        coding_sum, _ = Question.objects.get_or_create(
            title="Sum of Two Integers",
            defaults={
                "question_type": Question.QuestionType.CODING,
                "subject": cse_subject,
                "topic": "Basics",
                "difficulty": Question.Difficulty.EASY,
                "marks": 10,
                "negative_marks": 0,
                "status": Question.Status.PUBLISHED,
                "created_by": cse_teacher,
            },
        )
        CodingQuestionDetail.objects.get_or_create(
            question=coding_sum,
            defaults={
                "statement": "Read two space-separated integers A and B from stdin and print A + B.",
                "io_format": "Input: Two integers A and B.\nOutput: Single integer A + B.",
                "constraints": "-10^9 <= A, B <= 10^9",
                "sample_io": [{"input": "3 5", "output": "8", "explanation": "3 + 5 = 8"}],
                "hints": "Use standard input splitting.",
                "allowed_languages": ["c", "cpp", "java", "python"],
                "time_limit_ms": 2000,
                "memory_limit_kb": 262144,
            },
        )
        if not coding_sum.test_cases.exists():
            TestCase.objects.create(
                question=coding_sum,
                input_data="3 5",
                expected_output="8",
                is_hidden=False,
                weight=1,
                order=0,
            )
            TestCase.objects.create(
                question=coding_sum,
                input_data="-10 25",
                expected_output="15",
                is_hidden=True,
                weight=2,
                order=1,
            )

        # 4. Sample Coding Question 2: Array Maximum
        coding_max, _ = Question.objects.get_or_create(
            title="Maximum Element in Array",
            defaults={
                "question_type": Question.QuestionType.CODING,
                "subject": cse_lab_subject,
                "topic": "Arrays",
                "difficulty": Question.Difficulty.EASY,
                "marks": 15,
                "negative_marks": 0,
                "status": Question.Status.PUBLISHED,
                "created_by": cse_teacher,
            },
        )
        CodingQuestionDetail.objects.get_or_create(
            question=coding_max,
            defaults={
                "statement": "Given N followed by N integers, print the maximum integer.",
                "io_format": "First line: N. Second line: N space-separated integers.",
                "constraints": "1 <= N <= 10^5",
                "sample_io": [{"input": "4\n10 25 3 18", "output": "25"}],
                "hints": "Track the running maximum while iterating.",
                "allowed_languages": ["c", "cpp", "java", "python"],
                "time_limit_ms": 2000,
                "memory_limit_kb": 262144,
            },
        )
        if not coding_max.test_cases.exists():
            TestCase.objects.create(
                question=coding_max,
                input_data="4\n10 25 3 18",
                expected_output="25",
                is_hidden=False,
                weight=1,
                order=0,
            )
            TestCase.objects.create(
                question=coding_max,
                input_data="3\n-5 -2 -9",
                expected_output="-2",
                is_hidden=True,
                weight=2,
                order=1,
            )

        now = timezone.now()
        window_start = now - timedelta(hours=1)
        window_end = now + timedelta(days=7)

        # Exam 1: Combined MCQ + Coding Exam
        combined_exam, _ = Exam.objects.get_or_create(
            title="CSE Mid-Term Combined Assessment",
            defaults={
                "description": "Combined MCQ and Coding assessment for III B.Tech CSE.",
                "instructions": "Complete both Section A (MCQ) and Section B (Coding) within the timer.",
                "exam_type": Exam.ExamType.COMBINED,
                "subject": cse_subject,
                "department": cse_dept,
                "year_of_study": 3,
                "semester": semester,
                "section": "A",
                "start_at": window_start,
                "end_at": window_end,
                "duration_minutes": 60,
                "total_marks": 16,
                "negative_marking": True,
                "allowed_languages": ["c", "cpp", "java", "python"],
                "max_attempts": 1,
                "status": Exam.Status.PUBLISHED,
                "created_by": cse_teacher,
            },
        )
        if not combined_exam.sections.exists():
            sec_a = ExamBlueprintSection.objects.create(
                exam=combined_exam,
                name="Section A: MCQ",
                section_type=ExamBlueprintSection.SectionType.MCQ,
                order=0,
            )
            sec_b = ExamBlueprintSection.objects.create(
                exam=combined_exam,
                name="Section B: Coding",
                section_type=ExamBlueprintSection.SectionType.CODING,
                order=1,
            )
            ExamQuestion.objects.get_or_create(
                exam=combined_exam, question=mcq_single, defaults={"section": sec_a, "order": 0}
            )
            ExamQuestion.objects.get_or_create(
                exam=combined_exam, question=mcq_multi, defaults={"section": sec_a, "order": 1}
            )
            ExamQuestion.objects.get_or_create(
                exam=combined_exam, question=coding_sum, defaults={"section": sec_b, "order": 2}
            )

        # Exam 2: Timed Coding Contest
        contest_exam, _ = Exam.objects.get_or_create(
            title="VIIT Weekly Coding Contest #1",
            defaults={
                "description": "Campus-wide timed coding contest.",
                "instructions": "Solve all coding problems. Leaderboard unlocks after contest ends.",
                "exam_type": Exam.ExamType.TIMED_CONTEST,
                "subject": cse_subject,
                "department": None,
                "start_at": window_start,
                "end_at": window_end,
                "duration_minutes": 90,
                "total_marks": 25,
                "allowed_languages": ["c", "cpp", "java", "python"],
                "max_attempts": 1,
                "leaderboard_visible": True,
                "status": Exam.Status.PUBLISHED,
                "created_by": cse_teacher,
            },
        )
        if not contest_exam.exam_questions.exists():
            ExamQuestion.objects.get_or_create(
                exam=contest_exam, question=coding_sum, defaults={"order": 0}
            )
            ExamQuestion.objects.get_or_create(
                exam=contest_exam, question=coding_max, defaults={"order": 1}
            )

        # Exam 3: C Programming Lab Exam
        lab_exam, _ = Exam.objects.get_or_create(
            title="Applied Engineering C Lab Internal",
            defaults={
                "description": "Lab practical examination with manual, viva, and practical marks.",
                "instructions": "Write and submit your solution, then attend viva.",
                "exam_type": Exam.ExamType.C_LAB,
                "subject": cse_lab_subject,
                "department": cse_dept,
                "year_of_study": 3,
                "semester": semester,
                "section": "A",
                "start_at": window_start,
                "end_at": window_end,
                "duration_minutes": 120,
                "total_marks": 25,
                "allowed_languages": ["c"],
                "max_attempts": 1,
                "status": Exam.Status.PUBLISHED,
                "created_by": cse_teacher,
            },
        )
        if not lab_exam.exam_questions.exists():
            ExamQuestion.objects.get_or_create(
                exam=lab_exam, question=coding_max, defaults={"order": 0}
            )

        for active_exam in (combined_exam, contest_exam, lab_exam):
            if active_exam.end_at < now + timedelta(days=1) or active_exam.status != Exam.Status.PUBLISHED:
                active_exam.start_at = window_start
                active_exam.end_at = window_end
                active_exam.status = Exam.Status.PUBLISHED
                active_exam.save(update_fields=["start_at", "end_at", "status"])

        # Exam 4: Released Exam with evaluated ExamAttempts for P4 Report Cards & Analytics
        released_exam, _ = Exam.objects.get_or_create(
            title="CSE Unit Test 1 (Released)",
            defaults={
                "description": "Evaluated and released unit test for demo report cards and analytics.",
                "instructions": "Completed assessment.",
                "exam_type": Exam.ExamType.COMBINED,
                "subject": cse_subject,
                "department": cse_dept,
                "year_of_study": 3,
                "semester": semester,
                "section": "A",
                "start_at": now - timedelta(days=5),
                "end_at": now - timedelta(days=4),
                "duration_minutes": 60,
                "total_marks": 16,
                "negative_marking": False,
                "allowed_languages": ["c", "cpp", "java", "python"],
                "max_attempts": 1,
                "result_published": True,
                "status": Exam.Status.RELEASED,
                "created_by": cse_teacher,
            },
        )
        if not released_exam.result_published or released_exam.status != Exam.Status.RELEASED:
            released_exam.result_published = True
            released_exam.status = Exam.Status.RELEASED
            released_exam.save(update_fields=["result_published", "status"])

        if not released_exam.exam_questions.exists():
            ExamQuestion.objects.get_or_create(
                exam=released_exam, question=mcq_single, defaults={"order": 0}
            )
            ExamQuestion.objects.get_or_create(
                exam=released_exam, question=mcq_multi, defaults={"order": 1}
            )
            ExamQuestion.objects.get_or_create(
                exam=released_exam, question=coding_sum, defaults={"order": 2}
            )

        cse_student = User.objects.filter(login_id="23L31A0501").first()
        if cse_student:
            attempt, created = ExamAttempt.objects.get_or_create(
                exam=released_exam,
                student=cse_student,
                attempt_number=1,
                defaults={
                    "server_deadline": now - timedelta(days=4, hours=23),
                    "submitted_at": now - timedelta(days=4, hours=23, minutes=20),
                    "submit_reason": "manual",
                    "status": ExamAttempt.Status.EVALUATED,
                    "total_score": 14,
                    "coding_score": 8,
                    "mcq_score": 6,
                    "lab_manual_marks": 0,
                    "viva_marks": 0,
                    "practical_marks": 0,
                },
            )
            if created:
                ExamAnswer.objects.get_or_create(
                    attempt=attempt,
                    question=mcq_single,
                    defaults={"mcq_selected": ["b"], "is_saved": True, "score": 2},
                )
                ExamAnswer.objects.get_or_create(
                    attempt=attempt,
                    question=mcq_multi,
                    defaults={"mcq_selected": ["a", "b", "d"], "is_saved": True, "score": 4},
                )
                ExamAnswer.objects.get_or_create(
                    attempt=attempt,
                    question=coding_sum,
                    defaults={
                        "code_draft": "a, b = map(int, input().split())\nprint(a + b)",
                        "language": "python",
                        "is_saved": True,
                        "score": 8,
                    },
                )

        # Ensure CSE teacher has TeacherSubjectAssignment for CSE-301 / Class A
        cse_teacher_profile = TeacherProfile.objects.filter(employee_id="TCH-CSE-01").first()
        cse_class = ClassGroup.objects.filter(department=cse_dept, section="A").first()
        if cse_teacher_profile and cse_subject and cse_class:
            TeacherSubjectAssignment.objects.get_or_create(
                teacher=cse_teacher_profile,
                subject=cse_subject,
                class_group=cse_class,
                defaults={"is_active": True},
            )

    def _seed_p3_academic_and_comms(self, dept_map):
        cse_dept = dept_map.get("CSE")
        if cse_dept is None:
            return

        admin_user = User.objects.filter(login_id="ADMIN001").first()
        principal_user = User.objects.filter(login_id="PRIN001").first()
        hod_cse = User.objects.filter(login_id="HOD-CSE").first()
        cse_teacher_user = User.objects.filter(login_id="TCH-CSE-01").first()
        cse_teacher = TeacherProfile.objects.filter(employee_id="TCH-CSE-01").first()
        cse_student_user = User.objects.filter(login_id="23L31A0501").first()
        cse_class = ClassGroup.objects.filter(department=cse_dept, section="A").first()
        cse_subject = Subject.objects.filter(code="CSE-301").first()
        cse_lab = Subject.objects.filter(code="CSE-302").first()

        # 1. PeriodSlots
        period_defs = [
            (1, time(9, 0), time(9, 50), "Period 1"),
            (2, time(9, 50), time(10, 40), "Period 2"),
            (3, time(10, 50), time(11, 40), "Period 3"),
            (4, time(11, 40), time(12, 30), "Period 4"),
            (5, time(13, 30), time(14, 20), "Period 5"),
            (6, time(14, 20), time(15, 10), "Period 6"),
        ]
        slots = {}
        for num, start_t, end_t, label in period_defs:
            slot, _ = PeriodSlot.objects.get_or_create(
                period_number=num,
                defaults={"start_time": start_t, "end_time": end_t, "label": label},
            )
            slots[num] = slot

        # 2. RoomLabs
        room_301, _ = RoomLab.objects.get_or_create(
            code="CSE-R301",
            defaults={
                "name": "CSE Lecture Hall 301",
                "room_type": RoomLab.RoomType.CLASSROOM,
                "capacity": 65,
                "department": cse_dept,
            },
        )
        lab_101, _ = RoomLab.objects.get_or_create(
            code="CSE-LAB1",
            defaults={
                "name": "CSE Programming Lab 1",
                "room_type": RoomLab.RoomType.LAB,
                "capacity": 60,
                "department": cse_dept,
            },
        )

        # 3. Sample TimetableVersion + Entries
        if cse_class and cse_teacher and cse_subject:
            tt_ver, _ = TimetableVersion.objects.get_or_create(
                class_group=cse_class,
                version_number=1,
                defaults={
                    "department": cse_dept,
                    "status": TimetableVersion.Status.PUBLISHED,
                    "published_at": timezone.now(),
                    "created_by": hod_cse or admin_user,
                },
            )
            TimetableEntry.objects.get_or_create(
                version=tt_ver,
                day_of_week=0,
                period_slot=slots[1],
                defaults={
                    "subject": cse_subject,
                    "teacher": cse_teacher,
                    "room_lab": room_301,
                },
            )
            if cse_lab:
                TimetableEntry.objects.get_or_create(
                    version=tt_ver,
                    day_of_week=2,
                    period_slot=slots[5],
                    defaults={
                        "subject": cse_lab,
                        "teacher": cse_teacher,
                        "room_lab": lab_101,
                    },
                )

        # 4. CalendarEvents (deduplicate by title so re-runs on later days do not duplicate)
        today = timezone.localdate()
        for ev_title in (
            "Academic Semester 1 Commencement",
            "Mid-1 Internal Examinations",
            "CSE Coding Hackathon",
        ):
            dupes = list(CalendarEvent.objects.filter(title=ev_title).order_by("id"))
            if len(dupes) > 1:
                CalendarEvent.objects.filter(id__in=[d.id for d in dupes[1:]]).delete()

        CalendarEvent.objects.get_or_create(
            title="Academic Semester 1 Commencement",
            defaults={
                "start_date": today - timedelta(days=14),
                "description": "Classes begin for 2026-27 Semester 1.",
                "event_type": CalendarEvent.EventType.SEMESTER_DATE,
                "end_date": today - timedelta(days=14),
                "scope": CalendarEvent.Scope.COLLEGE,
                "created_by": principal_user or admin_user,
            },
        )
        CalendarEvent.objects.get_or_create(
            title="Mid-1 Internal Examinations",
            defaults={
                "start_date": today + timedelta(days=20),
                "description": "Mid-semester internal assessments for all B.Tech years.",
                "event_type": CalendarEvent.EventType.INTERNAL_EXAM,
                "end_date": today + timedelta(days=25),
                "scope": CalendarEvent.Scope.COLLEGE,
                "created_by": principal_user or admin_user,
            },
        )
        CalendarEvent.objects.get_or_create(
            title="CSE Coding Hackathon",
            defaults={
                "start_date": today + timedelta(days=10),
                "description": "Departmental 24-hour coding hackathon.",
                "event_type": CalendarEvent.EventType.EVENT,
                "end_date": today + timedelta(days=11),
                "scope": CalendarEvent.Scope.DEPARTMENT,
                "department": cse_dept,
                "created_by": hod_cse or admin_user,
            },
        )

        # 5. Announcements
        Announcement.objects.get_or_create(
            title="Welcome to Vignan Mastery 2.0",
            defaults={
                "body": "All students and faculty can now access timetables, academic calendar, materials, and exams in one portal.",
                "category": Announcement.Category.COLLEGE,
                "target_scope": Announcement.TargetScope.ALL,
                "status": Announcement.Status.PUBLISHED,
                "created_by": principal_user or admin_user,
            },
        )
        Announcement.objects.get_or_create(
            title="CSE Mid-1 Syllabus & Lab Schedule",
            defaults={
                "body": "CSE-301 and CSE-302 mid-term syllabus has been finalized. Check the calendar for dates.",
                "category": Announcement.Category.DEPARTMENT,
                "target_scope": Announcement.TargetScope.DEPARTMENT,
                "target_department": cse_dept,
                "status": Announcement.Status.PUBLISHED,
                "created_by": hod_cse or admin_user,
            },
        )
        if cse_class:
            Announcement.objects.get_or_create(
                title="III CSE-A Lab Record Submission",
                defaults={
                    "body": "Please bring your completed lab observation records to Wednesday Period 5.",
                    "category": Announcement.Category.CLASS,
                    "target_scope": Announcement.TargetScope.CLASS_GROUP,
                    "target_class_group": cse_class,
                    "status": Announcement.Status.PUBLISHED,
                    "created_by": cse_teacher_user or hod_cse,
                },
            )

        # 6. FeedbackEntries (identified + anonymous)
        if cse_student_user and not FeedbackEntry.objects.filter(
            description="Well-structured problem solving sessions in CSE-301."
        ).exists():
            FeedbackEntry.objects.create(
                category=FeedbackEntry.Category.SUBJECT,
                rating=5,
                description="Well-structured problem solving sessions in CSE-301.",
                is_anonymous=False,
                student=cse_student_user,
                department=cse_dept,
                target_subject=cse_subject,
                target_teacher=cse_teacher,
            )
        if not FeedbackEntry.objects.filter(
            description="Requesting extended evening access to CSE Programming Lab 1."
        ).exists():
            FeedbackEntry.objects.create(
                category=FeedbackEntry.Category.ANON_SUGGESTION,
                rating=4,
                description="Requesting extended evening access to CSE Programming Lab 1.",
                is_anonymous=True,
                student=None,
                department=cse_dept,
            )

        # 7. Notifications
        if cse_student_user:
            Notification.objects.get_or_create(
                recipient=cse_student_user,
                title="Timetable Published for III B.Tech CSE - A",
                defaults={
                    "body": "Version 1 of your class timetable is now live.",
                    "link": "/portal/student/timetable",
                    "is_read": False,
                },
            )
            Notification.objects.get_or_create(
                recipient=cse_student_user,
                title="Welcome to Vignan Mastery 2.0",
                defaults={
                    "body": "Explore your announcements, calendar, and coding exams.",
                    "link": "/portal/student/announcements",
                    "is_read": True,
                },
            )

        # 8. StudyMaterials
        if cse_subject and not StudyMaterial.objects.filter(
            title="Unit 1: Asymptotic Analysis & Divide and Conquer",
            subject=cse_subject,
        ).exists():
            sample_bytes = b"%PDF-1.4\n% Sample Study Material for CSE-301\n"
            mat = StudyMaterial(
                title="Unit 1: Asymptotic Analysis & Divide and Conquer",
                description="Lecture notes covering Big-O, Master Theorem, Merge Sort, and Binary Search.",
                subject=cse_subject,
                file_size=len(sample_bytes),
                mime_type="application/pdf",
                status=StudyMaterial.Status.PUBLISHED,
                uploaded_by=cse_teacher_user or hod_cse or admin_user,
                published_at=timezone.now(),
            )
            mat.file.save("cse301_unit1_notes.pdf", ContentFile(sample_bytes), save=True)
            if cse_class:
                mat.class_groups.add(cse_class)
