# Campus Bridge — Project Audit

Date: 2026-12-27
Branch: `release/redesign-audit` (created from `main`)
Auditor: Freebuff (principal-level engineering audit)

> Phase 0 note: the requested `unslop` skill is **not installed** in this environment. Only `frontend-design` and `web-design-guidelines` account skills exist, and the repository's `.freebuff/` folder contains no skills. `unslop` was therefore **not** activated or followed. The redesign below was done directly against the anti-slop design constraints in the request (no fake metrics, no gradients, no oversized headings, restrained motion, one coherent design system).

---

## 1. Architecture overview

### Before

```
Browser (Jinja pages with inline CSS/JS, Font Awesome, Poppins, Bootstrap, Monaco/CodeMirror)
   │  fetch / form posts (no CSRF token, mixed JSON + form contracts)
   ▼
app.py  — one 3,000-line Flask module: every route, role check, DB query, and integration
   │  supabase-py-style query API (table().select().eq().execute())
   ▼
db.py   — SQLite compatibility layer that emulates the Supabase query builder
   ├─ SQLite (local / Vercel /tmp — ephemeral)
   └─ Supabase PostgreSQL (only when both env vars are set)
   └─ External: Judge0, Groq, Cohere, Gemini (code_review_bot.py)
```

Characteristics before the audit:

- Single monolithic route module; role logic duplicated per route.
- Two full sets of templates: legacy standalone HTML pages (own CSS/JS, copy-pasted sidebars) and a partial "redesign" set on top of shared layouts.
- Database layer: `db.py` emulates PostgREST for SQLite; schema created inline at startup with no migration log.
- Deployment: Vercel config implied `/tmp/campus_bridge.db` and a shared demo password printed on the login page.

### After

```
Browser — Jinja templates extending layouts/base.html → layouts/app.html
   │  external JS only (static/js/app.js + static/js/pages/*.js)
   │  every state change carries X-CSRF-Token (or _csrf_token form field)
   ▼
app.py — same Flask app, hardened:
   before_request:  verify_csrf → enforce_role_access (DB-verified role) → cross-origin write check
   after_request:   CSP, X-Content-Type-Options, X-Frame-Options, Referrer-Policy,
                    Permissions-Policy, HSTS (HTTPS only), Cache-Control: no-store for signed-in HTML
   error handlers:  400/403/404/405/413/429/500 → JSON for API paths, HTML error page otherwise
   routes:          /healthz, /profile, /admin/system added; assignment edit/delete,
                    faculty edit/delete, cohort-scoped submissions and links
   ▼
db.py — schema + versioned SQLite migrations (schema_migrations), seed gating, same query API
   ├─ SQLite (local dev/test; migrations v1 indexes, v2 submission comments)
   └─ Supabase PostgreSQL (rewritten supabase_schema.sql with RLS on all tables)
```

---

## 2. Feature inventory

