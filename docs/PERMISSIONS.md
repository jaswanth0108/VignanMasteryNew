# VIGNAN MASTERY 2.0 — Role-Based Access Control (RBAC) & Permissions Specification

**Institution:** Vignan Institute of Information Technology (Autonomous)  
**Scope:** Backend API, Queryset Scoping, Portal Navigation, Exam Security, and Audit Controls  

---

## 1. Security & Authorization Principles

1. **Default-Deny Policy:** Every endpoint, object, and action is denied unless explicitly permitted by the central backend policy module.
2. **Backend-Enforced Only (Never UI-Only):** Hiding buttons, routes, or tabs in the Next.js frontend is a UX convenience only. Every REST API view, action, and serializer enforces role and object-level permissions on the server.
3. **Scoped Querysets:** Every database query is filtered by the caller's `role + department + assigned class/subject + ownership` before pagination, serialization, or export.
4. **Least Privilege & Anti-Leakage:** Out-of-scope resources (e.g., another student's exam attempt, another department's internal report, hidden test cases) return `403 Forbidden` or `404 Not Found` without leaking existence or sensitive fields.
5. **Automated CI Verification:** An automated `role × endpoint` permission test matrix runs in CI on every pull request, asserting both positive (`2xx`) and negative (`401`/`403`/`404`) outcomes for all 5 roles.

---

## 2. Roles & Authentication Identifiers

VIGNAN MASTERY 2.0 defines **five (5) mutually exclusive primary roles**.

| Role | Login Identifier | Password | Cardinality / Scope | Portal Prefix | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Student** | Registration Number + Password | Yes | Own records & enrolled classes/batches | `/student/*` | Identity fields (Reg No, Name, Dept, Year/Section) are Admin-only. |
| **Teacher** | Employee ID + Password | Yes | Assigned classes, subjects, & exams | `/teacher/*` | Cannot access unassigned classes or other teachers' accounts. |
| **HOD** | Employee ID + Password | Yes | **One per department** (11 departments) | `/hod/*` | Full academic & operational oversight within own department only. |
| **Principal** | Employee ID + Password | Yes | **All 11 departments** | `/principal/*` | Institution-wide read/monitoring, timetable conflict oversight, college announcements. |
| **Admin** | College Code + Password | Yes | **System-wide** | `/admin/*` | **Demo:** one shared Admin account. **Production:** must use individual named operator accounts with MFA/audit attribution. |

### 2.1 Supported Departments (11)
Department-scoped roles (`HOD`, and department-filtered views for `Teacher`/`Student`) operate across the 11 institutional departments:
`CSE`, `CSE-AI`, `CSE-DS`, `AIDS`, `ECE`, `ECM`, `EEE`, `CE`, `MECH`, `CSE-CS`, `IT`.

### 2.2 Authentication & Session Controls
- **Password Security:** Salted cryptographic hashing (Argon2/PBKDF2 via Django auth), self-service password change, forgot/reset password flow, and Admin-assisted account recovery.
- **Session Management:** Server-tracked sessions with configurable expiry, explicit logout, and **duplicate session detection** (critical during active exams to prevent concurrent logins).
- **Account Lifecycle & Throttling:** Admin can activate/deactivate accounts; all login attempts (success/failure, IP, user-agent, identifier) are logged in `audit`; brute-force rate limiting applies to login, password reset, and compiler endpoints.

---

## 3. Enforcement Architecture

### 3.1 Central Policy Module
All authorization rules live in **one central policy module**:
- **Primary Module:** `backend/accounts/permissions.py` (with shared policy helpers/constants in `backend/core/policy.py` if needed, re-exported through `accounts/permissions.py`).
- **No Ad-Hoc Checks:** Views and ViewSets must not scatter inline `if request.user.role == ...` checks across business logic. Instead, every ViewSet declares:
  1. **Endpoint Permission Class(es)** from `backend/accounts/permissions.py` (e.g., `IsAdmin`, `IsHODOrAdmin`, `HasRolePermission`, `IsAssignedTeacherOrHOD`).
  2. **Centralized Queryset Scoper** (`scope_queryset(user, queryset, resource_type)`) applying `role + department + assigned class/subject + ownership`.
  3. **Field-Level Serializer Filtering** (e.g., stripping `hidden_test_cases` for `Student`, stripping `student_id` on anonymous feedback).

