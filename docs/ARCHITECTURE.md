# VIGNAN MASTERY 2.0 — System Architecture

**VIGNAN MASTERY 2.0** is a unified College ERP and Online Examination Platform designed for **Vignan Institute of Information Technology (Autonomous)**.

---

## 1. Goals & Scale

| Dimension | Target / Principle |
| :--- | :--- |
| **Repository Layout** | Modular monorepo: `/frontend`, `/backend`, `/infra`, `/docs` |
| **Demo Target** | 100 simultaneous users |
| **Production Target** | ~4,000 total users; 500 simultaneous exam candidates |
| **Cost Philosophy** | Minimum cost; free and open-source software wherever practical |
| **Supported Departments (11)** | `CSE`, `CSE-AI`, `CSE-DS`, `AIDS`, `ECE`, `ECM`, `EEE`, `CE`, `MECH`, `CSE-CS`, `IT` |

### Monorepo Structure

```text
/
├── frontend/     # Next.js (App Router) + React + TypeScript + Tailwind + shadcn/ui
├── backend/      # Django + DRF + Celery (15 domain apps)
├── infra/        # Docker Compose files, Nginx/reverse proxy, Judge0 stack (infra/judge/)
└── docs/         # Architecture, Data Model, Permissions, Roadmap, Open Decisions
```

---

## 2. Technology Stack

### 2.1 Frontend
- **Framework**: Next.js (App Router), React, TypeScript
- **Styling & Components**: Tailwind CSS + shadcn/ui
- **Code Editor**: Monaco Editor (Practice Compiler & Exam Coding UI)
- **Charts & Analytics**: Recharts (dashboards, exam analytics, attendance trends)

### 2.2 Backend
- **Framework**: Python, Django, Django REST Framework (DRF)
- **Domain Apps (15)**: One Django app per bounded domain:
  1. `accounts` — Authentication, sessions, RBAC policy, user profiles, password/recovery flows
  2. `institution` — College metadata, 11 departments, HOD assignments, academic config
  3. `academics` — Academic years, semesters, courses, sections, classes, batches, subjects, teacher/student assignments
  4. `timetable` — Daily/weekly schedules, conflict detection, versioning, publish workflow
  5. `calendar` — Academic calendar events, holidays, exam schedules
  6. `exams` — Exam/contest definitions, attempts, server-authoritative timers, autosave, proctoring/security events, evaluation, leaderboards
  7. `questionbank` — Coding problems, sample & hidden test cases, single/multi-choice MCQs, tags, difficulty
  8. `judge` — Judge0 client integration, practice vs. exam execution policies, submission queueing
  9. `reports` — Student report cards, class/department/exam/violation analytics, PDF & Excel exports
  10. `feedback` — 7-category feedback submissions, true anonymous storage, audited access
  11. `notifications` — In-app notification bell/history, email dispatch, deduplication, retry, honest delivery status
  12. `materials` — Study materials upload, subject/class categorization, authorized downloads
  13. `attendance` — `AttendanceProvider` abstraction, `DemoAttendanceProvider`, `PlaywrightAttendanceProvider`
  14. `audit` — Immutable audit trail for security, RBAC-sensitive reads (e.g., anonymous feedback, attendance), admin actions
  15. `imports` — Student Excel import wizard (parse, map, validate, preview, correct, commit, error report) & Word/PDF question import

### 2.3 Data, Queue & Execution
- **Database**: PostgreSQL
- **Cache & Message Broker**: Redis
- **Async Workers**: Celery (code evaluation, SMTP email dispatch, PDF/Excel report generation, optional OCR, attendance sync)
- **Code Execution Sandbox**: **Judge0 Community Edition** deployed in a **separate Docker stack and isolated network** (`infra/judge/`).
  - Student code **never** executes on the Django app server or Celery worker host.
  - **Practice Compiler** and **Exam Compiler** enforce separate permissions, rate limits, queue priorities, and resource/time caps.

### 2.4 Document Processing, Email & External Connectors
- **Question Import & OCR**: `python-docx` (Word), `pdfplumber` (PDF), Tesseract OCR (optional, gated behind `ENABLE_OCR` feature flag). Imported questions always require teacher review/edit before publishing.
- **Report Exports**: WeasyPrint or ReportLab (PDF), `openpyxl` (Excel).
- **Email**: Standard SMTP (Mailpit in local development). No fake delivery statuses—every email record tracks real state (`queued`, `sent`, `failed`) with deduplication and retry metadata.
- **Attendance Connector**:
  - Read-only integration behind an `AttendanceProvider` interface.
  - `DemoAttendanceProvider` is enabled by default.
  - `PlaywrightAttendanceProvider` (targeting `https://attendancetracker-six.vercel.app/`) runs in a separate Playwright worker and is **disabled by default** until written permission is obtained from the tracker owner.

### 2.5 Deployment & CI
- **Containerization**: Docker Compose:
  - `docker-compose.yml` for the core application stack (frontend, backend, Celery worker/beat, PostgreSQL, Redis, Mailpit in dev).
  - `infra/judge/docker-compose.judge.yml` (or separate stack/network) for Judge0 CE, isolated from app database and secrets.
