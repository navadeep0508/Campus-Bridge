# Campus Bridge — Testing Report

Date: 2026-12-27
Environment: Windows, Git Bash, Python 3.15, Node v24.14.1, npm 11.11.0, Playwright 1.66.1 (Chromium), Flask 3.1.3.
Test databases: isolated temporary SQLite files per pytest test (`tmp_path`); disposable SQLite file `e2e/.tmp/e2e.sqlite3` for Playwright. No production data was used.

> Phase 0 note: the requested `unslop` skill was not available in this environment (only `frontend-design` and `web-design-guidelines` account skills exist; `.freebuff/` has no skills). It was not activated.

## 1. Summary

| Suite | Command | Passed | Failed | Skipped | Blocked |
| --- | --- | --- | --- | --- | --- |
| Backend (pytest) | `python -m pytest -q` | 45 | 0 | 0 | 0 |
| Frontend / E2E (Playwright, Chromium) | `npx playwright test` | 9 | 0 | 0 | 0 |
| **Total automated** | | **54** | **0** | **0** | **0** |

Blocked verification items (credentials/infrastructure unavailable; exercised only with mocks or failure-path tests):

1. Live Judge0 execution and grading (no `JUDGE0_API_KEY`).
2. Live Groq and Cohere AI responses (no keys).
3. Live Gemini `CodeReviewBot` request (local key present but live call not part of the automated suite; unit test verifies the missing-key error).
4. Live Supabase PostgreSQL schema/RLS execution and data round-trip (no project credentials).
5. Real production deployment, HTTPS/HSTS in a live environment, and database backup/restore drill.

Baseline before changes: **14 passed, 1 failed** (`test_modern_cohere_response_extracts_text` failed because a local `GROQ_API_KEY` from the environment took priority over the mocked Cohere client). That test was isolated from the environment and now passes.

## 2. Backend tests (pytest)

Files: `tests/test_application.py` (14 tests), `tests/test_security_and_workflows.py` (30 tests), `test_code_review.py` (1 test). Shared helpers in `tests/support.py` (a CSRF-aware test client, user factory, session login).

### `tests/test_application.py` (existing suite, 14 passed)
Course catalog seeding/idempotency; DB-verified role; attendance idempotency per class date; faculty timetable scoping and overlap prevention; leaderboard ordering on real points; code submission unavailable without execution key; points awarded once; identifier injection rejection; cross-origin write rejection; admin delete only removes students; modern Cohere response parsing; C++ language id mapping; Supabase compatibility adapter (`count`, `or_`); all templates compile and role pages render without 5xx.

### `tests/test_security_and_workflows.py` (30 passed)

Security and auth: hardened session cookie + bad credentials; no demo credentials + password-changed notice; login rate limit; logout clears session; password change validations and success; CSRF required for JSON and form posts; CSRF accepted as form field; CSRF mismatch rejected; cross-origin rejected; security headers and `no-store`; `/healthz` ok and database-failure 503; HTML error page vs JSON API errors; role escalation ignored/denied; unauthenticated redirect and JSON 401; student blocked from faculty/admin endpoints; public pages accessible; leaderboard escapes HTML.

Admin: faculty add/edit/delete, duplicate 409, section sync, new faculty can sign in; student add/edit/delete validation and cascades; `/admin/system` and `/profile`.

Assignments: validation (semester, deadline, missing fields, department mismatch), create/list/edit/delete, cross-faculty ownership 404/403, cohort visibility, submission link/comment persistence and validation, cross-cohort submission 403, submissions list with `cohort_total`, links access control.

Attendance: section guard, roster total sums multiple rows, invalid date/status rejected, outsider student rejected, idempotent update, student attendance percentage and admin rollup.

Coding: faculty assessment validation and creation, allowed-language enforcement, all-pass grading with mocked Judge0, points once, solved state and leaderboard; `/run` failure modes (not configured 503, unsupported language 400, oversize 413, timeout 504, connection error 502).

Rooms and chat: room create validation, join 404/400, page render, code save, message send, ascending history, non-participant 403 on read/write, leave deactivates empty room; chat role pairing, duplicate room reuse, outsider guard, directory scoping by role.

AI: 503 when unconfigured, 400 on empty input, success with mocked provider, 502 on provider failure, 429 when throttled.

Database: migrations recorded once (versions `[1, 2]`), comments column present, indexes present, idempotent re-run, `record_migration_version()` returns 2.

Timetable: student cannot write or open faculty timetable page; invalid semester 400; unassigned section 403.

### `test_code_review.py` (1 passed)
`CodeReviewBot` fails clearly without `GEMINI_API_KEY`.

## 3. End-to-end tests (Playwright)

Config: `playwright.config.js`; its `webServer` runs `python e2e/server.py` on `http://127.0.0.1:5057` with a fresh disposable DB, demo seeding enabled with a test-only password, `COOKIE_SECURE=false`, and all third-party keys blank. Tests run serially in Chromium.

### `e2e/specs/journeys.spec.js` (4 passed)

