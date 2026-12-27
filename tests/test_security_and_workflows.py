"""Security, role, and workflow tests for Campus Bridge."""
import json
import re
import secrets

import bcrypt
import pytest

import app as application
import db as database
from support import CsrfTestClient, add_user, login_session


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "campus-test.sqlite3")
    database.init_db()
    application.app.config.update(TESTING=True, SECRET_KEY="test-secret", SESSION_COOKIE_SECURE=False)
    application.app.test_client_class = CsrfTestClient
    application._rate_events.clear()
    application._login_attempts.clear()
    application._last_execution_by_client.clear()
    return application.app.test_client()


@pytest.fixture
def raw_client(client):
    """A client that does not add CSRF tokens automatically."""
    from flask.testing import FlaskClient
    return FlaskClient(application.app)


def rows(table, **filters):
    query = application.supabase.table(table).select("*")
    for key, value in filters.items():
        query = query.eq(key, value)
    return query.execute().data


def login(client, email, password="test-password-long"):
    return client.post("/login", data={"email": email, "password": password})


# --------------------------------------------------------------------------- #
# Authentication and session security
# --------------------------------------------------------------------------- #

def test_login_flow_sets_hardened_cookie_and_rejects_bad_credentials(client):
    add_user("flow@example.test", "student", name="Flow Student")

    bad = login(client, "flow@example.test", "wrong-password-long")
    assert bad.status_code == 401
    assert b"Invalid credentials" in bad.data

    good = login(client, "FLOW@example.test")
    assert good.status_code == 302
    cookie = good.headers.get("Set-Cookie", "")
    assert "cb_session=" in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=Lax" in cookie
    with client.session_transaction() as session:
        assert session.get("role") == "student"
        assert session.get("csrf_token")


def test_login_page_has_no_demo_credentials_and_shows_password_notice(client):
    page = client.get("/login")
    assert page.status_code == 200
    body = page.data.decode()
    assert "CampusBridgeStudent2026" not in body
    assert "admin@gmail.com" not in body
    assert "Demo credentials" not in body

    changed = client.get("/login?changed=1").data.decode()
    assert "Your password was updated" in changed


def test_login_is_rate_limited(client):
    add_user("throttle@example.test", "student")
    for _ in range(10):
        assert login(client, "throttle@example.test", "incorrect-password").status_code == 401
    blocked = login(client, "throttle@example.test", "incorrect-password")
    assert blocked.status_code == 429


def test_logout_clears_session(client):
    student = add_user("logout@example.test", "student")
    login_session(client, student)
    assert client.get("/home").status_code == 200
    response = client.post("/logout")
    assert response.status_code == 302
    with client.session_transaction() as session:
        assert "user_id" not in session


def test_password_change_validations_and_success(client):
    student = add_user("password@example.test", "student")
    login_session(client, student)

    wrong_old = client.post("/update_password", data={
        "old-password": "not-the-password", "new-password": "brand-new-password-1", "confirm-password": "brand-new-password-1"})
    assert wrong_old.status_code == 400

    mismatch = client.post("/update_password", data={
        "old-password": "test-password-long", "new-password": "brand-new-password-1", "confirm-password": "different-password-1"})
    assert mismatch.status_code == 400

    same = client.post("/update_password", data={
        "old-password": "test-password-long", "new-password": "test-password-long", "confirm-password": "test-password-long"})
    assert same.status_code == 400

    short = client.post("/update_password", data={
        "old-password": "test-password-long", "new-password": "short", "confirm-password": "short"})
    assert short.status_code == 400

    ok = client.post("/update_password", data={
        "old-password": "test-password-long", "new-password": "brand-new-password-1", "confirm-password": "brand-new-password-1"})
    assert ok.status_code == 302
    assert ok.headers["Location"].endswith("/login?changed=1")
    with client.session_transaction() as session:
        assert "user_id" not in session

    assert login(client, "password@example.test", "test-password-long").status_code == 401
    assert login(client, "password@example.test", "brand-new-password-1").status_code == 302


# --------------------------------------------------------------------------- #
# CSRF, origin checks, headers, errors
# --------------------------------------------------------------------------- #

def test_state_changes_require_csrf_token(raw_client):
    student = add_user("csrf@example.test", "student")
    with raw_client.session_transaction() as session:
        session["user_id"] = student["id"]
        session["role"] = "student"

    api_attempt = raw_client.post("/mark_attendance", json={"section": "A", "date": "2026-01-01", "attendance": []})
    assert api_attempt.status_code == 403
    assert "error" in api_attempt.get_json()

    form_attempt = raw_client.post("/login", data={"email": "csrf@example.test", "password": "test-password-long"})
    assert form_attempt.status_code == 403
    assert b"Session expired" in form_attempt.data