### 3.2 Domain App Coverage (15 Django Apps)
The central policy module governs endpoints and querysets across all **15 Django domain apps**:

| # | Django App | Primary Governed Resources |
| :--- | :--- | :--- |
| 1 | `accounts` | Users, roles, sessions, password resets, profile edit permissions, central RBAC policy |
| 2 | `institution` | College config, 11 departments, HOD assignments, academic years/semesters |
| 3 | `academics` | Courses, sections, classes, batches, subjects, teacher-subject-class allocations |
| 4 | `timetable` | Class/lab schedules, room/faculty conflict detection, publish/version history |
| 5 | `calendar` | Academic calendar events (college-wide and department-level) |
| 6 | `exams` | Exams, contests, lab evaluations, attempts, autosave, violations, results, leaderboards |
| 7 | `questionbank` | Coding problems, single/multi MCQs, sample vs. hidden test cases |
| 8 | `judge` | Judge0 integration, Practice Compiler vs. Exam Compiler policies, submission queues |
| 9 | `reports` | Student report cards, class/exam/contest/violation analytics, PDF & Excel exports |
| 10 | `feedback` | 7-category feedback, true anonymous feedback (`student_id = NULL`), access logs |
| 11 | `notifications` | In-app bell, unread/history, announcements, SMTP/Mailpit email delivery tracking |
| 12 | `materials` | Study material uploads, subject categorization, class assignments, downloads |
| 13 | `attendance` | `AttendanceProvider` (`DemoAttendanceProvider` / `PlaywrightAttendanceProvider`), student attendance views |
| 14 | `audit` | Immutable security, login, permission-denial, anonymous-feedback-access, and attendance-access logs |
| 15 | `imports` | Student Excel Import wizard, Question Bank Word/PDF (+ optional OCR) import staging |

### 3.3 Automated Permission Test Matrix in CI
- Every API endpoint registered in `backend/` must have corresponding test cases in the CI RBAC matrix (`role × endpoint`).
- Matrix dimensions:
  - **5 Roles:** `Student`, `Teacher`, `HOD`, `Principal`, `Admin` (+ unauthenticated `Anonymous`).
  - **Scope Variants:** Own vs. other user, own department vs. other department, assigned class/subject vs. unassigned class/subject, approved vs. unapproved result.
- CI fails if any endpoint lacks a permission class or fails any matrix assertion.

---

## 4. Detailed Role Scopes

### 4.1 Student
- **Allowed (Own Records & Enrolled Scope Only):**
  - View own profile; edit **permitted non-identity fields only** (e.g., phone, bio/preferences). Identity fields (Registration Number, legal name, department, year, section, batch) are **Admin-only**.
  - View own attendance (verified against logged-in Registration Number).
  - View and download **approved** exam results and PDF report cards only.
  - View own class/batch timetable and academic calendar.
  - View and attempt eligible exams and contests; use Practice Compiler under practice rate limits.
  - View/download study materials assigned to own classes/subjects.
  - View targeted announcements (college, own department, own class) and notifications.
  - Submit feedback (identified or anonymous) and view own non-anonymous feedback submissions.
- **Strictly Denied:**
  - **NEVER** view hidden test case inputs or expected outputs.
  - **NEVER** view unapproved/draft exam results, other students' attempts/reports, or violation logs of others.
  - **NEVER** access Question Bank authoring, Excel/Word/PDF imports, or system/audit logs.

### 4.2 Teacher
- **Allowed (Assigned Classes, Subjects, Students, & Exams Only):**
  - View students enrolled in assigned classes/subjects.
  - Run Student Excel Import **only into permitted/assigned classes** (validated at preview & confirm steps).
  - Author/edit/review Question Bank items (including hidden test cases) and Word/PDF imports for assigned subjects (teacher must review/edit imported questions; never auto-published).
  - Create, configure, publish, evaluate (including manual/viva/practical lab marks), and review violations/results for exams/contests in assigned classes/subjects.
  - Upload/manage study materials for assigned subjects/classes.
  - View own timetable, academic calendar, announcements, and non-anonymous/non-confidential class feedback (where permitted).
  - View & export reports for assigned classes, subjects, and exams.
