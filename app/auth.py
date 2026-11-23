import re

from flask import Blueprint, flash, redirect, render_template, request, session, url_for
from flask_login import current_user, login_required, login_user, logout_user
from sqlalchemy import select
from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db
from .models import SEED_PASSWORD, SEED_USERNAME, User, recent_failures, record_audit, utcnow
from .security import csrf_ok

bp = Blueprint("auth", __name__)

USERNAME_RE = re.compile(r"^[a-z][a-z0-9_]{2,31}$")
LOCKOUT_LIMIT = 5
DUMMY_HASH = generate_password_hash("not-the-seed-passphrase")


def _login_page(username, nxt):
    return {
        "username": username,
        "next_url": nxt,
        "seed_username": SEED_USERNAME,
        "seed_password": SEED_PASSWORD,
    }


def _safe_next(target):
    if not target or not target.startswith("/") or target.startswith("//"):
        return url_for("dashboard.home")
    return target


def _valid_passphrase(password):
    if len(password) < 10 or len(password) > 128:
        return False
    has_letter = any(character.isalpha() for character in password)
    has_number = any(character.isdigit() for character in password)
    return has_letter and has_number


@bp.route("/login", methods=["GET", "POST"])
def login():
    if current_user.is_authenticated:
        return redirect(url_for("dashboard.home"))

    if request.method == "POST":
        if not csrf_ok(request.form.get("csrf_token")):
            flash("The form expired. Sign in again.", "error")
            return redirect(url_for("auth.login"))

        username = request.form.get("username", "").strip().lower()
        password = request.form.get("password", "")
        nxt = _safe_next(request.form.get("next"))

        if recent_failures(username) >= LOCKOUT_LIMIT:
            record_audit(
                "auth.lockout",
                "Further sign-in attempts were held for 15 minutes.",
                actor=username or "unknown",
            )
            flash("Too many attempts for that identifier. Wait a few minutes.", "error")
            return render_template("login.html", **_login_page(username, nxt))

        user = db.session.scalar(select(User).where(User.username == username))
        password_ok = user.check_password(password) if user else check_password_hash(DUMMY_HASH, password)

        if user is None or not password_ok:
            record_audit(
                "auth.login.failure",
                "The identifier or passphrase did not match.",
                actor=username or "unknown",
            )
            flash("That identifier and passphrase do not match.", "error")
            return render_template("login.html", **_login_page(username, nxt))

        session.clear()
        session.permanent = True
        login_user(user)
        user.last_login_at = utcnow()
        db.session.commit()
        record_audit("auth.login.success", "Workspace session opened.", user=user)
        return redirect(nxt)

    return render_template("login.html", **_login_page("", _safe_next(request.args.get("next"))))


@bp.route("/enroll", methods=["GET", "POST"])
def enroll():
    # If already logged in as a regular investigator, only leads can enroll new accounts
    if current_user.is_authenticated and current_user.role != "lead":
        flash("Only lead investigators can enroll new personnel.", "error")
        return redirect(url_for("dashboard.home"))

    form = {"display_name": "", "username": "", "role": "investigator"}
    if request.method == "POST":
        if not csrf_ok(request.form.get("csrf_token")):
            flash("The form expired. Submit enrollment again.", "error")
            return redirect(url_for("auth.enroll"))

        display_name = request.form.get("display_name", "").strip()
        username = request.form.get("username", "").strip().lower()
        password = request.form.get("password", "")
        confirm = request.form.get("confirm", "")
        role = request.form.get("role", "investigator") if (current_user.is_authenticated and current_user.role == "lead") else "investigator"
        if role not in ("investigator", "lead"):
            role = "investigator"

        form = {"display_name": display_name, "username": username, "role": role}

        if len(display_name) < 2 or len(display_name) > 80:
            flash("Use a display name between 2 and 80 characters.", "error")
        elif not USERNAME_RE.match(username):
            flash("Identifiers start with a letter and use lowercase letters, numbers, or underscores.", "error")
        elif not _valid_passphrase(password):
            flash("Use at least 10 characters, with a letter and a number.", "error")
        elif password != confirm:
            flash("The two passphrases do not match.", "error")
        elif db.session.scalar(select(User.id).where(User.username == username)):
            flash("That identifier is already enrolled.", "error")
        else:
            investigator = User(username=username, display_name=display_name, role=role)
            investigator.set_password(password)
            db.session.add(investigator)
            db.session.commit()

            actor_user = current_user if current_user.is_authenticated else investigator
            record_audit(
                "auth.enroll",
                f"Enrolled {investigator.role_label.lower()} @{username} ({display_name}).",
                user=actor_user,
            )

            if current_user.is_authenticated and current_user.role == "lead":
                flash(f"Successfully enrolled investigator @{username}.", "notice")
                return redirect(url_for("dashboard.home") + "#roster")
            else:
                flash("Enrollment complete. Sign in with the new identifier.", "notice")
                return redirect(url_for("auth.login"))

    return render_template("enroll.html", form=form)