def test_csrf_token_accepted_as_form_field(raw_client):
    add_user("formtoken@example.test", "student")
    page = raw_client.get("/login")
    assert page.status_code == 200
    with raw_client.session_transaction() as session:
        token = session["csrf_token"]
    response = raw_client.post("/login", data={
        "_csrf_token": token, "email": "formtoken@example.test", "password": "test-password-long"})
    assert response.status_code == 302


def test_csrf_token_mismatch_rejected(raw_client):
    with raw_client.session_transaction() as session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    response = raw_client.post("/login", data={"_csrf_token": "wrong", "email": "a@b.test", "password": "x"}, headers={"X-CSRF-Token": "wrong"})
    assert response.status_code == 403


def test_cross_origin_writes_are_rejected(client):
    response = client.post("/login", data={"email": "a@example.test", "password": "incorrect"}, headers={"Origin": "https://attacker.example"})
    assert response.status_code == 403
    assert b"Cross-origin" in response.data


def test_security_headers_and_cache_policy(client):
    landing = client.get("/")
    assert landing.status_code == 200
    assert "script-src 'self' https://unpkg.com" in landing.headers["Content-Security-Policy"]
    assert landing.headers["X-Content-Type-Options"] == "nosniff"
    assert landing.headers["X-Frame-Options"] == "SAMEORIGIN"
    assert landing.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "Permissions-Policy" in landing.headers

    student = add_user("headers@example.test", "student")
    login_session(client, student)
    home = client.get("/home")
    assert home.headers.get("Cache-Control") == "no-store"


def test_healthz_reports_status_and_handles_database_failure(client, monkeypatch):
    ok = client.get("/healthz")
    assert ok.status_code == 200
    payload = ok.get_json()
    assert payload["status"] == "ok"
    assert payload["database"] == "sqlite"
    assert payload["schema_version"] >= 2

    class Broken:
        def table(self, *_args, **_kwargs):
            raise RuntimeError("database offline")

    monkeypatch.setattr(application, "supabase", Broken())
    failed = client.get("/healthz")
    assert failed.status_code == 503
    assert failed.get_json()["status"] == "error"


def test_error_responses_are_html_for_pages_and_json_for_api(client):
    missing = client.get("/this-page-does-not-exist")
    assert missing.status_code == 404
    assert b"Page not found" in missing.data
    assert b"Traceback" not in missing.data

    student = add_user("errors@example.test", "student")
    login_session(client, student)
    api_missing = client.get("/problem/999")
    assert api_missing.status_code == 404
    assert api_missing.get_json()["error"]
    unconfigured = client.post("/run", json={"code": "", "language": "unknown"})
    assert unconfigured.status_code == 503
    assert "error" in unconfigured.get_json()


# --------------------------------------------------------------------------- #
# Authorization
# --------------------------------------------------------------------------- #

def test_role_is_verified_against_database_and_escalation_fails(client):
    student = add_user("escalate@example.test", "student", semester="1")
    login_session(client, student)  # helper stores role "admin" in the session

    assert client.get("/dashboard/admin").status_code == 302
    assert client.post("/add_student", json={"name": "x"}).status_code == 403
    assert client.delete("/delete_student/1").status_code == 403
    assert client.get("/faculty/admin").status_code == 302
    with client.session_transaction() as session:
        assert session["role"] == "student"


def test_unauthenticated_access_redirects_or_returns_401(client):
    assert client.get("/home").status_code == 302
    for path in ("/get_sections", "/get_students?section=A", "/get_room_messages/1", "/get_assignment_submissions/1"):
        response = client.get(path)
        assert response.status_code == 401, path
        assert "error" in response.get_json()
    assert client.post("/create_code_room", json={"name": "x", "language": "python"}).status_code == 401


def test_student_cannot_use_faculty_or_admin_endpoints(client):
    student = add_user("boundary@example.test", "student", section="A")
    login_session(client, student)
    assert client.get("/get_sections").status_code == 403
    assert client.get("/get_students?section=A").status_code == 403
    assert client.get("/get_faculty_assignments").status_code == 403
    assert client.post("/faculty/assignments", data={"subject": "x"}).status_code == 403
    assert client.post("/mark_attendance", json={"section": "A", "date": "2026-01-01", "attendance": [{"student_id": 1, "status": "present"}]}).status_code == 403
    assert client.get("/faculty/admin").status_code == 302
    assert client.get("/admin/system").status_code == 302