- **Strictly Denied:**
  - **NEVER** touch other teachers' accounts, unassigned classes, or other departments' exams/students.
  - **NEVER** view student-identifying confidential feedback.
  - **NEVER** modify institution-wide academic structure, HOD assignments, or system config.

### 4.3 HOD (Head of Department)
- **Allowed (Own Department Only — 1 of 11 Departments):**
  - View/manage department students, teachers, and teacher-subject-class allocations.
  - View/manage department timetable and resolve department-level schedule conflicts.
  - Create/review/approve department exams, Question Bank items (including hidden tests), and publish/review department results.
  - View department attendance overview (aggregated and student-level within own department).
  - View department feedback, **including anonymous feedback** (with mandatory audit logging).
  - Publish department-scoped announcements and manage department calendar events.
  - View & export all department-level reports (PDF/Excel).
- **Strictly Denied:**
  - **NEVER** access or modify data belonging to any of the other 10 departments.
  - **NEVER** modify college-wide settings, other departments' HOD assignments, or system-wide audit/health configs.

### 4.4 Principal
- **Allowed (All 11 Departments — Read/Monitor + Selected College-Wide Actions):**
  - Read and monitor all departments (students, teachers, academics, attendance overviews, exams, contests, results, violations).
  - Manage and monitor all timetables and institution-wide timetable conflicts.
  - Publish college-wide announcements and view all academic calendars.
  - View all feedback across departments (anonymous feedback access is audit-logged).
  - View and export all institution-wide and department-level reports (PDF/Excel).
- **Strictly Denied:**
  - **NEVER** alter system-level security/RBAC policies, infrastructure/Judge0 config, or perform Admin user-provisioning/HOD assignment unless explicitly delegated (reserved for Admin).
  - **NEVER** modify raw exam answers or tamper with audit logs.

### 4.5 Admin
- **Allowed (Full Central Management):**
  - Full user lifecycle management (create/edit/activate/deactivate Students, Teachers, HODs, Principals, Admins; password/account recovery).
  - Manage departments (11), HOD assignments, and full academic structure (years, semesters, courses, sections, classes, batches, subjects, allocations).
  - Full Excel Student Import across any department/class.
  - Full timetable, calendar, announcement, study material, and exam/contest oversight (including Question Bank & hidden tests).
  - Feedback management & moderation (anonymous feedback access is still audit-logged; `student_id` remains `NULL`).
  - View/manage RBAC permission configurations, immutable audit logs, backup/health monitoring, compiler queue monitoring, and system/feature flags (`ENABLE_OCR`, `AttendanceProvider`, leaderboard settings).
- **Operational Rule:** Demo uses one shared Admin account; production **must** provision individual operator accounts so every Admin action in `audit` attributes to a specific human operator.

---

## 5. Comprehensive `Role × Resource / Action` Matrix

**Legend:**
- `Allow (All)` — Full access across all departments/records.
- `Allow (Dept)` — Scoped to own department only.
- `Allow (Assigned)` — Scoped to assigned classes, subjects, or authored exams.
- `Allow (Own)` — Scoped strictly to own user record / enrolled classes.
- `Read (...)` — Read-only within the indicated scope.
- `Deny` — Blocked with `403 Forbidden` (or `404` for anti-enumeration).

### 5.1 Core, Institution & Imports

