# Campus Bridge

Campus Bridge is a Flask learning portal for students, faculty, and campus administrators. It brings course resources, assignments and submissions, attendance, timetables, coding practice, coding assessments, shared code rooms, faculty chat, and AI study tools into one responsive workspace.

- **Students** see the course catalog for their semester, assignments for their department and semester, attendance for their section, published timetable sessions, coding practice with real test-case grading, coding assessments, the leaderboard, chat, and AI tools.
- **Faculty** create and edit assignments for their department, review submissions with cohort totals, mark attendance for assigned sections, publish timetable sessions, create coding assessments with test cases, and chat with students.
- **Administrators** create, edit, and delete faculty and student accounts, and check database health and integration status.

## Stack

- Python 3.10+ (developed and tested on Python 3.15 on Windows), Flask 3.1
- SQLite for local development and tests; Supabase PostgreSQL for production
- bcrypt password hashing, server-side role checks, CSRF tokens, rate limiting, security headers
- Server-rendered Jinja templates with a small custom design system (no frontend build step)
- Optional services: Judge0 (code execution), Groq or Cohere (AI assistant, code review, career match), Gemini (standalone `code_review_bot.py`)

## Run locally

```bash
python -m venv .venv
# Windows: .venv\Scripts\Activate.ps1   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env and set SECRET_KEY (and optional keys)
python app.py
```

Open `http://127.0.0.1:5000/`.

On first start the app creates `campus_bridge.db` (or `DATABASE_PATH`) and seeds the eight sample semester catalogs. The course catalog is sample curriculum content, not an official syllabus.

### Local demo accounts (optional, opt-in)

To create disposable demo accounts for a new local database, set these in `.env` **before the first start**:

```
SEED_DEMO_DATA=true
DEMO_PASSWORD=<your own 12+ character password>
```

Seeding runs only when the database has no users and creates one admin, one faculty member, and two students:

| Role | Email |
| --- | --- |
| Admin | `admin@gmail.com` |
| Faculty | `faculty@gmail.com` |
| Student | `23102a040719@mbu.asia` |
| Student | `raghs@gmail.com` |

The password is the value of `DEMO_PASSWORD` — it is never printed on the login page and never committed. Never enable demo seeding in production. For a real deployment, leave `SEED_DEMO_DATA=false` and create the first administrator yourself (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

### Demo credentials that were previously public

Earlier versions of this repository published a shared demo password in the README and on the login page. That password has been removed from the code, templates, and documentation. If you deployed an earlier version, treat that password as compromised: do not reuse it, and create fresh credentials for any deployment.

### Supabase (production database)

Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, then run [`supabase_schema.sql`](supabase_schema.sql) once in the Supabase SQL editor. The script is idempotent and enables row-level security on every table. The service-role key must stay server-side. The app never sends the key to the browser.

### Database migrations

- **SQLite (local):** versioned migrations in `db.py` (`SQLITE_MIGRATIONS`) run automatically at startup and are recorded in `schema_migrations`. They are additive and never drop data. See [`migrations/sqlite/README.md`](migrations/sqlite/README.md).
- **Supabase (production):** the schema lives in `supabase_schema.sql`. Apply schema changes by updating that file and re-running it in the SQL editor.

### Optional integrations

| Variable | Feature | Behaviour when blank |
| --- | --- | --- |
| `JUDGE0_API_KEY` | Running code in the playground and grading coding assessments | Returns 503 "not configured"; UI shows a clear notice |
| `GROQ_API_KEY` / `GROQ_MODEL` | AI assistant, code review, career match | Falls back to Cohere if set; otherwise 503 |
| `COHERE_API_KEY` / `COHERE_MODEL` | AI fallback provider | 503 |
| `GEMINI_API_KEY` | Standalone `CodeReviewBot` helper | Raises a clear "not configured" error |
| `COOKIE_SECURE=true` | Secure session cookie over HTTPS | Session cookie works on local HTTP |

## Tests

```bash
# Backend (pytest): routes, auth, CSRF, RBAC, admin CRUD, assignments, attendance,
# coding assessments, code rooms, chat, AI failure modes, migrations
python -m pytest -q

# End-to-end (Playwright, Chromium): full role journeys + responsive checks
npm install
npx playwright install chromium
npx playwright test
```

Playwright starts its own server on `http://127.0.0.1:5057` with a disposable SQLite file in `e2e/.tmp/` and writes screenshots and reports to `e2e/artifacts/`. The E2E suite checks every page at 1440, 1366, 768, 390, and 360 px for layout overflow and browser console errors.

## Deployment

Production setup, environment variables, migrations, backups, and checklists are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). A `Procfile` and `wsgi.py` are included for Gunicorn/PaaS hosting.

## Project documents

- [docs/PROJECT_AUDIT.md](docs/PROJECT_AUDIT.md) — architecture, feature inventory, bugs, and remediation plan
- [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) — security findings, fixes, and remaining risks
- [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md) — exact test results and verification limits
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — production deployment guide
- [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) — release criteria and final status

## Architecture

- `app.py` — Flask routes, access control, CSRF/rate limiting, integrations
- `db.py` — SQLite/Supabase compatibility layer, baseline schema, migrations, optional demo seed
- `supabase_schema.sql` — production PostgreSQL schema, RPC functions, RLS
- `templates/` — `layouts/` (shared shells), `partials/` (role navigation), `errors/`, and page templates
- `static/css/design-system.css` — design tokens and components; `static/css/style.css` imports it
- `static/js/app.js` — shared shell, CSRF injection for fetch/form posts, toasts, code-editor tabs
- `static/js/pages/` — page-specific scripts (no inline scripts; CSP compliant)
- `tests/` — pytest suite; `e2e/` — Playwright config, server, helpers, and specs
- `wsgi.py`, `Procfile`, `playwright.config.js`, `pytest.ini`, `.github/workflows/ci.yml`

## License

See [LICENSE](LICENSE).
