# VIGNAN MASTERY 2.0 — Data Model Specification

**Institution:** Vignan Institute of Information Technology (Autonomous)  
**Database:** PostgreSQL 16 (via Django ORM)  
**Architecture:** Modular Monolith — **15 Django Domain Apps** (housing all 16 functional data domains, with `Announcement` placed in `notifications` alongside `Notification` and `EmailDeliveryLog`).

---

## 1. Domain App Index

| # | Django App | Responsibility | Core Models |
|---|---|---|---|
| 1 | `accounts` | Authentication, 5-role identity, session & recovery tracking | `User`, `UserSession`, `LoginAttempt`, `PasswordResetRequest` |
| 2 | `institution` | 11 departments, HOD mapping, global system & policy flags | `Department`, `SystemConfig` |
| 3 | `academics` | Academic hierarchy, student/teacher profiles, subject allocations | `AcademicYear`, `Semester`, `Course`, `Subject`, `ClassGroup`, `StudentProfile`, `TeacherProfile`, `TeacherSubjectAssignment` |
| 4 | `timetable` | Period slots, rooms/labs, versioned class timetables | `PeriodSlot`, `RoomLab`, `TimetableVersion`, `TimetableEntry` |
| 5 | `calendar` | College-wide and department-scoped academic events | `CalendarEvent` |
| 6 | `questionbank` | Coding & MCQ questions, test cases, Word/PDF import batches | `Question`, `CodingQuestionDetail`, `TestCase`, `MCQQuestionDetail`, `QuestionImportBatch` |
| 7 | `exams` | Exams/contests, blueprints, attempts, autosaved answers, violations | `Exam`, `ExamBlueprintSection`, `ExamQuestion`, `ExamAttempt`, `ExamAnswer`, `ExamViolationEvent` |
| 8 | `judge` | Judge0 code execution submissions & per-test-case results | `CodeSubmission`, `TestCaseResult` |
| 9 | `attendance` | Attendance snapshots (`demo` / `playwright` providers) & access logs | `AttendanceRecord`, `AttendanceAccessLog` |
| 10 | `feedback` | 7-category feedback with strict DB-enforced anonymity & access logs | `FeedbackEntry`, `FeedbackAccessLog` |
| 11 | `notifications` | Announcements, in-app notifications, SMTP/Mailpit email delivery logs | `Announcement`, `Notification`, `EmailDeliveryLog` |
| 12 | `materials` | Subject study materials mapped to class groups | `StudyMaterial` |
| 13 | `reports` | Async PDF/Excel report generation jobs | `ReportJob` |
| 14 | `audit` | Immutable security and administrative audit trail | `AuditLog` |
| 15 | `imports` | Multi-step Student Excel import batches & error reports | `StudentImportBatch` |

---

## 2. Entity-Relationship Overview (Mermaid)

```mermaid
erDiagram
    User ||--o{ UserSession : "has"
    User ||--o{ PasswordResetRequest : "requests"
    User ||--o| StudentProfile : "profile"
    User ||--o| TeacherProfile : "profile"
    User ||--o{ Department : "hod"
    User ||--o{ AuditLog : "actor"
    User ||--o{ Notification : "receives"
    User ||--o{ ReportJob : "requests"
    User ||--o{ StudentImportBatch : "uploads"

    Department ||--o{ Course : "offers"
    Department ||--o{ Subject : "owns"
    Department ||--o{ ClassGroup : "contains"
    Department ||--o{ StudentProfile : "enrolls"
    Department ||--o{ TeacherProfile : "employs"
    Department ||--o{ CalendarEvent : "scopes"
    Department ||--o{ TimetableVersion : "owns"

    AcademicYear ||--o{ Semester : "has"
    AcademicYear ||--o{ ClassGroup : "runs"
    Semester ||--o{ ClassGroup : "runs"
    ClassGroup ||--o{ StudentProfile : "groups"
    ClassGroup ||--o{ TeacherSubjectAssignment : "assigned"
    Subject ||--o{ TeacherSubjectAssignment : "taught_in"
    TeacherProfile ||--o{ TeacherSubjectAssignment : "teaches"

    ClassGroup ||--o{ TimetableVersion : "schedules"
    TimetableVersion ||--o{ TimetableEntry : "contains"
    PeriodSlot ||--o{ TimetableEntry : "slot"
    RoomLab ||--o{ TimetableEntry : "room"
    Subject ||--o{ TimetableEntry : "subject"
    TeacherProfile ||--o{ TimetableEntry : "teacher"

    Subject ||--o{ Question : "categorizes"
    QuestionImportBatch ||--o{ Question : "imports"
    Question ||--o| CodingQuestionDetail : "coding_detail"
    Question ||--o| MCQQuestionDetail : "mcq_detail"
    Question ||--o{ TestCase : "has_tests"

    Subject ||--o{ Exam : "tests"
    ClassGroup ||--o{ Exam : "assigned_to"
    Exam ||--o{ ExamBlueprintSection : "sections"
    Exam ||--o{ ExamQuestion : "includes"
    Question ||--o{ ExamQuestion : "used_in"
    Exam ||--o{ ExamAttempt : "attempts"
    User ||--o{ ExamAttempt : "takes"
    ExamAttempt ||--o{ ExamAnswer : "answers"
    ExamAttempt ||--o{ ExamViolationEvent : "violations"
    ExamAttempt ||--o{ CodeSubmission : "submissions"
    CodeSubmission ||--o{ TestCaseResult : "results"
    TestCase ||--o{ TestCaseResult : "evaluated_by"

    User ||--o{ AttendanceRecord : "snapshots"
    User ||--o{ AttendanceAccessLog : "access_logs"
    User ||--o{ FeedbackEntry : "submits_when_non_anon"
    User ||--o{ FeedbackAccessLog : "views"
    Subject ||--o{ StudyMaterial : "has_materials"
    ClassGroup }o--o{ StudyMaterial : "shared_with"
```