def test_anonymous_pages_are_public(client):
    assert client.get("/").status_code == 200
    assert client.get("/login").status_code == 200


# --------------------------------------------------------------------------- #
# Admin account management
# --------------------------------------------------------------------------- #

def test_admin_faculty_crud_and_duplicate_handling(client):
    admin = add_user("people-admin@example.test", "admin")
    login_session(client, admin)

    payload = {
        "name": "Dr. Rao", "email": "Dr.Rao@example.test", "password": "faculty-password-1",
        "roll_number": "FAC-01", "branch": "CSE", "subject": "Algorithms", "sections": "A, B",
    }
    created = client.post("/add_faculty", json=payload)
    assert created.status_code == 200 and created.get_json()["success"] is True
    faculty = rows("users", email="dr.rao@example.test")[0]
    assert sorted(row["section"] for row in rows("faculty_sections", faculty_id=faculty["id"])) == ["A", "B"]
    assert faculty["password"] != payload["password"]

    duplicate = client.post("/add_faculty", json=payload)
    assert duplicate.status_code == 409

    short_password = client.post("/add_faculty", json={**payload, "email": "short@example.test", "password": "short"})
    assert short_password.status_code == 400

    updated = client.put(f"/edit_faculty/{faculty['id']}", json={
        "name": "Dr. Rao Kumar", "email": "dr.rao@example.test", "roll_number": "FAC-01",
        "branch": "CSE", "subject": "Systems", "sections": "C",
    })
    assert updated.status_code == 200 and updated.get_json()["success"] is True
    changed = rows("users", id=faculty["id"])[0]
    assert changed["subject"] == "Systems" and changed["name"] == "Dr. Rao Kumar"
    assert [row["section"] for row in rows("faculty_sections", faculty_id=faculty["id"])] == ["C"]

    page = client.get("/faculty/admin")
    assert page.status_code == 200
    assert b"Dr. Rao Kumar" in page.data

    # The new faculty member can sign in with the password chosen by the admin.
    other = application.app.test_client()
    other.test_client_class = CsrfTestClient
    assert login(other, "dr.rao@example.test", "faculty-password-1").status_code == 302

    deleted = client.delete(f"/delete_faculty/{faculty['id']}")
    assert deleted.status_code == 200
    assert rows("users", id=faculty["id"]) == []
    assert rows("faculty_sections", faculty_id=faculty["id"]) == []
    assert client.delete(f"/delete_faculty/{faculty['id']}").status_code == 404


def test_admin_student_crud_validation(client):
    admin = add_user("student-admin@example.test", "admin")
    login_session(client, admin)

    base = {
        "name": "New Learner", "email": "Learner@Example.test", "password": "student-password-1",
        "roll_number": "23-CSE-01", "branch": "CSE", "section": "A", "semester": "1",
    }
    assert client.post("/add_student", json={**base, "semester": "9"}).status_code == 400
    assert client.post("/add_student", json={**base, "email": "not-an-email"}).status_code == 400
    assert client.post("/add_student", json={**base, "password": "tiny"}).status_code == 400
    created = client.post("/add_student", json=base)
    assert created.status_code == 200
    student = rows("users", email="learner@example.test")[0]
    assert rows("attendance", student_id=student["id"])

    duplicate = client.post("/add_student", json=base)
    assert duplicate.status_code == 409

    edited = client.put(f"/edit_student/{student['id']}", json={
        "name": "Renamed Learner", "email": "learner@example.test", "roll_number": "23-CSE-01",
        "branch": "CSE", "section": "B", "semester": "2",
    })
    assert edited.status_code == 200
    updated = rows("users", id=student["id"])[0]
    assert updated["name"] == "Renamed Learner" and updated["section"] == "B" and updated["semester"] == "2"

    bad_edit = client.put(f"/edit_student/{student['id']}", json={**base, "name": "x", "semester": "0", "email": "learner@example.test"})
    assert bad_edit.status_code == 400

    page = client.get("/students/admin")
    assert page.status_code == 200 and b"Renamed Learner" in page.data

    # Faculty accounts cannot be deleted through the student endpoint.
    faculty = add_user("not-a-student@example.test", "faculty")
    assert client.delete(f"/delete_student/{faculty['id']}").status_code == 404
    assert client.delete(f"/delete_student/{student['id']}").status_code == 200
    assert rows("users", id=student["id"]) == []


