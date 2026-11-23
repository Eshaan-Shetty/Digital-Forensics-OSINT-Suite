import os
from datetime import timedelta
from pathlib import Path

from flask import Flask

from .extensions import db, login_manager


def create_app():
    app = Flask(__name__, instance_relative_config=True)
    Path(app.instance_path).mkdir(parents=True, exist_ok=True)

    secret_path = Path(app.instance_path) / "secret_key"
    if not secret_path.exists():
        secret_path.write_text(os.urandom(32).hex(), encoding="utf-8")
    secret = secret_path.read_text(encoding="utf-8").strip()

    app.config.update(
        SECRET_KEY=secret,
        SQLALCHEMY_DATABASE_URI="sqlite:///" + str(Path(app.instance_path) / "suite.db"),
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
        MAX_CONTENT_LENGTH=32 * 1024 * 1024,
    )

    db.init_app(app)
    login_manager.init_app(app)

    from . import models  # noqa: F401
    from .auth import bp as auth_bp
    from .dashboard import bp as dashboard_bp
    from .security import ensure_csrf

    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)

    @app.context_processor
    def inject_csrf():
        return {"csrf_token": ensure_csrf}

    @app.after_request
    def security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "style-src 'self' 'unsafe-inline'; "
            "script-src 'self'; "
            "img-src 'self' data:"
        )
        return response

    @app.errorhandler(404)
    def not_found(_error):
        from flask import render_template

        return render_template("not_found.html"), 404

    with app.app_context():
        db.create_all()
        models.seed_lead_investigator()

    return app
