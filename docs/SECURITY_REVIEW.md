# Vignan Mastery 2.0 — Security Review (Section 18 Verification)

This document records the code-grounded security verification of the Vignan Mastery 2.0 backend (`backend/`), citing exact modules, classes, and functions inspected in the repository, followed by remaining production-hardening items.

---

## 1. Password Hashing & Complexity Validation
- **Status**: Verified
- **Implementation**:
  - `backend/accounts/models.py`: `User(AbstractBaseUser, PermissionsMixin)` and `UserManager.create_user()` hash passwords via Django's `user.set_password(password)` (PBKDF2-SHA256) or `user.set_unusable_password()`.
  - `backend/config/settings.py`: `AUTH_PASSWORD_VALIDATORS` enables `UserAttributeSimilarityValidator`, `MinimumLengthValidator`, `CommonPasswordValidator`, and `NumericPasswordValidator`.
  - `backend/accounts/views.py`: `LoginView.post()` authenticates credentials via `django.contrib.auth.authenticate(...)` rather than plaintext comparison.

## 2. Session Expiry & Duplicate Session Detection
- **Status**: Verified
- **Implementation**:
  - `backend/accounts/models.py`: `UserSession` stores server-side bearer tokens (`token`, `is_active`, `expires_at`, `ip_address`, `user_agent`) with an `is_expired` property.
  - `backend/accounts/views.py`: `LoginView` generates 48-byte URL-safe tokens via `secrets.token_urlsafe(48)` with `SESSION_TTL_HOURS = 24`. Before creating a session, it checks `UserSession.objects.filter(user=user, is_active=True, expires_at__gt=now)`, returns `duplicate_session_detected` in the response, and deactivates prior sessions when `invalidate_other_sessions=True`. `LogoutView` revokes the `UserSession` (`is_active = False`) and calls `django_logout(request)`.
  - `backend/accounts/authentication.py`: `UserSessionAuthentication.authenticate()` validates `Authorization: Bearer <token>`, rejects unknown/inactive sessions, automatically marks expired sessions `is_active = False`, and blocks inactive users.
  - `backend/exams/views.py`: `ExamViewSet.start` checks `X-Exam-Session` / `session_token` against `active_attempt.session_token`. A mismatch creates an `ExamViolationEvent` (`EventType.DUPLICATE_SESSION`), flags `active_attempt.is_flagged = True`, and returns `409 Conflict`.

## 3. Rate Limiting & Brute-Force Protection
- **Status**: Verified
- **Implementation**:
  - `backend/config/settings.py`: `REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]` configures `login` (`LOGIN_THROTTLE_RATE`, default `30/minute`), `anon` (`120/minute`), `user` (`600/minute`), and `practice_judge` (`PRACTICE_JUDGE_THROTTLE_RATE`, default `30/minute`).
  - `backend/accounts/views.py`: `LoginView` applies `LoginRateThrottle(AnonRateThrottle)` (`scope = "login"`) and enforces per-`login_id` lockout (`MAX_FAILED_ATTEMPTS = 5` within `LOCKOUT_WINDOW_MINUTES = 5`), returning `429 Too Many Requests` and recording `LOGIN_RATE_LIMITED` in both `LoginAttempt` and `AuditLog`.
  - `backend/judge/views.py`: `PracticeRunView` applies `PracticeJudgeRateThrottle(UserRateThrottle)` (`scope = "practice_judge"`).

## 4. Upload Validation
- **Status**: Verified
- **Implementation**:
  - **Study Materials** (`backend/materials/serializers.py`): `MaterialCreateSerializer.validate_file()` enforces `ALLOWED_EXTENSIONS` (`.pdf`, `.ppt`, `.pptx`, `.doc`, `.docx`, `.txt`, `.zip`), `MAX_MATERIAL_FILE_SIZE = 25 * 1024 * 1024` (25 MB), non-empty file size, and `ALLOWED_MIME_TYPES` verification.
  - **Student Roster Imports** (`backend/imports/views.py`, `backend/imports/services.py`): `ImportUploadView` restricts uploads to `.xlsx` files; `validate_import_rows()` validates email syntax and enforces `can_import_into_class_group` RBAC scope.
  - **Question Bank Document Imports** (`backend/questionbank/views.py`, `backend/questionbank/services.py`): `QuestionImportUploadView` restricts uploads to `.docx` and `.pdf`, stages extracted items in `QuestionImportBatch` (`status="pending_review"`) without auto-publishing, and blocks scanned PDF OCR unless `ENABLE_OCR=True`.

## 5. Audit Logging
- **Status**: Verified
- **Implementation**:
  - `backend/audit/models.py` & `backend/audit/services.py`: `AuditLog` and `log_audit()` capture `actor`, `actor_role`, `action`, `target_type`, `target_id`, `details`, `ip_address` (via `get_client_ip()`), `user_agent`, and `created_at`.
  - Auth events (`LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGIN_RATE_LIMITED`, `LOGOUT`) are logged in `backend/accounts/views.py`.
  - Sensitive read-access trails are additionally logged via `FeedbackAccessLog` (`backend/feedback/models.py`, `backend/feedback/views.py`) and `AttendanceAccessLog` (`backend/attendance/models.py`), and administrative actions such as `backup/trigger/` are audit-logged in `backend/institution/views.py`.