def test_admin_system_and_profile_pages(client):
    admin = add_user("system-admin@example.test", "admin", name="System Admin")
    login_session(client, admin)
    system = client.get("/admin/system")
    assert system.status_code == 200
    assert b"SQLite" in system.data
    assert b"Schema version" in system.data

    profile = client.get("/profile")
    assert profile.status_code == 200
    assert b"system-admin@example.test" in profile.data
    assert b"System Admin" in profile.data


def test_leaderboard_escapes_html_in_names(client):
    student = add_user("xss@example.test", "student", name="<script>alert(1)</script>", points=5)
    login_session(client, student)
    page = client.get("/student%20leaderboard")
    assert page.status_code == 200
    assert b"<script>alert(1)</script>" not in page.data
    assert b"&lt;script&gt;alert(1)&lt;/script&gt;" in page.data


# --------------------------------------------------------------------------- #
# Assignments
# --------------------------------------------------------------------------- #

def test_assignment_lifecycle_cohort_rules_and_submissions(client):
    admin = add_user("lifecycle-admin@example.test", "admin")
    faculty = add_user("lifecycle-faculty@example.test", "faculty", branch="CSE", name="Prof. CSE")
    other_faculty = add_user("other-faculty@example.test", "faculty", branch="CSE")
    student = add_user("cse-s1@example.test", "student", branch="CSE", semester="1", section="A", roll_number="R-01", name="CSE One")
    senior = add_user("cse-s3@example.test", "student", branch="CSE", semester="3", section="A", roll_number="R-03", name="CSE Three")
    ece_student = add_user("ece-s1@example.test", "student", branch="ECE", semester="1", section="A", roll_number="R-05", name="ECE One")
    application.supabase.table("faculty_sections").insert({"faculty_id": faculty["id"], "section": "A"}).execute()
    login_session(client, faculty)

    valid = {"subject": "Linked Lists", "year": "1", "branch": "CSE", "deadline": "2026-12-31T23:59", "description": "Implement a singly linked list."}
    assert client.post("/faculty/assignments", data={**valid, "branch": "ECE"}).status_code == 403
    assert client.post("/faculty/assignments", data={**valid, "year": "9"}).status_code == 400
    assert client.post("/faculty/assignments", data={**valid, "deadline": "not-a-date"}).status_code == 400
    assert client.post("/faculty/assignments", data={"subject": "Incomplete"}).status_code == 400
    created = client.post("/faculty/assignments", data=valid)
    assert created.status_code == 200
    assignment_id = created.get_json()["assessment_id"]

    listed = client.get("/get_faculty_assignments").get_json()["assignments"]
    assert [item["id"] for item in listed] == [assignment_id]
    assert listed[0]["deadline"] == "2026-12-31 23:59"

    updated = client.put(f"/faculty/assignments/{assignment_id}", data={**valid, "description": "Updated description"})
    assert updated.status_code == 200
    assert rows("assessments", id=assignment_id)[0]["description"] == "Updated description"

    login_session(client, other_faculty)
    assert client.put(f"/faculty/assignments/{assignment_id}", data=valid).status_code == 404
    assert client.delete(f"/faculty/assignments/{assignment_id}").status_code == 404
    assert client.get(f"/get_assignment_submissions/{assignment_id}").status_code == 403

    login_session(client, student)
    page = client.get("/student/assignments")
    assert page.status_code == 200 and b"Linked Lists" in page.data
    assert b"Not submitted" in page.data

    link = client.post("/submit_assignment", json={"assignment_id": assignment_id, "drive_link": "https://drive.example.com/work", "comments": "Done early"})
    assert link.status_code == 200
    submission = rows("assignment_submissions", assessment_id=assignment_id)[0]
    assert submission["comments"] == "Done early" and submission["roll_number"] == "R-01"

    bad_link = client.post("/submit_assignment", json={"assignment_id": assignment_id, "drive_link": "javascript:alert(1)"})
    assert bad_link.status_code == 400
    assert client.post("/submit_assignment", json={"assignment_id": assignment_id, "drive_link": "https://ok.example.com", "comments": "x" * 1001}).status_code == 400
    assert client.get("/student/assignments").data.count(b"Submitted") >= 1

    login_session(client, senior)
    assert b"Linked Lists" not in client.get("/student/assignments").data
    assert client.post("/submit_assignment", json={"assignment_id": assignment_id, "drive_link": "https://drive.example.com/senior"}).status_code == 403

    login_session(client, ece_student)
    assert b"Linked Lists" not in client.get("/student/assignments").data
    assert client.post("/submit_assignment", json={"assignment_id": assignment_id, "drive_link": "https://drive.example.com/ece"}).status_code == 403

    assert client.get(f"/get_assessment_links/{assignment_id}").status_code == 403

    login_session(client, other_faculty)
    assert client.get(f"/get_assessment_links/{assignment_id}").status_code == 403

    login_session(client, faculty)
    review = client.get(f"/get_assignment_submissions/{assignment_id}")
    assert review.status_code == 200
    data = review.get_json()
    assert len(data["submissions"]) == 1 and data["cohort_total"] == 1
    assert client.get(f"/get_assessment_links/{assignment_id}").status_code == 200

    deleted = client.delete(f"/faculty/assignments/{assignment_id}")
    assert deleted.status_code == 200
    assert rows("assessments", id=assignment_id) == []
    assert rows("assignment_submissions", assessment_id=assignment_id) == []