| Module / Resource | Action | Student | Teacher | HOD | Principal | Admin |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Auth (`accounts`)** | Login / Logout / Refresh / Change Password | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) |
| | Forgot / Reset Password / Account Recovery | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) | Allow (All) |
| **Users (`accounts`)** | View own profile | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) |
| | Edit non-identity profile fields | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) | Allow (All) |
| | Edit identity fields (Reg No, Emp ID, Dept, Role) | Deny | Deny | Deny | Deny | Allow (All) |
| | Create / Activate / Deactivate users | Deny | Deny | Read (Dept) | Read (All) | Allow (All) |
| **Departments & Academic Structure (`institution`, `academics`)** | View departments, courses, subjects, batches | Read (Own) | Read (Assigned) | Read (Dept) | Read (All) | Allow (All) |
| | Create / Edit departments & assign HODs | Deny | Deny | Deny | Deny | Allow (All) |
| | Manage classes, subjects & teacher allocations | Deny | Deny | Allow (Dept) | Read (All) | Allow (All) |
| **Student Excel Import (`imports`)** | Upload, map, validate, preview, correct, confirm | Deny | Allow (Assigned classes only) | Allow (Dept) | Deny | Allow (All) |
| | Download import error report | Deny | Allow (Own imports) | Allow (Dept) | Deny | Allow (All) |

### 5.2 Question Bank, Practice Compiler & Exams

| Module / Resource | Action | Student | Teacher | HOD | Principal | Admin |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Question Bank (`questionbank`)** | Create / Edit / Tag MCQ & Coding questions | Deny | Allow (Assigned) | Allow (Dept) | Read (All) | Allow (All) |
| | View / Author **Hidden Test Cases** | **Deny (NEVER)** | Allow (Assigned) | Allow (Dept) | Read (All) | Allow (All) |
| **Word/PDF Import (`imports`)** | Import Word/PDF (+ optional OCR) & review/edit | Deny | Allow (Assigned) | Allow (Dept) | Deny | Allow (All) |
| **Practice Compiler (`judge`)** | Run code (C, C++, Java, Python) under practice policy | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) |
| | Configure compiler policies / view Judge0 queue | Deny | Deny | Deny | Read (All) | Allow (All) |
| **Exams & Contests (`exams`)** | Create / Configure / Publish exam or contest | Deny | Allow (Assigned) | Allow (Dept) | Read (All) | Allow (All) |
| | Take eligible exam / autosave / submit attempt | Allow (Own) | Deny | Deny | Deny | Deny |
| | Trigger Celery evaluation / Enter Lab & Viva marks | Deny | Allow (Assigned) | Allow (Dept) | Read (All) | Allow (All) |
| | View proctoring / violation logs (fullscreen, tab, etc.) | Deny | Allow (Assigned) | Allow (Dept) | Read (All) | Allow (All) |
| | View exam results | Read (Own, **Approved only**) | Allow (Assigned) | Allow (Dept) | Read (All) | Allow (All) |
| | Approve / Publish official results | Deny | Allow (Assigned) | Allow (Dept) | Read (All) | Allow (All) |
| | View configurable leaderboard | Read (Eligible) | Read (Assigned) | Read (Dept) | Read (All) | Allow (All) |

### 5.3 Academic Operations, Feedback, Attendance & Reporting

