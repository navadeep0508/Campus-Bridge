# Campus Bridge — Deployment Guide

This guide describes a reliable production setup for Campus Bridge. It does **not** claim that a deployment has been performed; no hosting account, domain, or production database was available during this work.

## 1. Recommended production architecture

| Layer | Recommendation | Why |
| --- | --- | --- |
| App server | Gunicorn with `wsgi:app` (2 workers, 60 s timeout), behind Nginx or a PaaS router | Flask's development server is not for production; `wsgi.py` and `Procfile` are included |
| Database | Supabase PostgreSQL | Persistent, concurrent, managed backups; SQLite is for local development and tests only |
| Transport | HTTPS everywhere, `COOKIE_SECURE=true` | Session cookie must be Secure; HSTS is sent only on HTTPS requests |
| Static assets | Served by Flask in this repo (small CSS/JS) or by Nginx/PaaS static route | No build step required |
| Health check | `GET /healthz` | Returns 200 with `status: ok`, `database`, and `schema_version`; 503 when the DB is unreachable |

Do **not** run production on Vercel-style `/tmp` SQLite. `/tmp` is ephemeral and per-instance; accounts and data can disappear or differ between requests. SQLite on a single VM with a persistent disk is acceptable only for small pilots, with one worker, regular backups, and no horizontal scaling.

## 2. Environment variables

Copy `.env.example` to your platform's environment configuration. Required and optional variables:

| Variable | Required | Notes |
| --- | --- | --- |
| `SECRET_KEY` | Yes | Long random value (e.g. `python -c "import secrets; print(secrets.token_urlsafe(48))"`). Without it the app warns and uses a per-process random key, which signs out users on restart |
| `SUPABASE_URL` | Yes (production) | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (production) | Server-side only. Never put in browser code or `static/` |
| `COOKIE_SECURE` | Yes | `true` on HTTPS. Keep `false` only for local HTTP |
| `DATABASE_PATH` | No | SQLite file path when Supabase is not configured |
| `JUDGE0_API_KEY` | Optional | Enables code execution and coding-assessment grading; feature shows "not configured" when blank |
| `GROQ_API_KEY`, `GROQ_MODEL` | Optional | Primary AI provider for assistant, code review, career match |
| `COHERE_API_KEY`, `COHERE_MODEL` | Optional | Fallback when Groq is not configured |
| `GEMINI_API_KEY` | Optional | Standalone `code_review_bot.py` helper only |
| `SEED_DEMO_DATA`, `DEMO_PASSWORD` | No — **never in production** | Opt-in local demo accounts on an empty database |
| `PORT` | Platform-defined | Gunicorn binds via `--bind 0.0.0.0:$PORT` |

Secrets policy: keep values in the platform's encrypted environment settings, never in the repository. `.env` is git-ignored.

## 3. Database migration and seeding

### Supabase PostgreSQL (production)

1. Create a Supabase project.
2. Open **SQL Editor** and run the full contents of [`supabase_schema.sql`](../supabase_schema.sql). The script is idempotent: it creates missing tables, indexes, RPC functions (`award_problem_points`, `award_assessment_points`), seeds sample semester catalogs when missing, and enables row-level security on every table.
3. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the app environment. When both are set, the app uses Supabase instead of SQLite.
4. Verify: `GET /healthz` returns `{"status":"ok","database":"supabase","schema_version":null}`.
5. Schema changes in the future: update `supabase_schema.sql` with additive statements and re-run it. The app never drops tables or columns.

Row-level security is enabled on every table. The application connects with the service-role key from the server, which bypasses RLS by design; the browser never receives the key. All authorization is enforced by Flask before queries run.

### SQLite (local, tests, or a single small server)

Migrations run automatically at startup (`init_db()` in `db.py`) and are recorded in `schema_migrations`:

- v1 `query_indexes` — performance indexes
- v2 `assignment_submission_comments` — adds `comments TEXT` to `assignment_submissions`

Migrations are additive and idempotent. Back up the file before upgrades (copy while no writes are in progress, or use `sqlite3 campus_bridge.db ".backup backup.db"`).

### Creating the first administrator (production)

Self-registration is intentionally absent. Create the first admin directly in the database using a bcrypt hash that matches the app's 12–72 byte password rule:

```bash
python -c "import bcrypt; pw=input('Password (12+ chars): ').encode(); print(bcrypt.hashpw(pw, bcrypt.gensalt()).decode())"
```

Then insert the row (Supabase SQL editor or SQLite):

```sql
INSERT INTO users (email, password, name, role, created_at)
VALUES ('admin@your-campus.example', '<bcrypt-hash>', 'Campus Admin', 'admin', now());
```