# --------------------------------------------------------------------------- #
# Attendance
# --------------------------------------------------------------------------- #

def test_attendance_rollup_and_section_guard(client):
    faculty = add_user("att-faculty@example.test", "faculty")
    outsider = add_user("att-outsider@example.test", "student", section="Z")
    student = add_user("att-student@example.test", "student", section="A", name="Attend Student")
    application.supabase.table("faculty_sections").insert({"faculty_id": faculty["id"], "section": "A"}).execute()
    application.supabase.table("attendance").insert({"student_id": student["id"], "section": "A", "attended_classes": 6, "total_classes": 8}).execute()
    application.supabase.table("attendance").insert({"student_id": student["id"], "section": "A", "attended_classes": 3, "total_classes": 4}).execute()
    login_session(client, faculty)

    assert client.get("/get_sections").get_json() == ["A"]
    assert client.get("/get_students?section=B").status_code == 403
    roster = client.get("/get_students?section=A").get_json()
    assert roster[0]["attendance"] == "9/12"

    bad_date = client.post("/mark_attendance", json={"section": "A", "date": "23-10-2026", "attendance": [{"student_id": student["id"], "status": "present"}]})
    assert bad_date.status_code == 400
    outsider_attempt = client.post("/mark_attendance", json={"section": "A", "date": "2026-10-23", "attendance": [{"student_id": outsider["id"], "status": "present"}]})
    assert outsider_attempt.status_code == 403
    bad_status = client.post("/mark_attendance", json={"section": "A", "date": "2026-10-23", "attendance": [{"student_id": student["id"], "status": "late"}]})
    assert bad_status.status_code == 400

    ok = client.post("/mark_attendance", json={"section": "A", "date": "2026-10-23", "attendance": [{"student_id": student["id"], "status": "present"}]})
    assert ok.status_code == 200
    assert client.get("/get_students?section=A").get_json()[0]["attendance"] == "10/13"

    login_session(client, student)
    page = client.get("/attendance")
    assert page.status_code == 200
    assert b"10/13" in page.data
    assert b"76.92%" in page.data

    admin = add_user("att-admin@example.test", "admin")
    login_session(client, admin)
    admin_page = client.get("/students/admin")
    assert b"Attend Student" in admin_page.data
    assert b"76.92" in admin_page.data


# --------------------------------------------------------------------------- #
# Coding assessments
# --------------------------------------------------------------------------- #

