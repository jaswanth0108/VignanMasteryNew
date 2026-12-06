# VIGNAN MASTERY 2.0

A unified **College ERP and Online Examination Platform** built for **Vignan Institute of Information Technology (Autonomous)**.

---

## Monorepo Layout

```text
/
├── frontend/                   # Next.js (App Router) + React + TypeScript + Tailwind CSS
├── backend/                    # Django + DRF + Celery (15 domain apps)
├── infra/
│   └── judge/                  # Isolated Judge0 Community Edition sandbox stack
│       ├── docker-compose.judge.yml
│       └── judge0.conf
├── docs/                       # Architecture, Data Model, Permissions, Roadmap, Open Decisions
├── .github/workflows/ci.yml    # GitHub Actions CI (backend lint/tests, frontend lint/typecheck/build)
├── docker-compose.yml          # Core application stack (Postgres, Redis, Mailpit, Backend, Celery, Frontend)
├── .env.example                # Environment variable reference
└── README.md
```

---

## Prerequisites

- **Docker** and **Docker Compose** (v2+)
- *(Optional, for running without Docker)* Python 3.12+ and Node.js 20+

---

## Quick Start (Local Development)

1. **Create your environment file:**
   ```bash
   cp .env.example .env
   ```
   *(All variables in `.env.example` have safe local-dev defaults.)*

2. **Start the core application stack:**
   ```bash
   docker compose up --build
   ```
   This starts:
   - **Frontend (Next.js)**: [http://localhost:3000](http://localhost:3000)
   - **Backend (Django/DRF)**: [http://localhost:8000](http://localhost:8000) (Health check: `/api/health/`)
   - **Mailpit (SMTP Dev Web UI)**: [http://localhost:8025](http://localhost:8025)
   - **PostgreSQL 16**: `localhost:5432`
   - **Redis 7**: `localhost:6379`
   - **Celery Worker**: connected to Redis

3. **Seed demo data (11 departments, sample Academic Year, Admin, Principal, HODs, Teachers, Students):**
   ```bash
   docker compose exec backend python manage.py seed_demo
   ```

---

## Isolated Judge0 Code Execution Stack

Student code **never** executes on the Django/Celery app server. Judge0 Community Edition runs in its own separate Docker Compose stack on an isolated `judge-net` network with its own database and Redis instance.

To start the Judge0 stack:
```bash
docker compose -f infra/judge/docker-compose.judge.yml up -d
```

Judge0 API will be available at `http://localhost:2358` (and reachable from the backend container via `JUDGE0_URL=http://host.docker.internal:2358`).

To stop the Judge0 stack:
```bash
docker compose -f infra/judge/docker-compose.judge.yml down
```

---

## Running Tests & Linting

### Backend (inside Docker)
```bash
docker compose exec backend python manage.py check
docker compose exec backend python manage.py test
docker compose exec backend ruff check .
```

### Backend (local Python with SQLite fallback)
```bash
cd backend
USE_SQLITE=true python manage.py migrate
USE_SQLITE=true python manage.py seed_demo
USE_SQLITE=true python manage.py test
ruff check .
```

### Frontend (inside Docker or local)
```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```

---

## Documentation

See `/docs` for detailed specifications:
- [Architecture](docs/ARCHITECTURE.md)
- [Data Model](docs/DATA_MODEL.md)
- [Permissions & RBAC](docs/PERMISSIONS.md)
- [Roadmap](docs/ROADMAP.md)
- [Open Decisions](docs/OPEN_DECISIONS.md)