For SQLite use `datetime('now')` instead of `now()`. After the first sign-in, create faculty and students through **Administration → Faculty / Students**. Never enable `SEED_DEMO_DATA` in production.

## 4. Deploy with Gunicorn (VM or container)

```bash
pip install -r requirements.txt
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
export SUPABASE_URL="https://<project>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="<service-role-key>"
export COOKIE_SECURE=true
gunicorn wsgi:app --bind 0.0.0.0:8000 --workers 2 --timeout 60 --access-logfile - --error-logfile -
```

`Procfile` runs the same command with `${PORT:-8000}` for PaaS platforms (Render, Railway, Fly.io, Heroku-style). Terminate TLS at the reverse proxy or platform router and forward `X-Forwarded-Proto: https`. Put the app behind a proxy that sets `Host` correctly so the same-origin check matches browser requests.

Example Nginx location block:

```nginx
location / {
    proxy_pass http://127.0.0.1:8000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

## 5. Deployment checklist

- [ ] `SECRET_KEY` set to a unique random value; not stored in git
- [ ] Supabase project created; `supabase_schema.sql` applied; refill check: `GET /healthz` returns `ok`
- [ ] `SUPABASE_SERVICE_ROLE_KEY` present only in server environment
- [ ] `COOKIE_SECURE=true`; site served over HTTPS; HTTP redirects to HTTPS
- [ ] `SEED_DEMO_DATA` unset/false in production; demo password from earlier versions never reused
- [ ] First admin created via bcrypt insert; additional accounts created through the admin UI
- [ ] `JUDGE0_API_KEY`, `GROQ_API_KEY` / `COHERE_API_KEY` set if those features are required; otherwise pages show "not configured" notices
- [ ] `python -m pytest -q` passes in CI (`.github/workflows/ci.yml`)
- [ ] `npx playwright test` passes against the release commit
- [ ] Gunicorn started via `wsgi:app`; `GET /healthz` monitored; logs shipped to a central log service
- [ ] Database backup policy configured (Supabase automated backups or `pg_dump` schedule) and a restore test completed
- [ ] Error pages checked (404, 403, 429) and login rate limit verified
- [ ] Optional: self-host the lucide icon script and remove `https://unpkg.com` from the CSP

## 6. Backups and recovery

- **Supabase:** enable automated daily backups (Point-in-Time Recovery on paid plans where available). Take a manual backup before running a changed schema file.
- **SQLite (if used for a pilot):** nightly file copy or `.backup` command, stored off the server; test restore quarterly.
- Recovery drill: restore the database, point `SUPABASE_URL`/`DATABASE_PATH` at the restored copy, start Gunicorn, confirm `/healthz`, sign in as admin, and check one student and one faculty page.

## 7. Upgrades and rollback

1. Deploy the new code to a staging copy with a copy of the database; run `pytest` and `playwright test`.
2. Apply additive SQL/schema changes first, then deploy code (the current code tolerates the older schema for optional columns except v2 `comments`, so run migrations before enabling submission comments in production).
3. Rollback: redeploy the previous release. Additive index/column changes do not need to be reverted.

## 8. Logging and monitoring

- Application logs go to stdout/stderr with `app.logger.exception(...)`; Gunicorn `--access-logfile -` writes access logs.
- Alert on `/healthz` returning non-200, on 5xx rate, and on repeated 429s from one IP (possible abuse).
- Limit log access; logs do not contain passwords or API keys, and the app never logs request bodies for auth routes.

## 9. Integrations — production verification procedure

These were **BLOCKED** during this work because credentials and production endpoints were unavailable. Verify each after configuring:

| Integration | Verification procedure |
| --- | --- |
| Judge0 | Set `JUDGE0_API_KEY`. Open **Compiler**, run `print(1)` in Python → stdout `1`. Open a coding assessment, submit a correct solution → test cases pass. Stop the key → pages show the "not configured" notice and `/run` returns 503 |
| Groq | Set `GROQ_API_KEY`. Open **AI assistant**, ask "How do I reverse a list in Python?" → answer streams from provider. Open **Code review**, submit short code → feedback panel fills. Open **Career match**, submit skills → recommendations appear. Remove the key → pages show the "not configured" notice |
| Cohere | Leave `GROQ_API_KEY` blank, set `COHERE_API_KEY` → repeat the three AI checks above |
| Gemini (`CodeReviewBot`) | Set `GEMINI_API_KEY`, run `python -c "from code_review_bot import CodeReviewBot; print(CodeReviewBot().review_code('print(1)', 'python')[:200])"` |
| Supabase | Apply `supabase_schema.sql`, start the app with Supabase env vars, hit `/healthz` (`database: supabase`), create one faculty and one student, submit one assignment, confirm rows in Supabase Table Editor |