| Area | Feature | Before | After |
| --- | --- | --- | --- |
| Auth | Email + password sign-in, bcrypt | Worked; demo credentials printed on login page; no session expiry; 200 on bad login | Works; 401 on bad credentials, no demo credentials, session permanent (8h, sliding, HttpOnly, SameSite=Lax, Secure via `COOKIE_SECURE`), login rate limit (10 / 5 min per IP), `/login?changed=1` notice |
| Auth | Change password | Worked; same-password allowed; no rate limit | Works; 12–72 bytes, must differ from current, rate limited, session cleared, redirect to login with notice |
| Auth | Logout | GET only | GET + POST; CSRF-protected POST form |
| Access | Role-based access | `ROLE_ACCESS` map + session role rewritten from DB, but many `/get_*`, `/update_code`, assignment submissions, links, rooms relied on ad-hoc checks | Central map expanded to every protected endpoint; JSON 401/403 for API/non-GET requests; redirect for page requests; session role always re-synced from DB before the check |
| Student | Dashboard | Worked | Redesigned; real cohort and points only |
| Student | Course catalog (`/mycourse`) | Worked; rendered arbitrary `pdf_link` as href | Redesigned; link rendered only for `http(s)` URLs |
| Student | Attendance | Only displayed first attendance row per section | Sums all rows per section; hides empty rows |
| Student | Timetable | Worked (semester/section scoped) | Redesigned, unchanged contract |
| Student | Assignments | Viewed assessments; submission existed but route error status codes were coarse; no "submitted" state | Shows submission state and link; submit/update modal; cohort + department checks; comments saved; link must be http(s) |
| Student | Compiler / practice | `compiler.html` with Monaco/CodeMirror; `/submit` awards points once | Redesigned editor textarea, run + submit, sample tests, per-case results; clear "not configured" when Judge0 key missing |
| Student | Coding assessments | List and submit existed; "solved" was not shown | Shows solved state, stats from real `assessment_solutions`, workspace editor, allowed-language filter, per-case results |
| Student | Code rooms | Create/join/edit/chat existed; `/join_code_room` redirected via GET URL assumptions; messages newest-first | JSON create/join; open room auto-joins; autosave editor (debounced + blur); participant guard; ascending messages; polling chat; leave closes empty rooms |
| Student | Leaderboard | Worked, top 100 | Redesigned; real points/top-score/participants counts |
| Student | Faculty chat | Worked; user search not scoped for admin sessions; room names not resolved | Room list with resolved names; search scoped to faculty↔students; poll/load ascending; outsider guard on read/send/create; rate limited |
| Student | AI assistant, code review, career match | Worked if keys present; leaked nothing but unrated | Rate limited (20/min), 503 when not configured, template shows a notice, errors surfaced in result panel |
| Student | Institution page | Static MBU content | Redesigned, same facts, labelled as reference content |
| Faculty | Dashboard | Worked | Redesigned |
| Faculty | Assignments | Create only; used `year` value that could mismatch student `semester`; no edit/delete; submissions visible to any faculty | Create/validate (semester 1–8, department match, deadline format), edit (PUT), delete (DELETE, cascades submissions/links), submissions + real `cohort_total`, ownership checks |
| Faculty | Attendance | Select section → students → mark present/absent; idempotent per date | Redesigned; roster sums all attendance rows; validates date, section assignment and roster membership before writing |
| Faculty | Timetable | Create/delete with overlap and section checks | Unchanged contract; new CSRF form tokens; validation errors keep 400/403/409 |
| Faculty | Coding assessments | Create with test cases; broad exception swallowed the real reason | Validation messages surfaced (400); create rate limited; template with dynamic 1–10 test cases |
| Faculty | Student chat | Template separate from student chat | Shared design; same scoped search and messaging APIs |
| Admin | Dashboard | Worked | Redesigned; recent activity sorted safely when `created_at` is null |
| Admin | Faculty management | Add only | Add, edit (PUT), delete (DELETE with cascading cleanup), duplicate email → 409, sections managed |
| Admin | Student management | Add, edit, delete; edit had weak validation | Add/edit validation (email, semester 1–8, lengths), delete cascade helper, duplicate → 409 |
| Admin | System status | Did not exist | `/admin/system`: DB reachability, engine, schema version, row counts, integration configuration (no secrets) |
| All | Profile | Did not exist | `/profile`: read-only account details + password link |
| Ops | Health check | Did not exist | `/healthz`: DB probe + schema version; 503 on failure |

---

## 3. Critical bugs found