---

## 3. Domain-by-Domain Data Models

### 3.1 `accounts` — Authentication, Roles & Sessions

#### `User` (extends `AbstractBaseUser`, `PermissionsMixin`)
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `role` | `CharField(20)` | Enum: `Student`, `Teacher`, `HOD`, `Principal`, `Admin` |
| `reg_no` | `CharField(32)` | Unique nullable; **required** login identifier for `Student` |
| `employee_id` | `CharField(32)` | Unique nullable; **required** login identifier for `Teacher`, `HOD`, `Principal` |
| `college_code` | `CharField(32)` | Unique nullable; **required** login identifier for `Admin` (demo shared account; individual operator accounts recommended for production) |
| `full_name` | `CharField(150)` | Display name |
| `email` | `EmailField` | Nullable, indexed; used for recovery & notifications |
| `password` | `CharField(128)` | Argon2 / PBKDF2 hash via Django password hashers |
| `is_active` | `BooleanField` | Default `True`; deactivated users cannot authenticate |
| `is_staff` | `BooleanField` | Django admin flag (restricted to `Admin`) |
| `must_change_password` | `BooleanField` | Default `False`; set `True` on bulk-imported accounts |
| `recovery_email` | `EmailField` | Nullable; secondary recovery contact |
| `recovery_phone` | `CharField(20)` | Nullable; secondary recovery contact |
| `failed_login_count` | `PositiveIntegerField` | Default `0`; resets on successful login |
| `locked_until` | `DateTimeField` | Nullable; temporary lockout timestamp |
| `last_login` | `DateTimeField` | Nullable |
| `created_at` | `DateTimeField` | Auto-now-add |
| `updated_at` | `DateTimeField` | Auto-now |

**Constraints:**
- `CHECK` constraint enforcing role-to-identifier mapping: `Student` requires `reg_no`; `Teacher`/`HOD`/`Principal` require `employee_id`; `Admin` requires `college_code`.

#### `UserSession`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `user` | `ForeignKey(User)` | `CASCADE`, indexed |
| `session_key` | `CharField(64)` | Unique, indexed |
| `ip_address` | `GenericIPAddressField` | Nullable |
| `user_agent` | `TextField` | Nullable |
| `is_active` | `BooleanField` | Default `True` |
| `duplicate_detected` | `BooleanField` | Default `False`; flagged when concurrent session is created |
| `superseded_by` | `ForeignKey(self)` | Nullable, `SET_NULL`; points to newer session on single-session enforcement |
| `expires_at` | `DateTimeField` | Indexed |
| `last_seen_at` | `DateTimeField` | Auto-now |
| `created_at` | `DateTimeField` | Auto-now-add |

#### `LoginAttempt`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `identifier` | `CharField(64)` | Submitted `reg_no`, `employee_id`, or `college_code` |
| `user` | `ForeignKey(User)` | Nullable, `SET_NULL` (populated when identifier resolves) |
| `ip_address` | `GenericIPAddressField` | Indexed |
| `user_agent` | `TextField` | Nullable |
| `success` | `BooleanField` | Indexed |
| `failure_reason` | `CharField(100)` | Nullable (e.g., `invalid_password`, `inactive_user`, `rate_limited`) |
| `timestamp` | `DateTimeField` | Auto-now-add, indexed |

#### `PasswordResetRequest`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `user` | `ForeignKey(User)` | `CASCADE` |
| `token_hash` | `CharField(128)` | Unique; SHA-256 hash of one-time reset token |
| `requested_by_ip` | `GenericIPAddressField` | Nullable |
| `status` | `CharField(20)` | Enum: `pending`, `used`, `expired`, `revoked` |
| `expires_at` | `DateTimeField` | Expiry timestamp |
| `used_at` | `DateTimeField` | Nullable |
| `created_at` | `DateTimeField` | Auto-now-add |

---

### 3.2 `institution` — Departments & System Configuration

#### `Department`
Seeded with **11 departments**: `CSE`, `CSE-AI`, `CSE-DS`, `AIDS`, `ECE`, `ECM`, `EEE`, `CE`, `MECH`, `CSE-CS`, `IT`.

| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `code` | `CharField(16)` | Unique (`CSE`, `CSE-AI`, `CSE-DS`, `AIDS`, `ECE`, `ECM`, `EEE`, `CE`, `MECH`, `CSE-CS`, `IT`) |
| `name` | `CharField(150)` | Full department name |
| `hod` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL`; must have `role='HOD'` (one HOD per department) |
| `is_active` | `BooleanField` | Default `True` |
| `created_at` | `DateTimeField` | Auto-now-add |
| `updated_at` | `DateTimeField` | Auto-now |

#### `SystemConfig`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key (singleton row or keyed config) |
| `leaderboard_tie_break_policy` | `CharField(50)` | Enum: `score_then_time`, `score_then_time_then_attempts`, `score_only` |
| `leaderboard_display_name_policy` | `CharField(30)` | Enum: `full_name`, `reg_no`, `masked` |
| `ocr_enabled` | `BooleanField` | Default `False`; feature flag for scanned PDF OCR question import |
| `seb_enabled` | `BooleanField` | Default `True`; feature flag for Safe Exam Browser Mode 2 |
| `demo_mode` | `BooleanField` | Default `True`; drives persistent `"DEMO DATA"` banner |
| `playwright_attendance_enabled` | `BooleanField` | Default `False`; disabled by default (`DemoAttendanceProvider` active) |
| `updated_by` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL` |
| `updated_at` | `DateTimeField` | Auto-now |

---

### 3.3 `academics` — Academic Structure & Profiles

#### `AcademicYear`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `code` | `CharField(20)` | Unique (e.g., `2025-26`) |
| `start_date` | `DateField` | Start of academic year |
| `end_date` | `DateField` | End of academic year |
| `is_current` | `BooleanField` | Default `False` |

#### `Semester`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `academic_year` | `ForeignKey(AcademicYear)` | `CASCADE` |
| `number` | `PositiveSmallIntegerField` | `1`–`8` |
| `name` | `CharField(50)` | e.g., `Semester 5` |
| `start_date` | `DateField` | Semester start |
| `end_date` | `DateField` | Semester end |
| `is_current` | `BooleanField` | Default `False` |

#### `Course`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `code` | `CharField(20)` | Unique (e.g., `BTECH-CSE`) |
| `name` | `CharField(120)` | e.g., `B.Tech Computer Science and Engineering` |
| `department` | `ForeignKey(institution.Department)` | `PROTECT` |
| `duration_years` | `PositiveSmallIntegerField` | Default `4` |

#### `Subject`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `code` | `CharField(24)` | Unique (e.g., `20CS3101`) |
| `name` | `CharField(150)` | Subject title |
| `department` | `ForeignKey(institution.Department)` | `PROTECT` |
| `course` | `ForeignKey(Course)` | `PROTECT` |
| `semester_number` | `PositiveSmallIntegerField` | `1`–`8` |
| `credits` | `DecimalField(3,1)` | Credit weight |
| `subject_type` | `CharField(20)` | Enum: `theory`, `lab`, `elective`, `project` |

#### `ClassGroup` (Section / Batch)
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `code` | `CharField(40)` | Unique (e.g., `CSE-3Y-A` or `CSE-3Y-A-B1`) |
| `department` | `ForeignKey(institution.Department)` | `PROTECT` |
| `academic_year` | `ForeignKey(AcademicYear)` | `PROTECT` |
| `semester` | `ForeignKey(Semester)` | `PROTECT` |
| `year_of_study` | `PositiveSmallIntegerField` | `1`–`4` |
| `section` | `CharField(16)` | e.g., `A`, `B`, `C` |
| `batch` | `CharField(16)` | Nullable; e.g., `B1`, `B2` for lab subgroups |

#### `StudentProfile`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `user` | `OneToOneField(accounts.User)` | `CASCADE` |
| `reg_no` | `CharField(32)` | Unique, indexed; mirrors `User.reg_no` |
| `department` | `ForeignKey(institution.Department)` | `PROTECT` |
| `course` | `ForeignKey(Course)` | `PROTECT` |
| `year` | `PositiveSmallIntegerField` | `1`–`4` |
| `semester` | `ForeignKey(Semester)` | `PROTECT` |
| `section` | `CharField(16)` | Section label |
| `class_group` | `ForeignKey(ClassGroup)` | `PROTECT` |
| `college_email` | `EmailField` | Unique |
| `mobile` | `CharField(20)` | Permitted student-editable field |
| `dob` | `DateField` | Nullable; admin-controlled identity field |
| `status` | `CharField(20)` | Enum: `active`, `detained`, `graduated`, `inactive` |
| `created_at` | `DateTimeField` | Auto-now-add |
| `updated_at` | `DateTimeField` | Auto-now |

