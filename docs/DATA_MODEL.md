# VIGNAN MASTERY 2.0 Data Model (ER Summary)

This is the initial domain model. Foreign keys and constraints are enforced in PostgreSQL; tenant-like department and class scope is enforced again by the central backend policy layer.

```text
Department 1--* AcademicYear 1--* Semester
Department 1--* Course/Subject
Department 1--* Class (year, semester, section, batch)
User -- role; StudentProfile -- User; EmployeeProfile -- User
Class *--* StudentProfile (enrolment, effective dates)
TeacherProfile *--* Subject/Class (assignment)
TimetableEntry -> Class, Subject, Teacher, Room, Period
CalendarEvent -> optional Department/Class
Announcement -> audience scope; Material -> Subject + target Classes
Exam -> ExamQuestion -> Question; ExamAttempt -> Submission/Answer/Violation
Question -> public TestCase and hidden TestCase (separate protected records)
Result -> ExamAttempt; publication status gates student report access
Feedback -> optional department/category/rating; anonymous record has no student FK
AttendanceSnapshot -> StudentProfile, provider, sync time, demo/live marker
AuditEvent -> actor (nullable for system), action, resource, timestamp, metadata
Notification -> recipient, channel, delivery state and provider response
ImportJob -> uploader, target scope, row outcomes and error artifact
```

## Main entities and constraints

- **User / profiles:** unique login identifier; Django password hash only; role and active state; sessions have expiry and revocation. Student identity fields are admin-managed.
- **Institution structure:** the 11 configured departments, academic years, semesters, courses, sections, classes, batches, rooms and periods. Department code and academic structure keys are unique within their parent scope.
- **Assignments:** explicit teacher-to-class/subject and student-to-class links with effective dates. These relationships drive teacher and student authorization.
- **Question bank:** typed coding or MCQ questions, version/history, visibility, marks, and topic metadata. Hidden cases are stored separately and never serialized to student APIs.
- **Exams:** configuration, target eligibility, schedule, state transitions and result publication status. Attempts record authoritative server start/deadline/submission timestamps; answers and coding drafts store server-confirmed versions.
- **Events and audit:** exam violations, login attempts, feedback access, import actions and administrative changes are append-oriented audit records with actor, timestamp and relevant details.
- **Feedback:** anonymous submission is structurally anonymous: no student relation or registration identifier is present on anonymous rows.
- **Attendance:** provider-neutral snapshots and period/subject details where available. A `demo` flag and last-sync timestamp are mandatory for displayed values.
- **Notifications:** deduplication key, recipient, channel, attempts, and honest provider delivery/error state.

## Deletion, retention, and sensitive data

Use deactivation for accounts referenced by academic records. Retention and deletion periods need institutional policy before production. Do not store tracker credentials in the frontend or in plaintext. Backups require encryption and a documented restore process before production use.
