# VIGNAN MASTERY 2.0 — Delivery Roadmap

This document defines the phased delivery plan (**P0** through **P6**) for **VIGNAN MASTERY 2.0**, the unified College ERP and Online Examination Platform for **Vignan Institute of Information Technology (Autonomous)**.

It aligns with [ARCHITECTURE.md](file:///c:/Users/Jaswanth%20N.V.S/OneDrive/Desktop/NEW/docs/ARCHITECTURE.md), [DATA_MODEL.md](file:///c:/Users/Jaswanth%20N.V.S/OneDrive/Desktop/NEW/docs/DATA_MODEL.md), [PERMISSIONS.md](file:///c:/Users/Jaswanth%20N.V.S/OneDrive/Desktop/NEW/docs/PERMISSIONS.md), and [OPEN_DECISIONS.md](file:///c:/Users/Jaswanth%20N.V.S/OneDrive/Desktop/NEW/docs/OPEN_DECISIONS.md).

---

## 1. Mandatory Process Rules

Every implementation phase MUST follow these non-negotiable governance rules:

1. **One Phase at a Time**: Work strictly on the currently active phase (`P0` → `P1` → `P2` → `P3` → `P4` → `P5` → `P6`). Do not begin deliverables from a later phase until the current phase is approved.
2. **Run All Tests at the End of Each Phase**: Before declaring a phase ready, run the full relevant test suite (linters, unit/integration tests, RBAC permission matrix, and E2E/load tests where applicable).
3. **Honest Status Reporting**: Report exact pass/fail results from observed command output and provide an explicit breakdown of **Complete** vs. **Stubbed / Deferred** items. Never claim a feature is verified or complete if it is mocked, stubbed, or untested.
4. **Stop for User Approval**: At the end of each phase, present the Phase Exit Report (deliverables checklist, test results, complete vs. stubbed table, known gaps) and **stop** for explicit user approval before starting the next phase.

---

## 2. Reference Baseline

- **Backend Apps (15 Django apps)**: `accounts`, `institution`, `academics`, `timetable`, `calendar`, `exams`, `questionbank`, `judge`, `reports`, `feedback`, `notifications`, `materials`, `attendance`, `audit`, `imports`.
- **Roles & Login Identifiers (5 roles)**:
  - `Student`: Registration Number + Password
  - `Teacher`: Employee ID + Password
  - `HOD`: Employee ID + Password (one per department)
  - `Principal`: Employee ID + Password (all departments)
  - `Admin`: College Code + Password (shared demo account; individual operator accounts required for production)
- **Departments (11)**: `CSE`, `CSE-AI`, `CSE-DS`, `AIDS`, `ECE`, `ECM`, `EEE`, `CE`, `MECH`, `CSE-CS`, `IT`.

---

## 3. Phase-by-Phase Delivery Plan

### Phase 0 (P0): Foundations

**Goal**: Establish the monorepo, containerized local/CI environments, design system tokens, and base Django domain skeleton so all subsequent phases build on a reproducible baseline.

#### Deliverables
- **Monorepo Layout**:
  - `/frontend` — Next.js (App Router), React, TypeScript, Tailwind CSS + shadcn/ui
  - `/backend` — Python, Django, Django REST Framework, Celery
  - `/infra` — Dockerfiles, Nginx/reverse-proxy configs (if needed), separable Judge0 stack (`infra/judge/`)
  - `/docs` — Architecture, Data Model, Permissions, Roadmap, Open Decisions
- **Docker Compose**:
  - App stack (`docker-compose.yml`): PostgreSQL, Redis, Django API, Celery worker/beat, Next.js frontend, Mailpit (dev SMTP).
  - Separable Judge0 stack (`docker-compose.judge.yml` / `infra/judge/`): Isolated network/containers for Judge0 Community Edition so student code never executes on the app server.
- **Configuration & Documentation**:
  - `.env.example` covering database, Redis, Django secret/debug, Judge0 URL/auth, SMTP, and feature flags (`ENABLE_OCR`, `ATTENDANCE_PROVIDER`, etc.).
  - `README.md` with local setup, Docker Compose commands, and test execution instructions.
- **CI Pipeline**:
  - Automated lint (frontend ESLint/TypeScript check, backend ruff/flake8) and test runner on push/PR.
- **Design System Tokens & Shell Chrome**:
  - White / Navy / Grey institutional palette.
  - Light mode shipped by default, with dark-mode-ready CSS/Tailwind tokens.
  - College logo placeholder slot in header/auth/report templates.
  - Persistent `"DEMO DATA"` banner visible across portals when demo mode is active.
- **Base Django Domain Apps & Initial Models**:
  - All 15 domain apps (`accounts`, `institution`, `academics`, `timetable`, `calendar`, `exams`, `questionbank`, `judge`, `reports`, `feedback`, `notifications`, `materials`, `attendance`, `audit`, `imports`) registered with initial models and migrations.
- **Seed Script Skeleton**:
  - Idempotent Django management command skeleton (`seed_demo_data` or equivalent) ready to populate roles, departments, and sample records in later phases.

#### Exit Criteria
- `docker compose up` starts the app stack cleanly; Judge0 stack starts independently via its compose file.
- All 15 Django apps migrate cleanly against PostgreSQL with zero pending migrations.
- Frontend renders a base landing/health page with the White/Navy/Grey design tokens, college logo placeholder, and persistent `"DEMO DATA"` banner.
- CI workflow passes lint and baseline smoke tests.

#### Verification Gate
- Backend: `python manage.py check`, `python manage.py makemigrations --check --dry-run`, `pytest` (baseline smoke tests pass).
- Frontend: `npm run lint`, `npm run typecheck` (or `tsc --noEmit`), `npm run build` pass.
- Infra: `docker compose config` and Judge0 compose config validate without errors.

---

### Phase 1 (P1): Core Auth, RBAC, User & Academic Management

**Goal**: Deliver secure authentication for all 5 roles, centralized backend RBAC enforcement tested in CI, navigable shells for all 5 portals, Excel student import, and full academic structure management.

#### Deliverables
- **Authentication & Session Security (`accounts`)**:
  - Role-specific login identifiers (`Registration Number`, `Employee ID`, `College Code`) + strong password hashing (Argon2/PBKDF2).
  - Change password, forgot password, and reset password flows (via SMTP/Mailpit in dev), plus admin-assisted account recovery.
  - Sessions with configurable expiry, duplicate session detection, login attempt logging (success/failure/IP/UA), account activate/deactivate, and login/reset rate limiting.
- **Central RBAC Policy Module & CI Permission Matrix**:
  - Single central policy module (`backend/accounts/permissions.py` or `backend/core/policy.py`) enforcing `role + department + assigned class/subject + ownership` on every endpoint and queryset.
  - Automated `role x endpoint` permission test matrix running in CI, verifying both allow and deny cases across all 5 roles.
- **Role Shells & Navigation (5 Portals)**:
  - Dedicated layouts/sidebars/routes for Student, Teacher, HOD, Principal, and Admin portals, retaining the `"DEMO DATA"` banner and logo placeholder.
- **User Management**:
  - Admin CRUD for users, HOD assignment per department, role assignment, and account activation/deactivation.
- **Excel Student Import Wizard (`imports`)**:
  - Full 9-step workflow: `upload -> sheet -> map -> validate -> preview -> correct -> confirm -> summary -> error report` (with downloadable error report for rejected rows).
- **Academic Structure CRUD (`institution`, `academics`)**:
  - Manage the 11 departments (`CSE`, `CSE-AI`, `CSE-DS`, `AIDS`, `ECE`, `ECM`, `EEE`, `CE`, `MECH`, `CSE-CS`, `IT`), academic years, semesters, courses, sections, classes, batches, subjects, and faculty-to-subject/class assignments.
- **Audit Logs (`audit`)**:
  - Immutable audit trail for authentication events, user/role changes, academic structure edits, and student imports.

#### Exit Criteria
- All 5 roles can log in with their designated identifiers and are routed to their respective portal shells.
- Unauthorized cross-role or cross-department API calls return `403 Forbidden` (or `404` where scoped) in both manual checks and the automated CI matrix.
- An Admin or permitted Teacher can import a multi-row student `.xlsx` file through all 9 wizard steps and download an error report for invalid rows.
- All 11 departments and full academic hierarchy can be created, updated, and assigned.

#### Verification Gate
- CI `role x endpoint` permission matrix passes 100% of assertions.
- Unit + integration tests for auth flows, rate limiting, duplicate session detection, Excel import validation/correction, and academic CRUD pass.
- Frontend lint, typecheck, and build pass.

---

### Phase 2 (P2): Exam Engine & Practice Compiler

**Goal**: Deliver isolated code execution via Judge0, build the Practice Compiler first, validate a thin end-to-end Exam slice before widening, and then complete the full Exam Engine.

#### Deliverables (Ordered Milestones)

##### Milestone 2A — Judge0 & Practice Compiler (FIRST)
- Judge0 CE integration (`judge`) communicating over the isolated Docker network.
- Practice Compiler supporting **C, C++, Java, and Python** with **Monaco Editor**.
- Separate permissions, execution policies, Celery/Redis queueing, and rate limiting for Practice Compiler vs. Exam Compiler.

##### Milestone 2B — Question Bank & Thin End-to-End Slice (BEFORE Widening)
- Question Bank (`questionbank`): coding questions (with public sample tests and hidden evaluation tests), single-choice MCQ, and multi-choice MCQ.
- **Thin End-to-End Slice**: 1 MCQ + 1 Coding question in a minimal exam; a Student takes and submits it; Celery evaluates it; a Teacher views the resulting report. Verify this slice end-to-end before building full exam breadth.

##### Milestone 2C — Full Exam Engine (`exams`)
- **Exam Creation Wizard**: configure metadata, target classes/batches, schedule, duration, negative marking, partial marks, and security mode.
- **All Exam Types**: Coding, MCQ, Labs, Combined Coding+MCQ Contest, and Internal / External / Timed exams.
- **Exam Runtime & Security**:
  - Desktop-only viewport/UA check and mandatory full-screen entry.
  - Server-authoritative timer (immune to client clock tampering).
  - Autosave (MCQ on selection change; coding every ~5s + browser local recovery copy) with reconnect and page-refresh state recovery.
  - 3-strike full-screen exit auto-submit enforcement.
  - Security event logging: tab switch, window blur, copy, paste, devtools attempt, and duplicate session detection.
- **Exam UI**:
  - MCQ palette with **4 status colors** (Answered, Marked for Review, Not Answered, Not Visited).
  - Coding UI with Monaco Editor and public sample run; **hidden test inputs/expected outputs are NEVER sent to the client**.
- **Evaluation, Labs & Leaderboard**:
  - Asynchronous Celery evaluation pipeline supporting partial marks and negative marking.
  - Lab exams supporting manual / viva / practical marks entry and approval.
  - Configurable leaderboard (tie-break: higher coding marks, then earlier completion time; configurable display-name policy).

#### Exit Criteria
- Practice Compiler executes C, C++, Java, and Python via Judge0 with rate limiting and queueing.
- Thin E2E slice (1 MCQ + 1 Coding → Student attempt → Teacher report) passes before widening.
- Full Exam Engine supports all 5 exam/contest formats, autosave/recovery, 3-strike full-screen auto-submit, violation logging, Celery grading, lab marks, and configurable leaderboard.
- Network inspection confirms hidden test cases never appear in any student-facing API response.

#### Verification Gate
- Unit + integration tests for Judge0 client, grading (partial marks, negative marking, lab marks), timer enforcement, and violation logging pass.
- RBAC matrix updated and passing for all `questionbank`, `judge`, and `exams` endpoints.
- Playwright/integration test verifies hidden test isolation and 3-strike full-screen auto-submit.

---

### Phase 3 (P3): Academic Modules

**Goal**: Deliver day-to-day college ERP modules—Timetable, Academic Calendar, Announcements, Study Materials, Anonymous Feedback, and Notifications.

#### Deliverables
- **Timetable (`timetable`)**:
  - Daily and weekly views for Students, Teachers, HODs, Principal, and Admin.
  - Conflict detection (faculty, room, class/batch double-booking).
  - Publish workflow, version history, and automatic change notifications.
- **Academic Calendar (`calendar`)**:
  - College-wide and department-scoped events, holidays, and exam schedules.
- **Announcements (`notifications` / `academics`)**:
  - College, department, and class-targeted announcements with scheduled publishing, file attachments, expiry dates, and web + email delivery.
- **Study Materials (`materials`)**:
  - Secure file upload (type/size validation), subject categorization, class assignment, and student search/download scoped to enrolled classes.
- **Feedback (`feedback`)**:
  - 7 structured feedback categories.
  - **True anonymous storage**: `student_id` is stored as `NULL` in the database for anonymous submissions (never linked or reversible).
  - Audit-logged access whenever HOD, Principal, or Admin views feedback.
- **Notifications (`notifications`)**:
  - In-app notification bell with unread count and history.
  - SMTP email delivery (Mailpit in dev) with deduplication, retry on transient failure, and honest delivery status tracking (no fake "delivered" states).

#### Exit Criteria
- Timetables detect conflicts before publishing, retain version history, and notify affected users on change.
- Announcements respect scope, schedule, and expiry; Study Materials enforce class-level download authorization.
- Anonymous feedback rows in PostgreSQL have `student_id IS NULL` and every read is recorded in `audit`.
- In-app and Mailpit email notifications fire without duplicates on retries.

#### Verification Gate
- Unit + integration tests for timetable conflict detection, anonymous feedback DB constraint (`student_id IS NULL`), notification dedupe/retry, and material access scoping pass.
- RBAC matrix updated and passing for all P3 endpoints.

---

### Phase 4 (P4): Reporting & Full Portal Completeness

**Goal**: Deliver all role-specific analytics, PDF/Excel exports, and full HOD/Principal/Admin dashboards so that **every screen in the specification exists and is navigable** by the end of P4.

#### Deliverables
- **Student PDF Report Card (`reports`)**:
  - Downloadable PDF report card containing **approved results only** (draft/unapproved exam results are strictly excluded).
- **Staff & Leadership Reports**:
  - Individual student performance report, exam summary report, contest report, class comparison report, question-wise analysis, MCQ accuracy report, coding evaluation breakdown, and violation/proctoring report.
- **Export Engines**:
  - PDF generation via WeasyPrint or ReportLab (with college logo placeholder and `"DEMO DATA"` watermark/banner when in demo mode).
  - Excel exports via `openpyxl`.
- **Full Dashboards**:
  - Complete HOD, Principal, and Admin dashboards with Recharts visualizations and drill-downs.
- **Screen Completeness**:
  - Every screen across all 5 portals in the specification exists, is wired to backend APIs, and is navigable without dead routes.

#### Exit Criteria
- Students can download PDF report cards only for approved results; unapproved results are blocked at the API and omitted from PDFs.
- Teachers, HODs, Principal, and Admin can view and export (PDF + Excel) all specified reports within their RBAC scope.
- Every route/screen in the 5-portal navigation tree is implemented and navigable.

#### Verification Gate
- Report generation tests (PDF non-empty, Excel readable via `openpyxl`, unapproved results excluded for students) pass.
- RBAC matrix updated and passing for all `reports` endpoints and export downloads.
- Frontend route/navigation smoke check confirms zero broken or placeholder-only routes.

---

### Phase 5 (P5): Integrations & Operations

**Goal**: Add external/optional integrations—Attendance connector, Word/PDF (+ optional OCR) question import, Safe Exam Browser Mode 2, and Admin operational monitoring.

#### Deliverables
- **Attendance Connector (`attendance`)**:
  - `AttendanceProvider` interface (read-only).
  - `DemoAttendanceProvider` enabled by default.
  - `PlaywrightAttendanceProvider` (targeting `https://attendancetracker-six.vercel.app/`) **disabled by default** behind configuration flag until written permission from the tracker owner is obtained.
  - Student attendance view verified to belong to the logged-in student with access audit-logged; HOD/Admin department overview.
- **Word/PDF Question Import (`imports`, `questionbank`)**:
  - Parse `.docx` (`python-docx`) and `.pdf` (`pdfplumber`) question papers into draft questions.
  - Optional Tesseract OCR behind `ENABLE_OCR` feature flag.
  - Teacher review/edit UI before saving; **imported questions are never auto-published**.
- **Safe Exam Browser (Mode 2)**:
  - SEB `.seb` configuration file generation per exam.
  - Backend/runtime detection of Mode 2 SEB headers/keys when an exam requires Mode 2.
- **Admin Operations Pages (`audit`, `judge`)**:
  - System health dashboard (DB, Redis, Celery workers, SMTP).
  - Backup status/trigger page.
  - Compiler queue monitoring page (Judge0 queue depth, failure rates, latency).

#### Exit Criteria
- `DemoAttendanceProvider` serves student/department attendance cleanly; `PlaywrightAttendanceProvider` remains disabled by default and cannot run unless explicitly enabled.
- Word/PDF import parses sample files into a teacher review queue and never auto-publishes.
- Mode 2 exams generate valid `.seb` config and reject non-SEB clients when Mode 2 is enforced.
- Admin health, backup, and compiler-queue monitoring pages display live system telemetry.

#### Verification Gate
- Integration tests for `AttendanceProvider` switching, `.docx`/`.pdf` parsing (with `ENABLE_OCR` on/off), SEB Mode 2 enforcement, and Admin health endpoints pass.
- RBAC matrix updated and passing for all P5 endpoints.

---

### Phase 6 (P6): Hardening, Load Testing & Demo Readiness

**Goal**: Validate production-grade security, performance under 100 concurrent users, end-to-end reliability across all 5 roles, and complete demo documentation.

#### Deliverables
- **Full Test Pass**:
  - Backend unit and integration test suites.
  - Complete `role x endpoint` RBAC permission matrix in CI.
  - Playwright E2E test suite covering critical user journeys for all 5 roles plus exam security (3-strike full-screen auto-submit, tab/blur/copy/paste logging, hidden test isolation, duplicate session detection).
- **Load Testing**:
  - `k6` or `Locust` load test suite simulating **100 concurrent users** (including simultaneous exam-taking, autosave bursts, and Judge0 compiler queue submissions), with latency and error-rate thresholds documented.
- **Security Review**:
  - Audit of RBAC enforcement, hidden test isolation, anonymous feedback (`student_id IS NULL`), file upload validation, rate limiting, session expiry, and environment/secret hygiene.
- **Demo Script & Credentials (`/docs/DEMO_LOGINS.md`)**:
  - Step-by-step demo walkthrough per role (`Student`, `Teacher`, `HOD`, `Principal`, `Admin`) with seeded demo credentials and reset instructions.

#### Exit Criteria
- 100% of unit, integration, RBAC matrix, and Playwright E2E tests pass after the final code edit.
- 100-concurrent-user load test completes within target SLOs with zero unhandled 5xx errors or data corruption.
- Security review checklist has zero open critical/high findings.
- `/docs/DEMO_LOGINS.md` is verified against a fresh seeded database.

#### Verification Gate
- Full CI pipeline green (lint, typecheck, unit, integration, RBAC matrix, Playwright E2E).
- Load test report archived and summarized with exact p95/p99 latencies and error rates.
- Fresh-seed walkthrough of `/docs/DEMO_LOGINS.md` succeeds for all 5 roles.