#### `TeacherProfile`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `user` | `OneToOneField(accounts.User)` | `CASCADE` |
| `employee_id` | `CharField(32)` | Unique, indexed; mirrors `User.employee_id` |
| `department` | `ForeignKey(institution.Department)` | `PROTECT` |
| `designation` | `CharField(80)` | e.g., `Assistant Professor`, `Associate Professor`, `Professor` |
| `mobile` | `CharField(20)` | Nullable |
| `created_at` | `DateTimeField` | Auto-now-add |
| `updated_at` | `DateTimeField` | Auto-now |

#### `TeacherSubjectAssignment`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `teacher` | `ForeignKey(TeacherProfile)` | `CASCADE` |
| `subject` | `ForeignKey(Subject)` | `CASCADE` |
| `class_group` | `ForeignKey(ClassGroup)` | `CASCADE` |
| `academic_year` | `ForeignKey(AcademicYear)` | `CASCADE` |
| `semester` | `ForeignKey(Semester)` | `CASCADE` |
| `assigned_by` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL` |
| `created_at` | `DateTimeField` | Auto-now-add |

**Constraints:** `UNIQUE (teacher, subject, class_group, academic_year, semester)`.

---

### 3.4 `timetable` — Versioned Timetables & Conflict Detection

#### `PeriodSlot`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `slot_number` | `PositiveSmallIntegerField` | Unique order (`1`..`8`) |
| `label` | `CharField(30)` | e.g., `Period 1`, `Lunch Break` |
| `start_time` | `TimeField` | Slot start |
| `end_time` | `TimeField` | Slot end |
| `is_break` | `BooleanField` | Default `False` |

#### `RoomLab`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `code` | `CharField(30)` | Unique (e.g., `CSE-LAB-1`, `R-204`) |
| `name` | `CharField(100)` | Room or lab name |
| `room_type` | `CharField(20)` | Enum: `classroom`, `lab`, `seminar_hall` |
| `capacity` | `PositiveIntegerField` | Seating/terminal capacity |
| `department` | `ForeignKey(institution.Department)` | Nullable, `SET_NULL` |

#### `TimetableVersion`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `department` | `ForeignKey(institution.Department)` | `PROTECT` |
| `class_group` | `ForeignKey(academics.ClassGroup)` | `CASCADE` |
| `version_no` | `PositiveIntegerField` | Monotonically increasing per `class_group` |
| `status` | `CharField(20)` | Enum: `draft`, `published`, `archived` |
| `published_at` | `DateTimeField` | Nullable |
| `published_by` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL` |
| `created_by` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL` |
| `created_at` | `DateTimeField` | Auto-now-add |

**Constraints:** `UNIQUE (class_group, version_no)`.

#### `TimetableEntry`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `version` | `ForeignKey(TimetableVersion)` | `CASCADE` |
| `day_of_week` | `PositiveSmallIntegerField` | `1` (Mon) – `6` (Sat) |
| `period` | `ForeignKey(PeriodSlot)` | `PROTECT` |
| `subject` | `ForeignKey(academics.Subject)` | `PROTECT` |
| `teacher` | `ForeignKey(academics.TeacherProfile)` | `PROTECT` |
| `room_lab` | `ForeignKey(RoomLab)` | `PROTECT` |

**Constraints & Conflict Rules:**
- `UNIQUE (version, day_of_week, period)` — a class cannot have two entries in the same slot.
- Service-layer conflict validation before `publish`: no `teacher` or `room_lab` double-booked on `(day_of_week, period)` across any `published` `TimetableVersion`.

---

### 3.5 `calendar` — Academic Calendar

#### `CalendarEvent`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `title` | `CharField(200)` | Event title |
| `description` | `TextField` | Nullable |
| `event_type` | `CharField(30)` | Enum: `semester_date`, `holiday`, `internal_exam`, `external_exam`, `lab_exam`, `event` |
| `start_date` | `DateField` | Event start date |
| `end_date` | `DateField` | Event end date (`>= start_date`) |
| `scope` | `CharField(20)` | Enum: `college`, `department` |
| `department` | `ForeignKey(institution.Department)` | Nullable, `CASCADE`; **MUST BE NULL** if `scope='college'`, required if `scope='department'` |
| `created_by` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL` |
| `created_at` | `DateTimeField` | Auto-now-add |
| `updated_at` | `DateTimeField` | Auto-now |

---

### 3.6 `questionbank` — Questions, Test Cases & Word/PDF Imports

#### `QuestionImportBatch`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `uploaded_by` | `ForeignKey(accounts.User)` | `PROTECT` |
| `subject` | `ForeignKey(academics.Subject)` | Nullable, `SET_NULL` |
| `source_file` | `CharField(500)` | Object storage / media path |
| `file_type` | `CharField(20)` | Enum: `docx`, `pdf`, `scanned_pdf` |
| `status` | `CharField(30)` | Enum: `uploaded`, `processing`, `ready_for_review`, `completed`, `failed` |
| `extracted_items` | `JSONField` | Parsed candidate questions awaiting teacher review (never auto-published) |
| `error_message` | `TextField` | Nullable |
| `created_at` | `DateTimeField` | Auto-now-add |