| Module / Resource | Action | Student | Teacher | HOD | Principal | Admin |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Timetable (`timetable`)** | View daily/weekly timetable | Read (Own) | Read (Assigned) | Allow (Dept) | Allow (All) | Allow (All) |
| | Create / Publish / Conflict check / Version history | Deny | Read (Assigned) | Allow (Dept) | Allow (All) | Allow (All) |
| **Academic Calendar (`calendar`)** | View calendar events | Read (Own/Dept/College) | Read (All) | Allow (Dept) | Read (All) | Allow (All) |
| | Create / Edit college-wide calendar events | Deny | Deny | Deny | Read (All) | Allow (All) |
| **Announcements (`notifications`)** | View targeted announcements | Read (Targeted) | Read (Targeted) | Read (Dept/College) | Read (All) | Allow (All) |
| | Publish college-wide announcements | Deny | Deny | Deny | Allow (All) | Allow (All) |
| | Publish department/class announcements | Deny | Allow (Assigned) | Allow (Dept) | Allow (All) | Allow (All) |
| **Study Materials (`materials`)** | View / Download assigned subject materials | Read (Own classes) | Allow (Assigned) | Allow (Dept) | Read (All) | Allow (All) |
| | Upload / Categorize / Assign materials | Deny | Allow (Assigned) | Allow (Dept) | Deny | Allow (All) |
| **Feedback (`feedback`)** | Submit feedback (7 categories, optional anonymous) | Allow (Own) | Deny | Deny | Deny | Deny |
| | View regular (non-anonymous) feedback | Read (Own) | Read (Non-identifying class only) | Read (Dept) | Read (All) | Allow (All) |
| | View **Anonymous Feedback** (`student_id = NULL`) | Deny | **Deny** | Read (Dept, **Audit-logged**) | Read (All, **Audit-logged**) | Allow (All, **Audit-logged**) |
| | View feedback access logs | Deny | Deny | Deny | Read (All) | Allow (All) |
| **Notifications (`notifications`)** | View in-app bell, unread & delivery history | Allow (Own) | Allow (Own) | Allow (Own) | Allow (Own) | Allow (All) |
| **Attendance (`attendance`)** | View individual attendance | Read (Own, **Verified & Logged**) | Read (Assigned) | Read (Dept) | Read (All) | Allow (All) |
| | View department attendance overview | Deny | Deny | Read (Dept) | Read (All) | Allow (All) |
| | Configure `AttendanceProvider` / sync jobs | Deny | Deny | Deny | Read (All) | Allow (All) |
| **Reports (`reports`)** | Download Student PDF Report Card | Read (Own, **Approved only**) | Read (Assigned) | Read (Dept) | Read (All) | Allow (All) |
| | View & Export PDF/Excel (Exam, Contest, Class, Violation) | Deny | Allow (Assigned) | Allow (Dept) | Allow (All) | Allow (All) |
| **Audit & System (`audit`, `institution`)** | View immutable Audit Logs | Deny | Deny | Deny | Read (All) | Allow (All) |
| | System Health, Backups, Feature Flags, RBAC Config | Deny | Deny | Deny | Read (Health only) | Allow (All) |

---

## 6. Special Security Rules & Invariants

### 6.1 Hidden Test Cases (`questionbank`, `exams`, `judge`)
- **Authoring & Review:** Only `Teacher` (assigned subjects), `HOD` (own department), `Principal` (read-only), and `Admin` can view or manage hidden test case inputs and expected outputs.
- **Zero Client Exposure:** Student-facing serializers (`ExamQuestionStudentSerializer`, `SubmissionResultStudentSerializer`, etc.) **must never** include hidden test inputs, expected outputs, or raw stderr/diff containing hidden test data. Students receive only pass/fail status, execution time, memory, and public/sample test feedback.
- **Execution Isolation:** All student code runs in the separate **Judge0** Docker stack (`infra/judge/`), never on the Django app server. Practice Compiler and Exam Compiler enforce separate rate limits, queues, and permission policies.

### 6.2 True Anonymous Feedback (`feedback`, `audit`)
- **No Identity Storage:** When a student submits anonymous feedback, the backend **must not store `student_id`** (column is `NULL` in PostgreSQL, not encrypted or masked).
- **Access Control:** `Teacher` accounts cannot access student-identifying confidential feedback. Only `HOD` (own department), `Principal`, and `Admin` may view anonymous feedback.
- **Mandatory Audit Trail:** Every read or export of anonymous feedback writes an immutable record to `audit` (`actor_id`, `role`, `timestamp`, `ip_address`, `department`, `record_count`).

### 6.3 Attendance Verification & Logging (`attendance`, `audit`)
- **Provider Abstraction:** Attendance is read-only behind `AttendanceProvider` (`DemoAttendanceProvider` enabled by default; `PlaywrightAttendanceProvider` disabled by default behind feature flag until written permission from tracker owner).
- **Ownership Check:** Every student attendance request verifies that the target Registration Number matches `request.user.registration_number`.
- **Access Logging:** Every attendance fetch/view event is logged in `audit`.

### 6.4 Report Downloads & Result Approval (`reports`, `exams`)
- **Role-Authorized Exports:** Every PDF (`WeasyPrint`/`ReportLab`) and Excel (`openpyxl`) download endpoint checks role and scope before generating or streaming the file.
- **Approved Results Only for Students:** Students can view and download report cards **only** when the exam/result status is `APPROVED` (published). Draft, pending-evaluation, or unapproved results return `403 Forbidden` / `404 Not Found` to students.