@bp.route("/logout", methods=["POST"])
@login_required
def logout():
    if not csrf_ok(request.form.get("csrf_token")):
        flash("The form expired. Try signing out again.", "error")
        return redirect(url_for("dashboard.home"))
    record_audit("auth.logout", "Workspace session closed.", user=current_user)
    logout_user()
    session.clear()
    flash("Signed out. This workstation is locked.", "notice")
    return redirect(url_for("auth.login"))


# ─── JSON REST API ENDPOINTS FOR ONLINE STEGACRYPT INTEGRATION ─────────────────

@bp.route("/api/auth/status", methods=["GET", "OPTIONS"])
def api_status():
    return {
        "online": True,
        "service": "Digital Forensics & OSINT Suite",
        "station": "WS-OFFLINE",
        "seed_username": SEED_USERNAME,
        "seed_password": SEED_PASSWORD,
    }


@bp.route("/api/auth/login", methods=["POST", "OPTIONS"])
def api_login():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not username or not password:
        return {"success": False, "message": "Identifier and passphrase are required."}, 400

    if recent_failures(username) >= LOCKOUT_LIMIT:
        record_audit(
            "auth.lockout",
            "StegaCrypt sign-in attempts held due to lockout threshold.",
            actor=username or "unknown",
        )
        return {"success": False, "message": "Too many attempts for that identifier. Wait 15 minutes."}, 429

    user = db.session.scalar(select(User).where(User.username == username))
    password_ok = user.check_password(password) if user else check_password_hash(DUMMY_HASH, password)

    if user is None or not password_ok:
        record_audit(
            "auth.login.failure",
            "StegaCrypt sign-in refused: identifier or passphrase mismatch.",
            actor=username or "unknown",
        )
        return {"success": False, "message": "That identifier and passphrase do not match."}, 401

    session.clear()
    session.permanent = True
    login_user(user)
    user.last_login_at = utcnow()
    db.session.commit()
    record_audit("auth.login.success", "StegaCrypt forensic workspace session opened.", user=user)

    return {
        "success": True,
        "message": f"Welcome back, {user.display_name}!",
        "user": {
            "username": user.username,
            "display_name": user.display_name,
            "role": user.role,
            "role_label": user.role_label,
            "created_at": user.created_iso,
        },
    }


@bp.route("/api/auth/register", methods=["POST", "OPTIONS"])
def api_register():
    data = request.get_json(silent=True) or {}
    display_name = (data.get("display_name") or data.get("name") or "").strip()
    username = (data.get("username") or data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    confirm = data.get("confirm") or password
    role = data.get("role", "investigator")
    if role not in ("investigator", "lead"):
        role = "investigator"

    if not display_name:
        display_name = username.replace("_", " ").title()

    if len(display_name) < 2 or len(display_name) > 80:
        return {"success": False, "message": "Use a display name between 2 and 80 characters."}, 400
    if not USERNAME_RE.match(username):
        return {"success": False, "message": "Identifiers start with a letter and use lowercase letters, numbers, or underscores (3-32 characters)."}, 400
    if not _valid_passphrase(password):
        return {"success": False, "message": "Passphrase must be at least 10 characters, with at least one letter and one number."}, 400
    if password != confirm:
        return {"success": False, "message": "The two passphrases do not match."}, 400
    if db.session.scalar(select(User.id).where(User.username == username)):
        return {"success": False, "message": "That identifier is already enrolled."}, 409

    investigator = User(username=username, display_name=display_name, role=role)
    investigator.set_password(password)
    db.session.add(investigator)
    db.session.commit()

    record_audit(
        "auth.enroll",
        f"Enrolled {investigator.role_label.lower()} @{username} ({display_name}) via StegaCrypt.",
        user=investigator,
    )

    return {
        "success": True,
        "message": f"Enrollment complete for @{username}! You can now sign in.",
        "user": {
            "username": investigator.username,
            "display_name": investigator.display_name,
            "role": investigator.role,
        },
    }


@bp.route("/api/auth/logout", methods=["POST", "OPTIONS"])
def api_logout():
    if current_user.is_authenticated:
        record_audit("auth.logout", "StegaCrypt session closed.", user=current_user)
        logout_user()
    session.clear()
    return {"success": True, "message": "Signed out successfully."}