## 6. Hidden-Test-Case Isolation
- **Status**: Verified
- **Implementation**:
  - `backend/questionbank/serializers.py`: `StudentQuestionSerializer` filters `obj.test_cases.filter(is_hidden=False)` and omits MCQ `correct_answers` and `explanation`.
  - `backend/exams/serializers.py`: `StudentExamQuestionSerializer` delegates to `StudentQuestionSerializer`, ensuring `/api/exams/attempts/<id>/state/` never leaks hidden test cases or MCQ answer keys.
  - `backend/exams/views.py`: `AttemptCodeActionView` distinguishes `run-code/` (`include_hidden=False`) from `submit-code/` (`include_hidden=True`) and withholds `score` when `include_hidden=False`.
  - `backend/judge/serializers.py`: `TestCaseResultPublicSerializer` masks `stdout` and `stderr` to `""` whenever `obj.is_hidden` is `True`.

## 7. Anonymous Feedback (`student_id IS NULL`)
- **Status**: Verified
- **Implementation**:
  - `backend/feedback/models.py`: `FeedbackEntry.save()` enforces `if self.is_anonymous or self.category in self.ANONYMOUS_CATEGORIES: self.is_anonymous = True; self.student = None`, guaranteeing `student_id IS NULL` in the database for anonymous submissions and `anon_suggestion` / `anon_complaint` categories.
  - `backend/feedback/views.py`: `FeedbackEntryViewSet.get_queryset()` denies `TEACHER` access (`PermissionDenied`), scopes `HOD` to their department, restricts `STUDENT` to their own non-anonymous entries (`student=user, is_anonymous=False`), and records every `list`/`retrieve` in `FeedbackAccessLog`.

## 8. Report Download RBAC
- **Status**: Verified
- **Implementation**:
  - `backend/reports/views.py`:
    - `StudentSummaryView` and `StudentReportCardPDFView` call `_resolve_target_student()`, restricting `STUDENT` to their own `user.id`, `TEACHER` to students in `get_teacher_assigned_class_ids(user)`, `HOD` to their department, and allowing `PRINCIPAL`/`ADMIN` institution-wide.
    - `ExamAnalyticsView` and `ExamExportView` use `permission_classes = [IsTeacherOrAbove]` and `_get_scoped_exam()`, restricting `TEACHER` to exams they created or subjects assigned via `TeacherSubjectAssignment`, `HOD` to their department, and `PRINCIPAL`/`ADMIN` institution-wide.

## 9. Judge0 Container Isolation (No `subprocess` / `os.system` on Student Code)
- **Status**: Verified
- **Implementation**:
  - A full search of `backend/**/*.py` confirmed zero uses of `subprocess`, `os.system`, `eval(`, or `exec(` on student-submitted code.
  - `backend/judge/services.py`: `Judge0Client` either submits code over HTTP (`urllib.request`) to the isolated Judge0 service (`JUDGE0_URL`, defined in `infra/judge/docker-compose.judge.yml` and `infra/judge/judge0.conf`) when `JUDGE0_MODE` is `live`/`judge0`/`http`/`real`, or runs deterministic in-process mock simulation (`_execute_mock`) in `mock`/`demo` mode.

## 10. Secrets Management & Remaining Production-Hardening Items
- **Current State**:
  - `backend/config/settings.py` reads `DJANGO_SECRET_KEY`, `JUDGE0_AUTH_TOKEN`, `EMAIL_HOST_PASSWORD`, `DATABASE_URL`, `POSTGRES_PASSWORD`, and `CELERY_BROKER_URL` from environment variables. No production credentials are hardcoded in source files; local development defaults are present only for `DEBUG=True` / `DEMO_MODE=True`.
- **Remaining Production-Hardening Checklist**:
  1. **Disable Debug & Demo Mode**: Set `DJANGO_DEBUG=False` and `DEMO_MODE=False` in production environment configuration.
  2. **Provision Strong Secrets**: Set a unique, high-entropy `DJANGO_SECRET_KEY`, strong `POSTGRES_PASSWORD`, and non-empty `JUDGE0_AUTH_TOKEN` via secret manager / environment injection.
  3. **HTTPS / TLS Termination**: Terminate TLS at the reverse proxy (Nginx, Caddy, or cloud load balancer) and enable `SECURE_SSL_REDIRECT=True`, `SESSION_COOKIE_SECURE=True`, `CSRF_COOKIE_SECURE=True`, and `SECURE_HSTS_SECONDS`.
  4. **Tighten Hosts & CORS**: Restrict `DJANGO_ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS` to the exact production hostnames.
  5. **Individual Admin Operator Accounts**: Replace the shared demo `ADMIN001` account (`seed_demo`) with individual named Admin accounts in production so every administrative action in `AuditLog` attributes to a specific operator.
  6. **Isolated Judge0 & Attendance Flags**: Set `JUDGE0_MODE=live` against a network-isolated Judge0 container, and keep `ATTENDANCE_PLAYWRIGHT_ENABLED=False` unless an authorized institutional tracker integration is explicitly configured.
