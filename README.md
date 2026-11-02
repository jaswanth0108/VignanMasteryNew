# VIGNAN MASTERY 2.0

A modular, demo-first college ERP and examination platform. All seeded records are examples and are not official college records. The attendance view uses sample data unless an authorized provider is explicitly configured.

## Run locally

1. Copy `.env.example` to `.env` and set local-only values.
2. Run `docker compose up --build`.
3. In another terminal, run `docker compose exec backend python manage.py migrate` and `docker compose exec backend python manage.py seed_demo`.
4. Open http://localhost:3000. The API health endpoint is http://localhost:8000/api/health/.

The app stack does not include Judge0. Student code must run only in the separate isolated judge stack; compiler/exam execution remains unavailable until that stack and adapter are configured. See `docs/ARCHITECTURE.md` and `docs/OPEN_DECISIONS.md`.

## Current scope

P0 foundation only: starter portals, service wiring, department seed data, and shared visual tokens. Other screens and workflows are roadmap items and must remain labeled as demo/stub until complete end to end. Demo credentials will be documented in `docs/DEMO_LOGINS.md` when authentication is implemented.