#### `Question`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `question_type` | `CharField(20)` | Enum: `coding`, `mcq_single`, `mcq_multi` |
| `subject` | `ForeignKey(academics.Subject)` | `PROTECT` |
| `topic` | `CharField(120)` | Topic / unit tag |
| `difficulty` | `CharField(20)` | Enum: `easy`, `medium`, `hard` |
| `marks` | `DecimalField(6,2)` | Positive default marks |
| `negative_marks` | `DecimalField(6,2)` | Default `0.00` |
| `status` | `CharField(25)` | Enum: `draft`, `pending_approval`, `published`, `archived` |
| `created_by` | `ForeignKey(accounts.User)` | `PROTECT` |
| `approved_by` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL` |
| `version` | `PositiveIntegerField` | Default `1` |
| `import_batch` | `ForeignKey(QuestionImportBatch)` | Nullable, `SET_NULL` |
| `created_at` | `DateTimeField` | Auto-now-add |
| `updated_at` | `DateTimeField` | Auto-now |

#### `CodingQuestionDetail`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `question` | `OneToOneField(Question)` | `CASCADE` |
| `statement` | `TextField` | Markdown problem statement |
| `explanation` | `TextField` | Nullable; editorial/solution notes |
| `io_format` | `TextField` | Input/output specification |
| `constraints` | `TextField` | Value/complexity constraints |
| `sample_io` | `JSONField` | List of `{input, output, explanation}` shown to students |
| `hints` | `JSONField` | Optional list of progressive hints |
| `allowed_languages` | `JSONField` | Subset of `["c", "cpp", "java", "python"]` |
| `time_limit_ms` | `PositiveIntegerField` | Default `2000` |
| `memory_limit_kb` | `PositiveIntegerField` | Default `262144` (256 MB) |
| `max_attempts` | `PositiveIntegerField` | Nullable; per-question submission cap |

#### `TestCase`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `question` | `ForeignKey(Question)` | `CASCADE` |
| `input_data` | `TextField` | Raw stdin |
| `expected_output` | `TextField` | Expected stdout |
| `is_hidden` | `BooleanField` | Default `True`; **NEVER serialized or exposed to student APIs** |
| `weight` | `DecimalField(5,2)` | Default `1.00`; supports partial scoring |
| `order` | `PositiveIntegerField` | Display/execution order |

#### `MCQQuestionDetail`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `question` | `OneToOneField(Question)` | `CASCADE` |
| `statement` | `TextField` | Markdown stem |
| `options` | `JSONField` | List of `{id, text}` |
| `correct_answers` | `JSONField` | List of option IDs (1 item for `mcq_single`, 1+ for `mcq_multi`); **never sent to student during active attempt** |
| `explanation` | `TextField` | Nullable; shown only after result release |

---

### 3.7 `exams` — Examination Engine, Attempts & Proctoring

#### `Exam`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `title` | `CharField(200)` | Exam / contest title |
| `description` | `TextField` | Nullable |
| `instructions` | `TextField` | Shown before start |
| `exam_type` | `CharField(30)` | Enum: `coding`, `mcq`, `c_lab`, `java_lab`, `prog_lab`, `combined`, `internal`, `external`, `timed_contest`, `custom` |
| `subject` | `ForeignKey(academics.Subject)` | Nullable, `PROTECT` |
| `department` | `ForeignKey(institution.Department)` | Nullable, `PROTECT` |
| `year` | `PositiveSmallIntegerField` | Nullable (`1`–`4`) |
| `semester` | `ForeignKey(academics.Semester)` | Nullable, `PROTECT` |
| `section` | `CharField(16)` | Nullable |
| `start_at` | `DateTimeField` | Window open timestamp |
| `end_at` | `DateTimeField` | Window close timestamp |
| `duration_minutes` | `PositiveIntegerField` | Server-authoritative duration |
| `total_marks` | `DecimalField(7,2)` | Maximum marks |
| `randomize_questions` | `BooleanField` | Default `False` |
| `randomize_options` | `BooleanField` | Default `False` |
| `negative_marking` | `BooleanField` | Default `False` |
| `allowed_languages` | `JSONField` | e.g., `["c", "cpp", "java", "python"]` |
| `max_attempts` | `PositiveSmallIntegerField` | Default `1` |
| `security_mode` | `CharField(20)` | Enum: `standard`, `seb` |
| `seb_config` | `JSONField` | Nullable; Safe Exam Browser Mode 2 config & Browser Exam Key hash |
| `leaderboard_visible` | `BooleanField` | Default `False` |
| `result_published` | `BooleanField` | Default `False` |
| `status` | `CharField(20)` | Enum: `draft`, `scheduled`, `published`, `paused`, `cancelled`, `closed`, `evaluated`, `released` |
| `created_by` | `ForeignKey(accounts.User)` | `PROTECT` |
| `created_at` | `DateTimeField` | Auto-now-add |
| `updated_at` | `DateTimeField` | Auto-now |

#### `ExamBlueprintSection`
Used for combined contests (e.g., Section A: MCQ, Section B: Coding) and structured exams.

| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `exam` | `ForeignKey(Exam)` | `CASCADE` |
| `name` | `CharField(100)` | e.g., `Section A — MCQ`, `Section B — Coding` |
| `section_type` | `CharField(20)` | Enum: `mcq`, `coding` |
| `order` | `PositiveSmallIntegerField` | Section order |
| `total_section_marks` | `DecimalField(6,2)` | Section weight |

#### `ExamQuestion`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `exam` | `ForeignKey(Exam)` | `CASCADE` |
| `section` | `ForeignKey(ExamBlueprintSection)` | Nullable, `SET_NULL` |
| `question` | `ForeignKey(questionbank.Question)` | `PROTECT` |
| `order` | `PositiveIntegerField` | Question order |
| `marks_override` | `DecimalField(6,2)` | Nullable; overrides `Question.marks` for this exam |

**Constraints:** `UNIQUE (exam, question)`.

#### `ExamAttempt`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `exam` | `ForeignKey(Exam)` | `CASCADE` |
| `student` | `ForeignKey(accounts.User)` | `CASCADE` |
| `attempt_number` | `PositiveSmallIntegerField` | Default `1` |
| `started_at` | `DateTimeField` | Server timestamp when attempt began |
| `server_deadline` | `DateTimeField` | `min(started_at + duration, exam.end_at)` |
| `submitted_at` | `DateTimeField` | Nullable |
| `submit_reason` | `CharField(30)` | Nullable; Enum: `manual`, `timer_expired`, `violation_auto_submit`, `admin_force_submit` |
| `status` | `CharField(20)` | Enum: `in_progress`, `submitted`, `evaluating`, `evaluated`, `flagged` |
| `is_flagged` | `BooleanField` | Default `False` |
| `total_score` | `DecimalField(7,2)` | Nullable |
| `coding_score` | `DecimalField(7,2)` | Nullable |
| `mcq_score` | `DecimalField(7,2)` | Nullable |
| `lab_manual_marks` | `DecimalField(6,2)` | Nullable (for `c_lab`, `java_lab`, `prog_lab`) |
| `viva_marks` | `DecimalField(6,2)` | Nullable |
| `practical_marks` | `DecimalField(6,2)` | Nullable |

**Constraints:** `UNIQUE (exam, student, attempt_number)`.

#### `ExamAnswer`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `attempt` | `ForeignKey(ExamAttempt)` | `CASCADE` |
| `question` | `ForeignKey(questionbank.Question)` | `PROTECT` |
| `mcq_selected` | `JSONField` | Nullable; list of selected option IDs |
| `code_draft` | `TextField` | Nullable; latest autosaved code |
| `language` | `CharField(20)` | Nullable (`c`, `cpp`, `java`, `python`) |
| `is_marked_for_review` | `BooleanField` | Default `False` (drives 4-color MCQ palette) |
| `is_saved` | `BooleanField` | Default `False` |
| `last_saved_at` | `DateTimeField` | Nullable |
| `score` | `DecimalField(6,2)` | Nullable; computed on evaluation |

**Constraints:** `UNIQUE (attempt, question)`.

#### `ExamViolationEvent`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `attempt` | `ForeignKey(ExamAttempt)` | `CASCADE` |
| `event_type` | `CharField(30)` | Enum: `fullscreen_exit`, `tab_switch`, `blur`, `copy_paste`, `right_click`, `devtools`, `duplicate_session`, `refresh` |
| `strike_number` | `PositiveSmallIntegerField` | Incremented for strike-bearing events (3-strike fullscreen exit triggers auto-submit) |
| `details` | `JSONField` | Client/server metadata (user-agent, session key, etc.) |
| `occurred_at` | `DateTimeField` | Auto-now-add, indexed |

---

### 3.8 `judge` — Code Execution & Evaluation

#### `CodeSubmission`
Supports both **Practice Compiler** (`is_practice=True`, `attempt=NULL`) and **Exam Coding Submissions** (`is_practice=False`, `attempt` set).

| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `attempt` | `ForeignKey(exams.ExamAttempt)` | Nullable (`NULL` for practice), `CASCADE` |
| `student` | `ForeignKey(accounts.User)` | `CASCADE` |
| `question` | `ForeignKey(questionbank.Question)` | Nullable (freeform practice allowed), `SET_NULL` |
| `language` | `CharField(20)` | `c`, `cpp`, `java`, `python` |
| `source_code` | `TextField` | Submitted source |
| `stdin` | `TextField` | Nullable; custom stdin for practice runs |
| `is_practice` | `BooleanField` | Default `False`, indexed |
| `judge0_token` | `CharField(64)` | Nullable, indexed; Judge0 async submission token |
| `status` | `CharField(30)` | Enum: `queued`, `running`, `accepted`, `wrong_answer`, `tle`, `mle`, `compile_error`, `runtime_error`, `internal_error` |
| `stdout` | `TextField` | Nullable |
| `stderr` | `TextField` | Nullable |
| `compile_output` | `TextField` | Nullable |
| `execution_time_ms` | `PositiveIntegerField` | Nullable |
| `memory_kb` | `PositiveIntegerField` | Nullable |
| `passed_tests` | `PositiveIntegerField` | Default `0` |
| `total_tests` | `PositiveIntegerField` | Default `0` |
| `score` | `DecimalField(6,2)` | Default `0.00` |
| `created_at` | `DateTimeField` | Auto-now-add, indexed |

#### `TestCaseResult`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `submission` | `ForeignKey(CodeSubmission)` | `CASCADE` |
| `test_case` | `ForeignKey(questionbank.TestCase)` | `CASCADE` |
| `passed` | `BooleanField` | Pass/fail boolean |
| `status` | `CharField(30)` | Judge0 status verdict |
| `time_ms` | `PositiveIntegerField` | Nullable |
| `memory_kb` | `PositiveIntegerField` | Nullable |

> [!CAUTION]
> **Security Rule:** Hidden `TestCase` inputs and `expected_output` values are **never** returned in any student-facing API response. Students only see sample test details and aggregate `passed_tests / total_tests` (or boolean pass/fail per hidden case without input/output payloads).

---

### 3.9 `attendance` — Attendance Snapshots & Access Auditing

#### `AttendanceRecord` (Snapshot)
Populated via the `AttendanceProvider` abstraction (`DemoAttendanceProvider` active by default; `PlaywrightAttendanceProvider` disabled by default).

| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `student` | `ForeignKey(accounts.User)` | `CASCADE`, indexed |
| `provider` | `CharField(20)` | Enum: `demo`, `playwright` |
| `overall_pct` | `DecimalField(5,2)` | Overall attendance percentage |
| `attended` | `PositiveIntegerField` | Total classes attended |
| `held` | `PositiveIntegerField` | Total classes held |
| `skippable` | `IntegerField` | Classes skippable while maintaining threshold (or deficit if negative) |
| `subject_wise` | `JSONField` | Per-subject breakdown `[{subject_code, name, attended, held, pct}]` |
| `daily_history` | `JSONField` | Date-wise attendance log |
| `synced_at` | `DateTimeField` | Last sync timestamp |
| `status` | `CharField(20)` | Enum: `fresh`, `stale`, `sync_failed` |

#### `AttendanceAccessLog`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `student` | `ForeignKey(accounts.User)` | `CASCADE` (whose attendance was viewed/synced) |
| `accessed_by` | `ForeignKey(accounts.User)` | `CASCADE` (verified authenticated actor) |
| `provider` | `CharField(20)` | `demo` or `playwright` |
| `status` | `CharField(20)` | `success`, `denied`, `error` |
| `timestamp` | `DateTimeField` | Auto-now-add, indexed |

---

### 3.10 `feedback` — Confidential & True Anonymous Feedback

#### `FeedbackEntry`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `category` | `CharField(30)` | Enum: `teacher`, `subject`, `lab`, `infrastructure`, `general`, `anon_suggestion`, `anon_complaint` |
| `rating` | `PositiveSmallIntegerField` | Nullable (`1`–`5`) |
| `description` | `TextField` | Feedback content |
| `is_anonymous` | `BooleanField` | Default `False` |
| `student` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL`; **MUST BE NULL** when `is_anonymous=True` |
| `department` | `ForeignKey(institution.Department)` | Nullable, `SET_NULL` |
| `target_teacher` | `ForeignKey(academics.TeacherProfile)` | Nullable, `SET_NULL` |
| `target_subject` | `ForeignKey(academics.Subject)` | Nullable, `SET_NULL` |
| `created_at` | `DateTimeField` | Auto-now-add, indexed |