def test_coding_assessment_creation_and_solving(client, monkeypatch):
    monkeypatch.setitem(application.JUDGE0_API_HEADERS, "x-rapidapi-key", "test-key")
    monkeypatch.setattr(application, "_execution_rate_limit", lambda: None)
    faculty = add_user("ca-faculty@example.test", "faculty")
    student = add_user("ca-student@example.test", "student", points=0, roll_number="CA-1", name="Coder")
    login_session(client, faculty)

    invalid = client.post("/faculty/coding_assessment", data={
        "title": "Echo", "description": "Print the input", "difficulty": "medium", "points": "60",
        "time_limit": "10", "memory_limit": "128", "languages[]": ["python"],
        "test_inputs[]": ["hello"], "test_outputs[]": [],
    })
    assert invalid.status_code == 400 and b"Add between 1 and 10 complete test cases" in invalid.data

    created = client.post("/faculty/coding_assessment", data={
        "title": "Echo", "description": "Print the input", "input_format": "text", "output_format": "text",
        "difficulty": "medium", "points": "60", "time_limit": "10", "memory_limit": "128",
        "languages[]": ["python"], "test_inputs[]": ["hello", "world"], "test_outputs[]": ["hello", "world"],
    })
    assert created.status_code == 200 and b"Assessment created successfully" in created.data
    assessment = rows("coding_assessments", title="Echo")[0]
    assert len(rows("assessment_test_cases", assessment_id=assessment["id"])) == 2

    login_session(client, student)
    page = client.get("/student_coding_assesment")
    assert page.status_code == 200 and b"Echo" in page.data and b"Not solved" in page.data

    class FakeResponse:
        def __init__(self, body):
            self.body = body

        def raise_for_status(self):
            pass

        def json(self):
            return self.body

    tokens = {}

    def fake_post(_url, **kwargs):
        token = str(len(tokens))
        tokens[token] = kwargs["json"]["stdin"]
        return FakeResponse({"token": token})

    def fake_get(url, **_kwargs):
        output = tokens[url.rsplit("/", 1)[-1]]
        return FakeResponse({"stdout": output, "status": {"id": 3, "description": "Accepted"}})

    monkeypatch.setattr(application.requests, "post", fake_post)
    monkeypatch.setattr(application.requests, "get", fake_get)

    disallowed = client.post("/submit_assessment", json={"assessment_id": assessment["id"], "code": "print(input())", "language": "c"})
    assert disallowed.status_code == 400

    expected_inputs = {"hello": "hello", "world": "world"}
    monkeypatch.setattr(application.time, "sleep", lambda _seconds: None)
    first = client.post("/submit_assessment", json={"assessment_id": assessment["id"], "code": "print(input())", "language": "python"})
    assert first.status_code == 200
    result = first.get_json()
    assert result["all_passed"] is True and result["points_earned"] == 60 and result["already_solved"] is False
    assert len(result["results"]) == 2 and all(item["passed"] for item in result["results"])

    second = client.post("/submit_assessment", json={"assessment_id": assessment["id"], "code": "print(input())", "language": "python"})
    assert second.get_json()["points_earned"] == 0 and second.get_json()["already_solved"] is True
    assert rows("users", id=student["id"])[0]["points"] == 60

    solved_page = client.get("/student_coding_assesment")
    assert b"Solved" in solved_page.data
    leaderboard = client.get("/student%20leaderboard")
    assert b"#1" in leaderboard.data and b"60" in leaderboard.data


def test_run_endpoint_failure_modes(client, monkeypatch):
    student = add_user("runner@example.test", "student")
    login_session(client, student)
    monkeypatch.setattr(application, "_execution_rate_limit", lambda: None)
    monkeypatch.setitem(application.JUDGE0_API_HEADERS, "x-rapidapi-key", "")

    assert client.post("/run", json={"code": "print(1)", "language": "python"}).status_code == 503
    monkeypatch.setitem(application.JUDGE0_API_HEADERS, "x-rapidapi-key", "test-key")
    assert client.post("/run", json={"code": "print(1)", "language": "ruby"}).status_code == 400
    assert client.post("/run", json={"code": "print(1)", "language": "python", "input": "x" * 10001}).status_code == 413

    def timeout_post(*_args, **_kwargs):
        raise application.requests.exceptions.Timeout()

    monkeypatch.setattr(application.requests, "post", timeout_post)
    timed_out = client.post("/run", json={"code": "print(1)", "language": "python"})
    assert timed_out.status_code == 504

    def broken_post(*_args, **_kwargs):
        raise application.requests.exceptions.ConnectionError()

    monkeypatch.setattr(application.requests, "post", broken_post)
    assert client.post("/run", json={"code": "print(1)", "language": "python"}).status_code == 502


# --------------------------------------------------------------------------- #
# Code rooms and chat
# --------------------------------------------------------------------------- #

