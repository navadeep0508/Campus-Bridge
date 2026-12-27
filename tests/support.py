"""Shared helpers for the Campus Bridge test suite."""
import secrets

import bcrypt
from flask.testing import FlaskClient

import app as application


class CsrfTestClient(FlaskClient):
    """Test client that sends a valid CSRF token on state-changing requests.

    The token is stored in the session exactly like the browser flow so the
    server-side CSRF check stays enabled during tests.
    """

    def _ensure_token(self):
        with self.session_transaction() as session:
            token = session.get("csrf_token")
            if not token:
                token = secrets.token_urlsafe(32)
                session["csrf_token"] = token
        return token

    def open(self, *args, **kwargs):
        method = kwargs.get("method")
        if method is None:
            method = args[1] if len(args) > 1 and isinstance(args[1], str) else "GET"
        method = (method or "GET").upper()
        if method not in ("GET", "HEAD", "OPTIONS"):
            token = self._ensure_token()
            headers = dict(kwargs.get("headers") or {})
            if not any(key.lower() == "x-csrf-token" for key in headers):
                headers.setdefault("X-CSRF-Token", token)
            kwargs["headers"] = headers
        return super().open(*args, **kwargs)


def add_user(email, role, **fields):
    password = bcrypt.hashpw(b"test-password-long", bcrypt.gensalt()).decode()
    return application.supabase.table("users").insert({
        "email": email,
        "password": password,
        "name": fields.pop("name", role.title()),
        "role": role,
        **fields,
    }).execute().data[0]


def login_session(client, user):
    with client.session_transaction() as session:
        session["user_id"] = user["id"]
        session["role"] = "admin"  # Middleware must replace this with the stored role.
