# Vignan Mastery 2.0 — Demo Login Credentials

> **Environment Notice**: These credentials are created by `python manage.py seed_demo` for the **Demo Environment (`DEMO_MODE=true`)**. Do not use these passwords in production.

## Demo Password
All seeded demo accounts use the password:
`Demo@1234`

---

## Role Credentials

| Role | Login Identifier Type | Demo Login ID | Notes |
| --- | --- | --- | --- |
| **Admin** | College Code | `ADMIN001` | Shared demo Admin account for testing institutional administration, RBAC, and audit logs. |
| **Principal** | Employee ID | `PRIN001` | Institution-wide read & oversight access. |
| **HOD (CSE)** | Employee ID | `HOD-CSE` | Scoped to CSE department. HODs exist for all 11 departments (`HOD-CSE`, `HOD-CSE-AI`, `HOD-CSE-DS`, `HOD-AIDS`, `HOD-ECE`, `HOD-ECM`, `HOD-EEE`, `HOD-CE`, `HOD-MECH`, `HOD-CSE-CS`, `HOD-IT`). |
| **Teacher (CSE)** | Employee ID | `TCH-CSE-01` | Scoped to assigned classes. Sample teachers exist for all 11 departments (`TCH-<DEPT>-01`). |
| **Student (CSE)** | Registration No | `23L31A0501` | Sample student in `III B.Tech CSE - A`. |

---

## Login Endpoint
`POST /api/accounts/login/`
```json
{
  "role": "STUDENT",
  "login_id": "23L31A0501",
  "password": "Demo@1234"
}
```