def test_code_room_lifecycle_and_participant_guard(client):
    owner = add_user("room-owner@example.test", "student", name="Room Owner")
    outsider = add_user("room-outsider@example.test", "student", name="Outsider")
    login_session(client, owner)

    assert client.post("/create_code_room", json={"name": "", "language": "python"}).status_code == 400
    assert client.post("/create_code_room", json={"name": "Team", "language": "fortran"}).status_code == 400
    created = client.post("/create_code_room", json={"name": "Team Room", "language": "python"})
    assert created.status_code == 200
    room_id = created.get_json()["room"]["id"]

    joined = client.post(f"/join_code_room/{room_id}")
    assert joined.status_code == 200 and joined.get_json()["redirect"].endswith(f"/code_room_page/{room_id}")
    assert client.post("/join_code_room/99999").status_code == 404
    assert client.post("/join_code_room/not-a-number").status_code == 400

    page = client.get(f"/code_room_page/{room_id}")
    assert page.status_code == 200 and b"Team Room" in page.data

    assert client.post(f"/update_code/{room_id}", json={"code": "print('shared')"}).status_code == 200
    assert rows("code_rooms", id=room_id)[0]["code"] == "print('shared')"
    sent = client.post(f"/send_code_room_message/{room_id}", json={"message": "Hello room"})
    assert sent.status_code == 200 and sent.get_json()["data"]["user_name"] == "Room Owner"
    assert client.post(f"/send_code_room_message/{room_id}", json={"message": "   "}).status_code == 400

    messages = client.get(f"/get_room_messages/{room_id}").get_json()["messages"]
    assert [m["message"] for m in messages] == ["Hello room"]
    assert messages[0]["sender_name"] == "Room Owner"

    login_session(client, outsider)
    assert client.post(f"/update_code/{room_id}", json={"code": "hack"}).status_code == 403
    assert client.get(f"/get_room_messages/{room_id}").status_code == 403
    assert client.post(f"/send_code_room_message/{room_id}", json={"message": "intrude"}).status_code == 403

    login_session(client, owner)
    listing = client.get("/code_room")
    assert listing.status_code == 200 and b"Team Room" in listing.data
    assert client.post(f"/leave_code_room/{room_id}").status_code == 200
    assert rows("code_rooms", id=room_id)[0]["is_active"] in (0, False)
    assert client.get(f"/get_room_messages/{room_id}").status_code == 403


def test_chat_rooms_roles_and_outsider_guard(client):
    student = add_user("chat-student@example.test", "student", name="Chat Student")
    other_student = add_user("chat-other@example.test", "student", name="Other Student")
    faculty = add_user("chat-faculty@example.test", "faculty", name="Chat Faculty")
    login_session(client, student)

    directory = client.post("/get_users", data={"search_term": "Chat"}).get_json()
    assert {row["id"] for row in directory} == {faculty["id"]}

    wrong_role = client.post("/create_chat_room", data={"other_user_id": other_student["id"]})
    assert wrong_role.status_code == 403
    assert client.post("/create_chat_room", data={"other_user_id": student["id"]}).status_code == 403
    missing = client.post("/create_chat_room", data={"other_user_id": 99999})
    assert missing.status_code == 404

    created = client.post("/create_chat_room", data={"other_user_id": faculty["id"]})
    assert created.status_code == 200 and created.get_json()["status"] == "success"
    room_id = created.get_json()["room_id"]
    again = client.post("/create_chat_room", data={"other_user_id": faculty["id"]}).get_json()
    assert again["room_id"] == room_id

    assert client.post("/send_chat_message", data={"room_id": room_id, "message": "Hello professor"}).get_json()["status"] == "success"
    assert client.post("/send_chat_message", data={"room_id": room_id, "message": ""}).status_code == 400

    chat_page = client.get("/chat")
    assert chat_page.status_code == 200 and b"Chat Faculty" in chat_page.data

    login_session(client, other_student)
    assert client.get(f"/get_chat_messages/{room_id}").status_code == 403
    assert client.post("/send_chat_message", data={"room_id": room_id, "message": "intrude"}).status_code == 403
    assert client.get("/chat").status_code == 200 and b"Chat Faculty" not in client.get("/chat").data

    login_session(client, faculty)
    faculty_page = client.get("/faculty_chat")
    assert faculty_page.status_code == 200 and b"Chat Student" in faculty_page.data
    messages = client.get(f"/get_chat_messages/{room_id}").get_json()["messages"]
    assert len(messages) == 1 and messages[0]["sender_name"] == "Chat Student"
    assert client.post("/send_chat_message", data={"room_id": room_id, "message": "Hello student"}).get_json()["status"] == "success"
    faculty_directory = client.post("/get_users", data={"search_term": ""}).get_json()
    assert {row["role"] for row in faculty_directory} == {"student"}
    forbidden = client.post("/create_faculty_chat_room", data={"student_id": other_student["id"], "faculty_id": other_student["id"]})
    assert forbidden.status_code == 403


