# Vignan Mastery 2.0 — Load Testing Guide (Locust)

This directory contains the Locust load test suite for validating Vignan Mastery 2.0 under **100+ concurrent users** across Student, Teacher, and Leadership (Admin, HOD, Principal) workflows.

## Prerequisites

1. Start the backend (and optionally PostgreSQL, Redis, and Judge0) and seed demo data:
   ```bash
   cd backend
   USE_SQLITE=true python manage.py migrate
   USE_SQLITE=true python manage.py seed_demo
   USE_SQLITE=true python manage.py runserver 0.0.0.0:8000
   ```
   > **Note on Throttling**: `backend/config/settings.py` enforces DRF throttle rates (`login: 30/minute`, `practice_judge: 30/minute`, `user: 600/minute`). When running 100 concurrent virtual users from a single IP or shared demo accounts, raise `LOGIN_THROTTLE_RATE` and `PRACTICE_JUDGE_THROTTLE_RATE` in your load-test environment if you want to measure raw DB/API throughput without throttle responses, or keep defaults to verify rate-limiting behavior under load.

2. Install Locust in a Python environment:
   ```bash
   pip install locust
   ```

## Simulated User Mix (100 Concurrent Users)

| User Class | Weight | Target @ 100 Users | Flows Covered |
| --- | --- | --- | --- |
| `StudentUser` | 80 | ~80 users | Login, Student Dashboard, Timetable Schedule, Attendance (`/api/attendance/me/`), Exam Start & State, MCQ/Coding Autosave, Practice Compiler Run |
| `TeacherUser` | 12 | ~12 users | Login, Teacher Dashboard, Question Bank Listing, Exam Analytics |
| `LeadershipUser` | 8 | ~8 users | Login (Admin/HOD/Principal), Role Dashboards, Exam Analytics Reports, Admin System Health |

## Running the Load Test

### Web UI Mode
```bash
locust -f infra/loadtest/locustfile.py --host=http://localhost:8000
```
Open `http://localhost:8089`, set **Number of users** to `100` and **Ramp up** to `10`, and start the swarm.

### Headless Mode (CI / Automated Benchmark)
```bash
locust -f infra/loadtest/locustfile.py \
  --host=http://localhost:8000 \
  --headless \
  -u 100 \
  -r 10 \
  --run-time 2m \
  --csv=infra/loadtest/results
```

## Optional Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `LOADTEST_PASSWORD` | `Demo@1234` | Password for seeded demo accounts |
| `LOADTEST_STUDENT_IDS` | `23L31A0501` | Comma-separated student registration numbers to cycle across |
| `LOADTEST_TEACHER_IDS` | `TCH-CSE-01` | Comma-separated teacher employee IDs to cycle across |
| `LOADTEST_ADMIN_ID` | `ADMIN001` | Admin login ID |
| `LOADTEST_HOD_ID` | `HOD-CSE` | HOD login ID |
| `LOADTEST_PRINCIPAL_ID` | `PRIN001` | Principal login ID |