| # | Bug | Impact | Status |
| --- | --- | --- | --- |
| B1 | `record_migration_version()` called without its argument in `/healthz` and `/admin/system` | Health endpoint raised `TypeError` and returned 503 | Fixed (signature now takes no argument) |
| B2 | Faculty assignment `year` was free text while students store `semester` as `"1"`–`"8"`; mismatches produced empty lists | Students missed assignments | Fixed (validated 1–8, stored as matching string) |
| B3 | Attendance totals read only one row per student/section (`.limit(1)`) in `/attendance` and `/students/admin`, while `mark_attendance` can create multiple rows | Wrong attendance percentage | Fixed (sum all rows) |
| B4 | `/get_students` read only one attendance row per student | Roster showed stale totals | Fixed |
| B5 | `get_assignment_submissions` allowed any signed-in faculty to read any assignment's submissions; `get_assessment_links` had no cohort/ownership checks | IDOR | Fixed (ownership/cohort checks; 403) |
| B6 | `submit_assignment` did not verify the assignment belongs to the student's branch/semester | Cross-cohort submission | Fixed |
| B7 | `get_room_messages` / `send_code_room_message` inconsistent sender lookup; non-participant could not be distinguished cleanly; message ordering relied on double sort | Wrong order, weak guard | Fixed (participant guard 403, ascending order, sender names) |
| B8 | Chat `create_chat_room` allowed admins (non-student) to open rooms as if students; `get_users` returned students to any non-student role | Directory leak | Fixed (student/faculty only; role pair validated) |
| B9 | `join_code_room` returned JSON without redirect; room page did not auto-join; `leave_code_room` crashed on non-numeric id | Broken join/leave flow | Fixed |
| B10 | Admin faculty edit/delete routes missing; admin student edit accepted any semester and email; duplicate email returned 400 vs 409 inconsistently | Broken admin workflow | Fixed |
| B11 | `faculty_coding_assessment` POST swallowed validation errors into a generic message | Users could not fix input | Fixed (400 with actual validation message) |
| B12 | `dashboard_admin` summed `attended_classes` assuming non-null; sorting recent activity failed on null dates | 500 on sparse data | Fixed |
| B13 | Cohere unit test failed offline because `GROQ_API_KEY` from the local environment took priority | CI flakiness | Fixed in test (isolates provider state) |
| B14 | Timetable delete form relied on inline `onsubmit="return confirm(...)"` | Would be blocked by CSP | Fixed (`data-confirm` handler in `app.js`) |
| B15 | Student attendance showed a 0% row for empty attendance rows created at student creation | Misleading UI | Fixed (zero-total rows hidden) |
| B16 | `.sr-only` label inside a wide table extended the document scroll width on mobile admin pages | 315px horizontal overflow at 360px | Fixed (visible column header + `clip-path`/anchored `.sr-only`) |

---

## 4. Security vulnerabilities

Detailed in [SECURITY_AUDIT.md](SECURITY_AUDIT.md). Summary of what existed and is now fixed:

- No CSRF protection on any form/fetch → **fixed** (per-session token, header or form field, constant-time compare).
- Session cookie had no explicit `Secure`/`SameSite`/lifetime config → **fixed**.
- Login page displayed demo credentials; README published a shared password → **removed**.
- Error responses leaked `str(e)` on several routes → **replaced** with generic messages (details go to server log).
- No Content-Security-Policy or HSTS → **added**; inline scripts/handlers removed from all active templates.
- No rate limiting on login, password change, chat, room chat, assignment create/submit, AI → **added**.
- `get_assessment_links`/`get_assignment_submissions` IDOR → **fixed**.
- Open redirects: none found (no `next`/redirect parameters used).
- SQL injection: identifiers validated; values parameterised (`db.py`); no raw user-interpolated SQL found.
- XSS: autoescaping on; all dynamic DOM writes in new JS use `textContent`; verified by test with `<script>` in a student name.

---

## 5. Performance and reliability

- Added SQLite indexes for user email/role/section, faculty sections, attendance, assignments by cohort/faculty, submissions, test cases, chat and code-room messages, and solution tables (migration v1).
- Limited large list queries (`limit(200)` assignments, `limit(100)` leaderboard, `limit(500)` rosters, `limit(50)` user search).
- Removed unused legacy CSS/JS bundles (legacy-redesign.css, attendance.js, editor.js) and the third-party Monaco/CodeMirror/Bootstrap/Font Awesome/Poppins payload from active pages; only Inter + Fraunces + JetBrains Mono fonts and the lucide UMD script remain external.
- `/healthz` provides a cheap liveness/readiness check for load balancers.
- In-memory rate limiting is per-process; with multiple Gunicorn workers limits are per worker (documented limitation; use a proxy limit or shared store for strict global limits).
- Code execution is rate limited to one request per second per user to protect the Judge0 quota.

