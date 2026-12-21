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
    from .exif import bp as exif_bp
    from .security import ensure_csrf

    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(exif_bp)

    @app.before_request
    def handle_cors_preflight():
        from flask import request, Response
        if request.method == "OPTIONS" and request.path.startswith("/api/"):
            resp = Response("", status=204)
            resp.headers["Access-Control-Allow-Origin"] = "*"
            resp.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
            return resp

    @app.context_processor
    def inject_csrf():
        return {"csrf_token": ensure_csrf}

    @app.after_request
    def security_headers(response):
        from flask import request
        if request.path.startswith("/api/"):
            response.headers["Access-Control-Allow-Origin"] = "*"
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        if request.path.startswith("/exif"):
            response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
            response.headers["Content-Security-Policy"] = (
                "default-src 'self' 'unsafe-inline' data:; "
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://unpkg.com; "
                "font-src 'self' https://fonts.gstatic.com data:; "
                "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; "
                "img-src 'self' data: https://tile.openstreetmap.org https://*.tile.openstreetmap.org"
            )
        elif request.path.startswith("/stegacrypt"):
            response.headers["Referrer-Policy"] = "same-origin"
            response.headers["Content-Security-Policy"] = (
                "default-src 'self' 'unsafe-inline' data: blob:; "
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
                "font-src 'self' https://fonts.gstatic.com data:; "
                "script-src 'self' 'unsafe-inline'; "
                "img-src 'self' data: blob:; "
                "media-src 'self' data: blob:"
            )
        else:
            response.headers["Referrer-Policy"] = "same-origin"
            response.headers["Content-Security-Policy"] = (
                "default-src 'self' 'unsafe-inline' data:; "
                "style-src 'self' 'unsafe-inline'; "
                "script-src 'self' 'unsafe-inline'; "
                "img-src 'self' data:"
            )
        return response

    # ─── Mount StegaCrypt Directly Under /stegacrypt/ ───
    steg_path = Path(app.root_path).parent.parent / "stegacrypt"
    if steg_path.exists():
        from flask import send_from_directory

        @app.route("/stegacrypt/")
        @app.route("/stegacrypt/<path:filename>")
        def stegacrypt_files(filename="login.html"):
            return send_from_directory(steg_path, filename)

    @app.errorhandler(404)
    def not_found(_error):
        from flask import render_template

        return render_template("not_found.html"), 404

    with app.app_context():
        db.create_all()
        models.seed_lead_investigator()

    return app
