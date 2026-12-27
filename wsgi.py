"""Production WSGI entry point for Campus Bridge.

Run with: gunicorn wsgi:app --bind 0.0.0.0:$PORT --workers 2 --timeout 60
"""
from app import app

application = app

if __name__ == "__main__":
    app.run()