> [!IMPORTANT]
> **True Anonymity Constraint:** Enforced at the database level via `CHECK (NOT is_anonymous OR student_id IS NULL)` and in the serializer/service layer by stripping user identity before persistence. Anonymous feedback cannot be traced back to a student.

#### `FeedbackAccessLog`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `user` | `ForeignKey(accounts.User)` | `CASCADE` (HOD / Principal / Admin viewing feedback) |
| `filters` | `JSONField` | Query filters applied (category, department, date range) |
| `accessed_at` | `DateTimeField` | Auto-now-add, indexed |

---

### 3.11 `notifications` — Announcements, In-App Alerts & Email Logs

#### `Announcement`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `title` | `CharField(200)` | Announcement headline |
| `body` | `TextField` | Rich/markdown body |
| `category` | `CharField(40)` | e.g., `academic`, `exam`, `placement`, `general`, `urgent` |
| `target_scope` | `CharField(20)` | Enum: `college`, `department`, `class_group` |
| `target_dept` | `ForeignKey(institution.Department)` | Nullable, `CASCADE` |
| `target_class` | `ForeignKey(academics.ClassGroup)` | Nullable, `CASCADE` |
| `attachments` | `JSONField` | List of `{filename, file_path, mime_type}` |
| `scheduled_at` | `DateTimeField` | Nullable; future publish time |
| `expires_at` | `DateTimeField` | Nullable; auto-expiry timestamp |
| `status` | `CharField(20)` | Enum: `draft`, `scheduled`, `published`, `expired`, `archived` |
| `created_by` | `ForeignKey(accounts.User)` | `PROTECT` |
| `created_at` | `DateTimeField` | Auto-now-add |