- **CI Pipeline**: Automated linting, unit/integration tests, and an automated `role x endpoint` RBAC permission matrix test suite.

---

## 3. High-Level System Topology

```text
+-------------------------------------------------------------------+
|                         Client Browser                            |
|   Next.js App Router (Student / Teacher / HOD / Principal / Admin)|
|   Monaco Editor | Recharts | Local Recovery Store | SEB (Mode 2)  |
+---------------------------------+---------------------------------+
                                  | HTTPS / REST
                                  v
+-------------------------------------------------------------------+
|                      Django + DRF API Server                      |
|   Central RBAC Policy Module | Server Timer | Audit Middleware    |
+-------+-------------------------+-------------------------+-------+
        |                         |                         |
        v                         v                         v
+---------------+       +-------------------+       +---------------+
|  PostgreSQL   |       |   Redis + Celery  |       |  SMTP /       |
|  (Primary DB) |       |   (Async Tasks)   |       |  Mailpit (Dev)|
+---------------+       +----+---------+----+       +---------------+
                             |         |
         +-------------------+         +-------------------+
         | Isolated Network (HTTP)                         |
         v                                                 v
+-------------------------+                   +-------------------------+
|  Judge0 CE Stack        |                   |  Playwright Worker      |
|  (infra/judge/)         |                   |  (AttendanceProvider)   |
|  Sandboxed Code Exec    |                   |  Disabled by default    |
+-------------------------+                   +-------------------------+
```

---

## 4. Security Boundaries & Core Subsystems

### 4.1 Five Portals & Central RBAC
- **Five Portals & Login Identifiers**:
  - `Student`: Registration Number + Password
  - `Teacher`: Employee ID + Password
  - `HOD`: Employee ID + Password (one per department)
  - `Principal`: Employee ID + Password (college-wide across all departments)
  - `Admin`: College Code + Password (single shared account for demo; production requires individual operator accounts)
- **Central Policy Enforcement**:
  - Every API endpoint and queryset is enforced on the backend via one central RBAC policy module (`backend/accounts/permissions.py` or `backend/core/policy.py`).
  - UI visibility never acts as a security boundary.
  - Querysets are scoped by `role + department + assigned class/subject + ownership`.
- **Session & Auth Hardening**:
  - Secure password hashing, session expiry, duplicate session detection, login attempt logging, account activation/deactivation, and rate limiting.

### 4.2 Exam Engine Runtime Architecture
1. **Eligibility & Entry**:
   - Desktop-only viewport/device check before exam start.
   - **Mode 1 (Standard Browser)**: Full-screen entry enforced by browser Fullscreen API.
   - **Mode 2 (Safe Exam Browser)**: Server generates `.seb` configuration; backend validates SEB request headers / Browser Exam Key.
2. **Server-Authoritative Timer**:
   - The server records `started_at` and computes `ends_at`.
   - Client countdowns sync with server timestamps; late submissions past the server deadline (plus any configured network grace window) are rejected.
3. **Autosave & Local Recovery**:
   - **MCQ**: Autosaved immediately on selection change (4 status colors: answered, unanswered, marked for review, answered & marked).
   - **Coding**: Autosaved to the backend every ~5 seconds, paired with a client-side local recovery copy (`localStorage`/`IndexedDB`) keyed by attempt and question.
   - **Reconnect / Refresh**: Reloading or reconnecting restores the active attempt, server-saved responses, remaining server time, and current violation count.
4. **Proctoring & Security Event Logging**:
   - Logs tab switches, window blur, copy/paste attempts, DevTools heuristics, duplicate active sessions, and full-screen exits.
   - **3-Strike Full-Screen Rule**: Exiting full-screen 3 times triggers automatic exam submission and audit logging.
5. **Hidden Test Case Isolation**:
   - Hidden test inputs and expected outputs are **never** serialized or sent to student clients.
   - During an exam, students can run code against sample test cases only; final grading against hidden test cases executes asynchronously via Celery -> Judge0.
6. **Celery Evaluation Pipeline**:
   - Submissions are queued in Redis and processed by Celery workers against Judge0.
   - Supports partial marks for coding test cases, negative marking for MCQs (when configured), manual/viva/practical marks for lab exams, and configurable leaderboard ranking.

### 4.3 Privacy & Audit Boundaries
- **True Anonymous Feedback**: When anonymous mode is selected, `student_id` is stored as `NULL` in the database (not merely hidden in the UI). All reads of feedback are recorded in the `audit` log.
- **Attendance Privacy**: Student attendance queries verify ownership against the authenticated user and log access.

### 4.4 UI & Branding Boundaries
- **Persistent Demo Banner**: A non-dismissible `"DEMO DATA"` banner is displayed across portals whenever the environment runs with demo/seeded data.
- **Theme Tokens**: Light mode (white, navy, grey) is shipped at launch; CSS/design tokens are structured for dark mode readiness without enabling a dark theme toggle yet.
- **Institution Branding**: Dedicated placeholder slots are reserved for the official college logo and official email domain.