1. **Admin → Faculty → Student → Faculty review** (full lifecycle): admin signs in and adds a faculty account through the UI; new faculty signs in, creates an assignment; seeded student sees the assignment as "Not submitted", submits a link and note through the modal, page reloads showing "Submitted"; faculty opens submissions and sees `1 of 2 students`, the link, and the note; modal closes with Escape. No console errors.
2. **Admin creates student → student workspace**: admin adds a student; student signs in, dashboard shows their name and cohort, course catalog shows CSE101 "Programming Fundamentals", attendance shows the empty state, timetable, profile (email and roll number), and leaderboard load. No console errors.
3. **Student code room, chat, coding assessment**: student creates a room, lands on the room page, edits shared code, blur-saves it, reloads and confirms persistence, sends a room message and sees it, leaves the room; searches for faculty "john", starts a chat, sends a message and sees it as "You"; faculty publishes a coding assessment with a test case; student opens the assessment editor, submits code, and sees the handled "not configured" execution error (Judge0 is blank by design); closes the editor. Console errors filtered only for the expected 503 network log; all others asserted empty.
4. **Access control and headers in the browser**: anonymous `/home` redirects to `/login`; landing page returns CSP/`nosniff`/`SAMEORIGIN` headers; login page contains no demo credentials; student visiting `/dashboard/admin` and `/admin/system` is redirected to `/home`; student GET `/get_sections` returns 403; POST `/create_code_room` without CSRF returns 403; unknown URL returns the 404 error page.

### `e2e/specs/responsive.spec.js` (5 passed — 1440, 1366, 768, 390, 360 px)

For each viewport the suite signs in as each role and visits **30 pages** (public: landing, login, 404; student: dashboard, courses, compiler with problem, practice, tracks, Python track, attendance, assignments, timetable, coding assessments, code room, chat, leaderboard, profile, AI assistant, code review, career match, institution; faculty: dashboard, attendance, assignments, coding assessment, chat; admin: dashboard, faculty, students, system).

Each page check asserts:
- expected HTTP status (200; 404 only for the error page),
- no horizontal document overflow (>2px) and no visible element extending beyond the viewport outside a scroll container,
- no browser console errors or page errors (404 document response excluded only for the intentional 404 page),
- a full-page screenshot is captured.

Results: **5 passed**, **150 screenshots** written to `e2e/artifacts/screenshots/{1440,1366,768,390,360}/<page>.png`.

Defects found and fixed during this suite:
- `.sr-only` text inside admin table headers extended document scroll width by up to 315px at 360px (admin faculty/students). Fixed with visible column headers and anchored/clipped `.sr-only`.
- Missing styles for chat layout/messages, toolbar rows, admin row actions, attendance toggle, test-case cards, and `[hidden]` override on `.chat-composer`. Added to `design-system.css`.
- Auth brand panel used an off-palette lavender gradient; replaced with the warm neutral surface token.

## 4. Manual / visual review

Screenshots were reviewed at 1440, 768, 390, and 360 px for: landing, login, student dashboard, courses, compiler, coding assessments, student chat, code rooms, admin students, admin system, faculty assignments, and the 404 page. Layouts are consistent with the teal/cream editorial design system, tables scroll within their wrapper on narrow screens, forms stay usable at 360px, and no gradients or invented metrics are used (dashboard statistics come from the database; empty states show when there is no data).

Not inspected visually: every one of the 150 screenshots was not opened by hand; all were checked programmatically for overflow and console errors, and a representative subset across roles and widths was reviewed as images.

## 5. Final validation commands and output (final run)

```
$ python -m pytest -q
45 passed in 28.56s

$ python -c "import wsgi; print('wsgi ok:', wsgi.app.name)"
wsgi ok: app

$ npx playwright test --reporter=list
Running 9 tests using 1 worker
  ok 1 ... admin creates faculty, faculty creates assignment, student submits, faculty reviews (9.0s)
  ok 2 ... admin creates a student and the student sees their cohort workspace (5.2s)
  ok 3 ... student uses code room, chat, and a faculty coding assessment (5.9s)
  ok 4 ... access control, error pages, and security headers hold in the browser (2.7s)
  ok 5 ... viewport 1440px ... (31.8s)
  ok 6 ... viewport 1366px ... (31.4s)
  ok 7 ... viewport 768px ... (30.6s)
  ok 8 ... viewport 390px ... (30.4s)
  ok 9 ... viewport 360px ... (30.3s)
  9 passed (3.0m)
```

Note: the warning `SECRET_KEY is not set; using a random key` during the bare `import wsgi` check is expected when no environment is configured; production sets `SECRET_KEY`.

## 6. Blocked verification procedures

See `docs/DEPLOYMENT.md` §9 for the exact procedure for Judge0, Groq, Cohere, Gemini, and Supabase. None of these were verified against live services; only configured/missing-key behavior, error handling, and mocked success paths were tested.

## 7. Not tested

- Real mobile browsers (iOS Safari/Android Chrome); only Chromium viewports were tested.
- Load/concurrency testing with multiple Gunicorn workers and Supabase; rate limits are in-memory and per process.
- Screen-reader sessions; accessibility was checked by markup review (labels, ARIA attributes, skip link, focus styles) and automated role/text queries, not by an assistive-technology audit.
- Email delivery/password reset (feature does not exist; administrator-mediated).
- Automated dependency vulnerability scan (no scanner installed/offline constraint); run `pip-audit` / `npm audit` in CI before release.