#### `Notification`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `recipient` | `ForeignKey(accounts.User)` | `CASCADE`, indexed |
| `title` | `CharField(200)` | Short alert title |
| `body` | `TextField` | Alert body |
| `link` | `CharField(300)` | Nullable; in-app deep link |
| `is_read` | `BooleanField` | Default `False`, indexed |
| `created_at` | `DateTimeField` | Auto-now-add |

#### `EmailDeliveryLog`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `recipient_email` | `EmailField` | Target address |
| `subject` | `CharField(255)` | Email subject |
| `status` | `CharField(20)` | Enum: `queued`, `sent`, `failed` |
| `error_message` | `TextField` | Nullable |
| `retries` | `PositiveSmallIntegerField` | Default `0` |
| `dedupe_key` | `CharField(128)` | Unique/indexed; prevents duplicate email dispatch on Celery retries |
| `sent_at` | `DateTimeField` | Nullable |
| `created_at` | `DateTimeField` | Auto-now-add |

---

### 3.12 `materials` — Study Materials

#### `StudyMaterial`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `title` | `CharField(200)` | Resource title |
| `description` | `TextField` | Nullable |
| `subject` | `ForeignKey(academics.Subject)` | `PROTECT` |
| `class_groups` | `ManyToManyField(academics.ClassGroup)` | Target classes authorized to view/download |
| `file_path` | `CharField(500)` | Validated storage path |
| `file_size` | `BigIntegerField` | Bytes |
| `mime_type` | `CharField(100)` | Validated MIME type |
| `status` | `CharField(20)` | Enum: `draft`, `published`, `archived` |
| `uploaded_by` | `ForeignKey(accounts.User)` | `PROTECT` |
| `published_at` | `DateTimeField` | Nullable |
| `created_at` | `DateTimeField` | Auto-now-add |

