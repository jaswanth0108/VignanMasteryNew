# Deployment Guide: Frontend on Vercel + Backend on Render

This guide walks through deploying **Vignan Mastery 2.0** cleanly with **Next.js on Vercel** and **Django + PostgreSQL + Redis on Render**, including all required environment variables.

---

## Part 1: Deploy Backend Database & Redis on Render

1. Log in to **Render** (`https://dashboard.render.com`).
2. Click **New + -> PostgreSQL**:
   - **Name**: `vignan-mastery-db`
   - **Region**: Choose the region closest to your users (e.g. `Singapore`).
   - **Plan**: Free or Starter.
   - Click **Create Database** and copy the **Internal Database URL** (for Render services) and **External Database URL** (if needed).
3. Click **New + -> Key Value (Redis)**:
   - **Name**: `vignan-mastery-redis`
   - **Region**: Same region as the database.
   - Click **Create** and copy the **Internal Redis URL** (`redis://...`).

---

## Part 2: Deploy Django Backend Web Service on Render

1. Click **New + -> Web Service** -> Connect GitHub repo `jaswanth0108/VignanMasteryNew`.
2. Configure the service:
   - **Name**: `vignan-mastery-api`
   - **Root Directory**: `backend`
   - **Runtime**: `Python 3`
   - **Build Command**:
     ```bash
     pip install -r requirements.txt && python manage.py collectstatic --noinput && python manage.py migrate
     ```
   - **Start Command**:
     ```bash
     gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --workers 3 --timeout 120
     ```
3. Add **Environment Variables** on Render (under **Environment**):
   - `DJANGO_SECRET_KEY`: Generate a strong random 50+ character secret string
   - `DJANGO_DEBUG`: `False`
   - `USE_SQLITE`: `false`
   - `DATABASE_URL`: `<your Render PostgreSQL Internal Database URL>`
   - `REDIS_URL`: `<your Render Redis Internal URL>`
   - `CELERY_BROKER_URL`: `<your Render Redis Internal URL>`
   - `DJANGO_ALLOWED_HOSTS`: `<your-render-service>.onrender.com,api.yourdomain.com`
   - `FRONTEND_URL`: `https://your-vercel-app.vercel.app` (update to your custom domain once connected)
   - `CORS_ALLOWED_ORIGINS`: `https://your-vercel-app.vercel.app,https://yourdomain.com`
   - `CSRF_TRUSTED_ORIGINS`: `https://your-vercel-app.vercel.app,https://yourdomain.com`
   - `ATTENDANCE_PROVIDER`: `rosy_tracker`
   - `JUDGE0_MODE`: `mock` (or `http` + `JUDGE0_URL` if you host a separate Judge0 Docker VM)
   - `ENABLE_OCR`: `False`
   - `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`: Your institutional SMTP details
4. Click **Create Web Service**.
5. Once deployed, open the Render **Shell** tab and seed initial institutional data once:
   ```bash
   python manage.py seed_demo
   ```
   *(Remember to change the seeded `Demo@1234` passwords and disable `demo_mode` in Admin -> System & Health before going live to students.)*
6. Note your Render HTTPS URL (e.g. `https://vignan-mastery-api.onrender.com`) — Render automatically provisions an HTTPS SSL padlock.

---

## Part 3: Deploy Next.js Frontend on Vercel

1. Log in to **Vercel** (`https://vercel.com`).
2. Click **Add New... -> Project** -> Import `jaswanth0108/VignanMasteryNew`.
3. Configure the project:
   - **Framework Preset**: `Next.js`
   - **Root Directory**: `frontend`
   - **Build Command**: `npm run build` (default)
   - **Output Directory**: `.next` (default)
4. Add **Environment Variables** on Vercel:
   - `NEXT_PUBLIC_API_URL`: `https://vignan-mastery-api.onrender.com` *(no trailing slash)*
5. Click **Deploy**.
6. After Vercel gives you the live `https://...vercel.app` URL:
   - Go back to **Render -> Environment** and verify `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS` include that exact `https://...vercel.app` URL (and your custom domain if attached), then redeploy/restart Render.

---

## Part 4: Connect Your Custom Domain & HTTPS Padlock

1. In **Vercel -> Project Settings -> Domains**, add your custom domain (e.g. `mastery.vignaniit.edu.in`) and add the `A`/`CNAME` DNS records shown by Vercel at your domain registrar.
2. In **Render -> Settings -> Custom Domains**, optionally map `api.mastery.vignaniit.edu.in` with a `CNAME` record.
3. Wait for DNS propagation; both Vercel and Render automatically issue free Let's Encrypt TLS certificates (HTTPS padlock).
4. Update `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `DJANGO_ALLOWED_HOSTS` on Render and `NEXT_PUBLIC_API_URL` on Vercel to use your custom `https://` domains.

---

## Part 5: Import Sheet & Document Formats

- **Student Bulk Excel Import (`.xlsx`)**:
  - Sample file: `frontend/public/samples/student_import_sample.xlsx` (downloadable inside Admin/HOD/Teacher Import Students).
  - Required columns: `Registration No`, `Full Name`, `Department`, `Academic Year`, `Year of Study`, `Semester`, `Section`, `Class`, `College Email`, `Mobile`
  - Optional columns: `DOB`, `Account Status`
- **Question Bank Import (`.docx` / `.pdf`)**:
  - Sample file: `frontend/public/samples/questions_import_sample.docx` (downloadable inside Teacher Question Bank -> Import).
  - Format: Start each question with `Q1.` or `1.`, list MCQ options as `A)`, `B)`, `C)`, `D)`, specify `Answer: B` (or `A, B, D` for multi-select), and wrap coding snippets in triple-backtick code fences (` ```python ... ``` `). Extracted items always stage as `Pending Review` and are never auto-published.
