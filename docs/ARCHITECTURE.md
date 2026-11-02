# VIGNAN MASTERY 2.0 Architecture

## System shape

The repository is a monorepo with a Next.js App Router frontend, a Django REST Framework API, PostgreSQL, Redis/Celery workers, and Docker Compose for local development. The application stack and Judge0 code execution stack are separate Compose projects/networks. The application server never executes student code; exam and practice submissions go through a judge adapter to Judge0 in its isolated stack.

```text
Browser (five role portals)
        | HTTPS / session + CSRF
Next.js frontend ---- Django REST API ---- PostgreSQL
                           |       |
                           |       +---- Redis / Celery workers
                           |                | reports, mail, imports, attendance
                           +---- Judge adapter ---- isolated Judge0 stack
```

## Domain boundaries

The Django project is divided into the requested domain apps: accounts, institution, academics, timetable, calendar, exams, questionbank, judge, reports, feedback, notifications, materials, attendance, audit, and imports. Each app owns its models and domain operations. A central policy module owns role and department/class scoping. API views must use policy-scoped querysets and object checks; frontend navigation is not an authorization boundary.

The frontend has shared design tokens, role-aware shells, accessible navigation, and reusable loading, empty, and error states. It consumes the API and does not make authorization decisions. A persistent DEMO DATA marker distinguishes seeded examples from official records.

## Runtime and integrations

- PostgreSQL is the source of truth. Redis backs Celery queues and rate limits where configured.
- Mailpit is the development SMTP sink. Delivery is reported only from actual SMTP/provider responses; demo mode does not claim successful delivery.
- Attendance is read-only behind a provider interface. `DemoAttendanceProvider` is the default. The Playwright provider stays disabled until written authorization and feasibility are established; it must not bypass OTP, CAPTCHA, or access controls.
- Upload processing validates type and size. OCR is optional and disabled by default. Imported questions remain drafts until a teacher reviews and publishes them.
- PDF and spreadsheet reports are generated in background jobs when appropriate and checked against the same authorization policy as API reads.

## Security and scaling

Use Django password hashing, secure session cookies, CSRF protection, request throttling, audit events, upload validation, and role-scoped querysets. Hidden tests and expected outputs remain server-side. Anonymous feedback stores no student foreign key or identifying student field. Exam time and final answer acceptance are controlled by server timestamps; browser monitoring is described as detected events and is not represented as complete surveillance.

For the demo, a single Compose host should support the target of 100 concurrent users with a separately provisioned Judge0 service. Production capacity for roughly 4,000 accounts and 500 concurrent exam candidates requires measured load testing, resource sizing, backups, TLS, monitoring, and deployment-specific scaling. No production capacity claim is made from the demo alone.

## Local development

The intended entry point is `docker compose up` with a documented seed command. Secrets are supplied through environment variables; `.env.example` contains placeholders only. Judge0 can be brought up independently and is not placed on the application network. See `DATA_MODEL.md`, `PERMISSIONS.md`, `ROADMAP.md`, and `OPEN_DECISIONS.md`.