---

### 3.13 `reports` — Report Generation Jobs

#### `ReportJob`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `requested_by` | `ForeignKey(accounts.User)` | `CASCADE` |
| `report_type` | `CharField(50)` | e.g., `student_report_card`, `exam_summary`, `class_comparison`, `question_analysis`, `violation_report`, `coding_eval` |
| `format` | `CharField(10)` | Enum: `pdf`, `xlsx` |
| `filters` | `JSONField` | Scope parameters (exam_id, dept_id, class_group_id, date_range) |
| `status` | `CharField(20)` | Enum: `queued`, `processing`, `completed`, `failed` |
| `file_path` | `CharField(500)` | Nullable; generated artifact path |
| `created_at` | `DateTimeField` | Auto-now-add |

---

### 3.14 `audit` — Security & Administrative Audit Trail

#### `AuditLog`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `actor` | `ForeignKey(accounts.User)` | Nullable, `SET_NULL` |
| `actor_role` | `CharField(20)` | Snapshot of role at action time |
| `action` | `CharField(100)` | e.g., `USER_CREATED`, `EXAM_PUBLISHED`, `MARKS_UPDATED`, `CONFIG_CHANGED` |
| `target_type` | `CharField(60)` | Model/resource name |
| `target_id` | `CharField(64)` | Target record UUID/ID |
| `details` | `JSONField` | Structured diff or context |
| `ip_address` | `GenericIPAddressField` | Nullable |
| `timestamp` | `DateTimeField` | Auto-now-add, indexed |

> [!NOTE]
> `AuditLog` is append-only: application services never expose `UPDATE` or `DELETE` operations on audit records.

---

### 3.15 `imports` — Student Excel Import Batches

#### `StudentImportBatch`
| Field | Type | Constraints / Notes |
|---|---|---|
| `id` | `UUIDField` | Primary key |
| `uploaded_by` | `ForeignKey(accounts.User)` | `PROTECT` |
| `file_path` | `CharField(500)` | Uploaded `.xlsx` / `.csv` path |
| `sheet_name` | `CharField(100)` | Selected worksheet name |
| `column_mapping` | `JSONField` | Mapping from spreadsheet headers to `User` / `StudentProfile` fields |
| `total_rows` | `PositiveIntegerField` | Default `0` |
| `valid_rows` | `PositiveIntegerField` | Default `0` |
| `invalid_rows` | `PositiveIntegerField` | Default `0` |
| `status` | `CharField(20)` | Enum: `uploaded`, `mapped`, `validated`, `importing`, `completed`, `failed` |
| `error_report_path` | `CharField(500)` | Nullable; downloadable row-level error spreadsheet |
| `created_at` | `DateTimeField` | Auto-now-add |