# --------------------------------------------------------------------------- #
# AI integrations
# --------------------------------------------------------------------------- #

def test_ai_endpoints_fail_gracefully_when_unconfigured(client, monkeypatch):
    student = add_user("ai-student@example.test", "student")
    login_session(client, student)
    monkeypatch.setattr(application, "GROQ_API_KEY", "")
    monkeypatch.setattr(application, "co", None)

    solve = client.post("/solve", data={"question": "Reverse a string"})
    assert solve.status_code == 503 and b"not configured" in solve.data
    assert client.post("/solve", data={"question": ""}).status_code == 400

    review = client.post("/api/review", data={"code": "print(1)", "language": "python"})
    assert review.status_code == 503 and "error" in review.get_json()
    assert client.post("/api/review", data={"code": "", "language": "python"}).status_code == 400

    recommend = client.post("/recommend", data={"skills": "Python, SQL"})
    assert recommend.status_code == 503 and b"not configured" in recommend.data
    assert client.post("/recommend", data={"skills": ""}).status_code == 400


def test_ai_endpoints_rate_limited_and_errors_handled(client, monkeypatch):
    student = add_user("ai-limit@example.test", "student")
    login_session(client, student)
    monkeypatch.setattr(application, "GROQ_API_KEY", "test-key")

    def fake_ai(prompt, max_tokens=500, temperature=0.7):
        return "Mocked provider answer"

    monkeypatch.setattr(application, "generate_with_ai", fake_ai)
    feedback = client.post("/api/review", data={"code": "print(1)", "language": "python"})
    assert feedback.status_code == 200 and feedback.get_json()["feedback"] == "Mocked provider answer"
    solved = client.post("/solve", data={"question": "How do loops work?"})
    assert solved.status_code == 200 and b"Mocked provider answer" in solved.data
    rec = client.post("/recommend", data={"skills": "Python"})
    assert rec.status_code == 200 and b"Mocked provider answer" in rec.data

    def failing_ai(*_args, **_kwargs):
        raise RuntimeError("provider down")

    monkeypatch.setattr(application, "generate_with_ai", failing_ai)
    assert client.post("/api/review", data={"code": "print(1)", "language": "python"}).status_code == 502

    application._rate_events.clear()
    monkeypatch.setattr(application, "_rate_limited", lambda *_args, **_kwargs: True)
    assert client.post("/api/review", data={"code": "print(1)", "language": "python"}).status_code == 429
    assert client.post("/solve", data={"question": "x"}).status_code == 429
    assert client.post("/recommend", data={"skills": "x"}).status_code == 429


# --------------------------------------------------------------------------- #
# Database migrations
# --------------------------------------------------------------------------- #

def test_migrations_are_recorded_and_idempotent(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DB_PATH", tmp_path / "migration-test.sqlite3")
    database.init_db()
    database.init_db()
    with database._get_connection() as conn:
        versions = [row["version"] for row in conn.execute("SELECT version FROM schema_migrations ORDER BY version")]
        columns = [row["name"] for row in conn.execute("PRAGMA table_info(assignment_submissions)")]
        indexes = [row["name"] for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'index'")]
    assert versions == [1, 2]
    assert "comments" in columns
    assert "idx_submissions_assessment" in indexes
    assert database.record_migration_version() == 2


def test_timetable_rejects_student_role_and_cross_role_isolation(client):
    faculty = add_user("tt-faculty@example.test", "faculty")
    student = add_user("tt-student@example.test", "student", semester="2", section="B")
    application.supabase.table("faculty_sections").insert({"faculty_id": faculty["id"], "section": "B"}).execute()
    login_session(client, student)
    assert client.post("/timetable/faculty", data={"subject": "X"}).status_code == 403
    assert client.get("/timetable/faculty").status_code == 302

    login_session(client, faculty)
    bad = client.post("/timetable/faculty", data={
        "subject": "Maths", "semester": "9", "section": "B", "day_of_week": "Monday",
        "starts_at": "10:00", "ends_at": "11:00", "room": "R1"})
    assert bad.status_code == 400
    unassigned = client.post("/timetable/faculty", data={
        "subject": "Maths", "semester": "2", "section": "Z", "day_of_week": "Monday",
        "starts_at": "10:00", "ends_at": "11:00", "room": "R1"})
    assert unassigned.status_code == 403
