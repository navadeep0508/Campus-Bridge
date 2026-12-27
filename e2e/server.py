"""Start Campus Bridge for Playwright tests against a disposable SQLite file."""
import os
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)

TMP_DIR = pathlib.Path(__file__).resolve().parent / ".tmp"
TMP_DIR.mkdir(parents=True, exist_ok=True)
DB_FILE = TMP_DIR / "e2e.sqlite3"
for suffix in ("", "-journal", "-wal", "-shm"):
    candidate = pathlib.Path(str(DB_FILE) + suffix)
    if candidate.exists():
        candidate.unlink()

os.environ["DATABASE_PATH"] = str(DB_FILE)
os.environ.setdefault("SEED_DEMO_DATA", "true")
os.environ.setdefault("DEMO_PASSWORD", "CampusBridgeDemo2026!")
os.environ.setdefault("SECRET_KEY", "e2e-test-secret-key")
os.environ.setdefault("COOKIE_SECURE", "false")
os.environ["JUDGE0_API_KEY"] = ""
os.environ["GROQ_API_KEY"] = ""
os.environ["COHERE_API_KEY"] = ""

from app import app  # noqa: E402

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5057"))
    app.run(host="127.0.0.1", port=port, debug=False, use_reloader=False, threaded=True)
