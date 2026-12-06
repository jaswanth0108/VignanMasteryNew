# Vignan Mastery 2.0 — Live Demo Script (All 5 Roles, P1–P5)

This walkthrough demonstrates Vignan Mastery 2.0 end-to-end across all five institutional roles using the seeded credentials from [DEMO_LOGINS.md](file:///c:/Users/Jaswanth%20N.V.S/OneDrive/Desktop/NEW/docs/DEMO_LOGINS.md).

## Pre-Demo Setup
1. Start backend & seed demo data:
   ```bash
   cd backend
   USE_SQLITE=true python manage.py migrate
   USE_SQLITE=true python manage.py seed_demo
   USE_SQLITE=true python manage.py runserver 8000
   ```
2. Start frontend:
   ```bash
   cd frontend
   npm run dev
   ```
3. Open `http://localhost:3000/login`. Confirm the **Demo Environment Banner** is visible (`DEMO_MODE=true`).
4. **Demo Password for all accounts**: `Demo@1234`

---

## Act 1 — Admin (`ADMIN001`) · P1, P4, P5
1. **Login**: Select role **Admin**, enter College Code `ADMIN001` and password `Demo@1234`. Lands on `/portal/admin`.
2. **Institutional Setup (P1)**:
   - Open `/portal/admin/academics` to show the 11 seeded departments, batches, subjects, and class groups.
   - Open `/portal/admin/users` to show user management, account status, and password recovery approvals.
   - Open `/portal/admin/import` to show the Excel (`.xlsx`) student roster import wizard.
3. **Operations & Governance (P4)**:
   - Open `/portal/admin/timetable` and `/portal/admin/calendar` to show master timetable and academic calendar management.
   - Open `/portal/admin/feedback` to review institutional feedback (highlighting that anonymous submissions show no student identity).
   - Open `/portal/admin/audit` to show `AuditLog` entries (including the `LOGIN_SUCCESS` event just recorded).
4. **System Health & Backup Snapshot (P5)**:
   - Open `/portal/admin/system` to view detailed system health (`/api/institution/health/detailed/`) and trigger an audit-logged backup snapshot (`/api/institution/backup/trigger/`).
5. **Logout**.

---

## Act 2 — Principal (`PRIN001`) · P1, P4
1. **Login**: Select role **Principal**, enter Employee ID `PRIN001` and password `Demo@1234`. Lands on `/portal/principal`.
2. **Institution-Wide Oversight (P1 / P4)**:
   - Review institution-wide KPIs on `/portal/principal`.
   - Open `/portal/principal/departments` to compare department metrics across all 11 departments.
   - Open `/portal/principal/reports` to view institution-wide exam analytics and download PDF/XLSX reports.
   - Open `/portal/principal/feedback` and `/portal/principal/announcements` to show read-only oversight and institutional announcements.
3. **Logout**.

---

## Act 3 — HOD (`HOD-CSE`) · P1, P4
1. **Login**: Select role **HOD**, enter Employee ID `HOD-CSE` and password `Demo@1234`. Lands on `/portal/hod`.
2. **Department-Scoped Management (P1 / P4)**:
   - Show that `/portal/hod/students` and `/portal/hod/teachers` are strictly scoped to the **CSE** department.
   - Open `/portal/hod/timetable` to show CSE timetable management and conflict-free scheduling.
   - Open `/portal/hod/reports` to show CSE exam analytics and student report cards.
   - Open `/portal/hod/feedback` to show CSE-scoped feedback.
3. **Logout**.

---

## Act 4 — Teacher (`TCH-CSE-01`) · P2, P3, P4, P5
1. **Login**: Select role **Teacher**, enter Employee ID `TCH-CSE-01` and password `Demo@1234`. Lands on `/portal/teacher`.
2. **Question Bank & Document Import (P2 / P5)**:
   - Open `/portal/teacher/questionbank` to browse MCQ (single/multi) and Coding questions (with public & hidden test cases).
   - Open `/portal/teacher/questionbank/import` to demonstrate uploading a `.docx` or `.pdf` file, inspecting staged `pending_review` items, and approving selected questions into the Question Bank.
3. **Exams & Analytics (P2 / P3 / P4)**:
   - Open `/portal/teacher/exams` to show Combined, Contest, and Lab exams (including `.seb` config download for SEB-enabled exams).
   - Open `/portal/teacher/exams/[id]/report` or `/portal/teacher/reports` to view class exam analytics and export PDF/XLSX reports.
4. **Materials & Timetable (P4)**:
   - Open `/portal/teacher/materials` to show study material uploads (25 MB / extension / MIME validated) and `/portal/teacher/timetable` for assigned class schedule.
5. **Logout**.

---

## Act 5 — Student (`23L31A0501`) · P1, P2, P3, P4, P5
1. **Login**: Select role **Student**, enter Registration No `23L31A0501` and password `Demo@1234`. Lands on `/portal/student`.
2. **Portal & Attendance (P4 / P5)**:
   - Open `/portal/student/timetable` and `/portal/student/calendar` to view class schedule and academic events.
   - Open `/portal/student/materials` to download course materials.
   - Open `/portal/student/attendance` to show subject-wise attendance in **Demo Mode** (`ATTENDANCE_PROVIDER=demo`) with the refresh cooldown indicator.
   - Open `/portal/student/feedback` to submit an anonymous suggestion/complaint (verified `student_id IS NULL` in DB).
3. **Practice Compiler (P3)**:
   - Open `/portal/student/compiler`, select Python/C/C++/Java, enter sample stdin, and run code via `/api/judge/practice/run/`.
4. **Proctored Exam & Contests (P2 / P3)**:
   - Open `/portal/student/exams`, launch a non-SEB exam (`/portal/student/exams/[id]/take`), complete the desktop pre-check and fullscreen gate, answer an MCQ and coding question (observing autosave), and point out that hidden test cases are never returned to the browser.
   - Open `/portal/student/contests` to view active coding contests and `/portal/student/results` to view released exam results and download the Student Report Card PDF.