---

## 6. Database findings

- Baseline schema was created with `CREATE TABLE IF NOT EXISTS` inside `db.py` with no recorded schema history; older local databases could miss newer columns.
- `assignment_submissions` gained a `comments` column without a migration path.
- Rewritten `supabase_schema.sql`: all tables, indexes, RPC functions used by the app (`award_problem_points`, `award_assessment_points`), and `enable row level security` on every table.
- SQLite now runs versioned additive migrations (`SQLITE_MIGRATIONS`) recorded in `schema_migrations`; re-running is idempotent; duplicate-column errors from pre-migrated local files are tolerated without data loss.
- Foreign keys enabled per connection (`PRAGMA foreign_keys = ON`) and busy timeout set.
- No destructive schema change was applied to `campus_bridge.db`.

---

## 7. UI/UX problems found

- Two competing visual systems (legacy CSS + partial redesign CSS) loaded together; inconsistent spacing, rounded containers, gradients, and emoji/Font Awesome icons.
- Duplicate sidebars copied into each standalone template; inconsistent active states; no focus-visible styles; no reduced-motion handling.
- No empty states on most lists; raw JSON errors shown nowhere or as alerts; no inline validation feedback.
- No mobile navigation pattern (sidebars simply overlapped or collapsed without a backdrop/ARIA).
- Admin edit flows missing; faculty assignment management partial; room chat polled newest-first.
- Tables could overflow without a scroll container (and `.sr-only` inside tables caused document overflow).

All of the above were addressed in the redesign (design system in `static/css/design-system.css`, shared `layouts/app.html`, role nav partials, page scripts under `static/js/pages/`).

---

## 8. Deployment problems

- Vercel-style `/tmp` SQLite is ephemeral and per-instance — not production storage.
- No WSGI entry point (`wsgi.py`), no `Procfile`, no health endpoint, no CI workflow.
- `.env.example` started with a `[TEMPLATE]` line that breaks naive `.env` parsers; variables such as `COOKIE_SECURE`, `SEED_DEMO_DATA`, `DATABASE_PATH` were partially documented; README published demo credentials and described public demo accounts as if production-ready.
- Fixed: `wsgi.py`, `Procfile`, `/healthz`, GitHub Actions CI, rewritten `.env.example` (placeholders only), rewritten `README.md`, and `docs/DEPLOYMENT.md` recommending Gunicorn + Supabase PostgreSQL behind HTTPS.

---

## 9. Prioritized remediation plan and outcome

| Priority | Item | Outcome |
| --- | --- | --- |
| P0 | Remove public demo credentials; rotate | Done in code/docs; rotation is the operator's responsibility |
| P0 | CSRF protection for all state changes | Done |
| P0 | Server-side authorization on submissions, links, rooms, chat | Done |
| P0 | Session cookie hardening and expiry | Done |
| P0 | Versioned DB migrations; full Supabase schema with RLS | Done |
| P1 | Admin faculty edit/delete; assignment edit/delete; cohort totals | Done |
| P1 | Security headers + CSP with zero inline scripts | Done |
| P1 | Rate limits on auth, AI, chat, submissions | Done |
| P1 | Health endpoint + WSGI + CI | Done |
| P2 | Full UI redesign on one design system, responsive at 5 breakpoints | Done |
| P2 | Backend test expansion and Playwright E2E with responsive/console checks | Done (see TESTING_REPORT) |
| P2 | Documentation set | Done |

Remaining blockers are external credentials and infrastructure: live Judge0/Groq/Cohere/Gemini calls, a real Supabase project, and an actual deployment target. These are documented as BLOCKED with verification steps.
