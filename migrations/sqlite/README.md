# SQLite migrations

Local and test databases apply migrations automatically in `db.init_db()`.
Each migration is additive, runs once, and is recorded in the
`schema_migrations` table. Existing rows are never rewritten or dropped.

| Version | Name | Purpose |
| --- | --- | --- |
| 1 | `query_indexes` | Indexes for catalog, attendance, assignment, chat and solution queries. |
| 2 | `assignment_submission_comments` | Adds the optional `comments` column to `assignment_submissions`. |

To add a migration, append a `(version, name, [sql...])` tuple to
`SQLITE_MIGRATIONS` in `db.py`. Keep each statement additive and idempotent
where possible. For a new local database, `init_db()` creates the baseline
schema and then applies every migration in order.

Production uses Supabase PostgreSQL. Apply `supabase_schema.sql` in the
Supabase SQL editor; it is additive and safe to reapply. See
`docs/DEPLOYMENT.md` for the full procedure.
