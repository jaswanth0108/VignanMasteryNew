# VIGNAN MASTERY 2.0 — Open Decisions & Defaults

This document records architectural and product decisions that remain configurable or pending external confirmation, along with their **chosen defaults**, **configuration keys**, and **rationale**.

---

| # | Decision Area | Chosen Default | Config / Setting Name | Rationale |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Hosting & Infrastructure** | Docker Compose (`docker-compose.yml` + `infra/judge/docker-compose.judge.yml`). Frontend can optionally deploy to a free tier (e.g., Vercel); PostgreSQL, Redis, Celery, and Judge0 require a VPS or college-hosted server. | `DEPLOYMENT_MODE`, `JUDGE0_BASE_URL` | Keeps demo/dev costs near zero while ensuring Judge0 and PostgreSQL have predictable CPU, RAM, and network isolation for 500 concurrent exam candidates. |
| 2 | **Leaderboard Tie-Break & Display Name** | Tie-break order: (1) higher total score, (2) higher coding marks, (3) earlier completion time. Display name defaults to masked/configurable format (e.g., Registration Number or Full Name per contest setting). | `LEADERBOARD_TIE_BREAK_POLICY`, `LEADERBOARD_DISPLAY_MODE` | Rewards coding depth and speed fairly in combined Coding + MCQ contests while allowing departments to choose anonymity vs. public recognition per contest. |
| 3 | **Dark Mode** | Ship **light mode only** (white, navy, grey) with CSS/Tailwind design tokens structured for future dark mode support. | `ENABLE_DARK_MODE=false` | Reduces QA surface area across charts, Monaco Editor, and exam UIs during initial delivery while keeping future theming trivial. |
| 4 | **Attendance Tracker Integration** | `AttendanceProvider` interface with `DemoAttendanceProvider` enabled by default. `PlaywrightAttendanceProvider` (for `https://attendancetracker-six.vercel.app/`) is **disabled by default** until written permission is granted by the tracker owner. | `ATTENDANCE_PROVIDER=demo` (`demo` \| `playwright`), `ENABLE_PLAYWRIGHT_ATTENDANCE=false` | Respects external service ownership and avoids brittle scraping dependencies before formal authorization or an official API is provided. |
| 5 | **OCR for Question Import** | Optional Tesseract OCR pipeline gated behind a feature flag, disabled unless explicitly enabled on the worker host. | `ENABLE_OCR=false` | Standard `.docx` (`python-docx`) and text-based `.pdf` (`pdfplumber`) cover most question banks without heavy OCR dependencies; OCR can be toggled on when scanned PDFs are needed. |
| 6 | **Official College Logo & Email Domain** | Placeholder logo asset slot and placeholder domain (`@vignan.edu.example`) until official branding assets and SMTP domain are supplied. | `INSTITUTION_LOGO_PATH`, `INSTITUTION_EMAIL_DOMAIN`, `DEFAULT_FROM_EMAIL` | Unblocks UI and email notification development immediately without hardcoding unapproved branding or sending from an unauthorized domain. |
| 7 | **Admin Accounts (Demo vs. Production)** | Single shared `Admin` account (College Code + Password) for demo environments; **production must enforce individual operator accounts** with per-operator audit attribution. | `ALLOW_SHARED_DEMO_ADMIN=true` (dev/demo only; `false` in prod) | Simplifies demo walkthroughs for evaluators while guaranteeing accountability and non-repudiation in live college operations. |

---

## Pending External Confirmations
1. **Attendance Tracker Owner Permission**: Written approval (or direct API credentials) from the owner of `https://attendancetracker-six.vercel.app/` before enabling `PlaywrightAttendanceProvider`.
2. **Official Assets & SMTP Credentials**: Official Vignan Institute of Information Technology (Autonomous) logo file, approved email domain, and production SMTP relay details.
3. **Production Server Sizing**: Confirmation of college-hosted hardware vs. cloud VPS specs for the 500-concurrent-candidate exam target.
