import re

from flask import Blueprint, flash, redirect, render_template, request, session, url_for
from flask_login import current_user, login_required, login_user, logout_user
from sqlalchemy import select
from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db
from .models import SEED_PASSWORD, SEED_USERNAME, AuditLog, User, recent_failures, record_audit, utcnow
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
            flash("Too many attempts for that username. Wait a few minutes.", "error")
            return render_template("login.html", **_login_page(username, nxt))

        user = db.session.scalar(select(User).where(User.username == username))
        password_ok = user.check_password(password) if user else check_password_hash(DUMMY_HASH, password)

        if user is None or not password_ok:
            record_audit(
                "auth.login.failure",
                "The username or password did not match.",
                actor=username or "unknown",
            )
            flash("That username and password do not match.", "error")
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
@login_required
def enroll():
    if current_user.role != "lead":
        flash("Access denied. Only Lead Investigators (Admin) can provision user accounts.", "error")
        return redirect(url_for("dashboard.home"))

    form = {"display_name": "", "username": "", "role": "investigator"}
    if request.method == "POST":
        if not csrf_ok(request.form.get("csrf_token")):
            flash("The form expired. Submit user creation again.", "error")
            return redirect(url_for("auth.enroll"))

        display_name = request.form.get("display_name", "").strip()
        username = request.form.get("username", "").strip().lower()
        password = request.form.get("password", "")
        confirm = request.form.get("confirm", "")
        role = request.form.get("role", "investigator")
        if role not in ("investigator", "lead"):
            role = "investigator"

        form = {"display_name": display_name, "username": username, "role": role}

        if len(display_name) < 2 or len(display_name) > 80:
            flash("Use a display name between 2 and 80 characters.", "error")
        elif not USERNAME_RE.match(username):
            flash("Usernames start with a letter and use lowercase letters, numbers or underscores.", "error")
        elif not _valid_passphrase(password):
            flash("Use at least 10 characters, with a letter and a number.", "error")
        elif password != confirm:
            flash("The two passwords do not match.", "error")
        elif db.session.scalar(select(User.id).where(User.username == username)):
            flash("That username already exists.", "error")
        else:
            investigator = User(username=username, display_name=display_name, role=role)
            investigator.set_password(password)
            db.session.add(investigator)
            db.session.commit()

            record_audit(
                "auth.enroll",
                f"Provisioned {investigator.role_label.lower()} @{username} ({display_name}).",
                user=current_user,
            )

            flash(f"Successfully added {investigator.role_label.lower()} @{username}.", "notice")
            return redirect(url_for("dashboard.home") + "#roster")

    return render_template("enroll.html", form=form)


@bp.route("/users/<int:user_id>/role", methods=["POST"])
@login_required
def update_user_role(user_id):
    if current_user.role != "lead":
        flash("Access denied. Only Lead Investigators can modify user roles.", "error")
        return redirect(url_for("dashboard.home"))

    if not csrf_ok(request.form.get("csrf_token")):
        flash("The form expired. Try updating the role again.", "error")
        return redirect(url_for("dashboard.home") + "#roster")

    target = db.session.get(User, user_id)
    if target is None:
        flash("User account not found.", "error")
        return redirect(url_for("dashboard.home") + "#roster")

    if target.id == current_user.id:
        flash("You cannot change your own active admin role.", "error")
        return redirect(url_for("dashboard.home") + "#roster")

    new_role = request.form.get("role", "")
    if new_role not in ("investigator", "lead"):
        flash("Invalid role selected.", "error")
        return redirect(url_for("dashboard.home") + "#roster")

    if target.role == new_role:
        flash(f"@{target.username} is already assigned as {target.role_label}.", "notice")
        return redirect(url_for("dashboard.home") + "#roster")

    old_label = target.role_label
    target.role = new_role
    db.session.commit()

    record_audit(
        "auth.role_change",
        f"Changed role for @{target.username} from {old_label} to {target.role_label}.",
        user=current_user,
    )
    flash(f"Updated @{target.username} to {target.role_label}.", "notice")
    return redirect(url_for("dashboard.home") + "#roster")


@bp.route("/users/<int:user_id>/edit", methods=["GET", "POST"])
@login_required
def edit_user(user_id):
    if current_user.role != "lead":
        flash("Access denied. Only Lead Investigators can edit user accounts.", "error")
        return redirect(url_for("dashboard.home"))

    target = db.session.get(User, user_id)
    if target is None:
        flash("User account not found.", "error")
        return redirect(url_for("dashboard.home") + "#roster")

    is_self = (target.id == current_user.id)
    form = {
        "display_name": target.display_name,
        "username": target.username,
        "role": target.role,
    }

    if request.method == "POST":
        if not csrf_ok(request.form.get("csrf_token")):
            flash("The form expired. Submit changes again.", "error")
            return redirect(url_for("auth.edit_user", user_id=target.id))

        display_name = request.form.get("display_name", "").strip()
        username = request.form.get("username", "").strip().lower()
        role = target.role if is_self else request.form.get("role", target.role)
        if role not in ("investigator", "lead"):
            role = target.role
        password = request.form.get("password", "")
        confirm = request.form.get("confirm", "")

        form = {"display_name": display_name, "username": username, "role": role}

        existing = db.session.scalar(
            select(User.id).where(User.username == username, User.id != target.id)
        )

        if len(display_name) < 2 or len(display_name) > 80:
            flash("Use a display name between 2 and 80 characters.", "error")
        elif not USERNAME_RE.match(username):
            flash("Usernames start with a letter and use lowercase letters, numbers or underscores.", "error")
        elif existing:
            flash("That username is already in use by another account.", "error")
        elif (password or confirm) and not _valid_passphrase(password):
            flash("Use at least 10 characters, with a letter and a number.", "error")
        elif (password or confirm) and password != confirm:
            flash("The two passwords do not match.", "error")
        else:
            target.display_name = display_name
            target.username = username
            target.role = role
            if password:
                target.set_password(password)
            db.session.commit()

            record_audit(
                "auth.user_edit",
                f"Updated account @{target.username} ({target.display_name}, {target.role_label}).",
                user=current_user,
            )
            flash(f"Updated user @{target.username}.", "notice")
            return redirect(url_for("dashboard.home") + "#roster")

    return render_template("edit_user.html", target=target, form=form, is_self=is_self)


@bp.route("/users/<int:user_id>/delete", methods=["POST"])
@login_required
def delete_user(user_id):
    if current_user.role != "lead":
        flash("Access denied. Only Lead Investigators can remove users.", "error")
        return redirect(url_for("dashboard.home"))

    if not csrf_ok(request.form.get("csrf_token")):
        flash("The form expired. Try removing the user again.", "error")
        return redirect(url_for("dashboard.home") + "#roster")

    target = db.session.get(User, user_id)
    if target is None:
        flash("User account not found.", "error")
        return redirect(url_for("dashboard.home") + "#roster")

    if target.id == current_user.id:
        flash("You cannot remove your own currently signed-in account.", "error")
        return redirect(url_for("dashboard.home") + "#roster")

    removed_username = target.username
    removed_name = target.display_name
    removed_role = target.role_label

    # Preserve forensic audit history before deleting user row
    db.session.execute(
        db.update(AuditLog).where(AuditLog.user_id == target.id).values(user_id=None)
    )
    db.session.delete(target)
    db.session.commit()

    record_audit(
        "auth.user_delete",
        f"Removed {removed_role.lower()} @{removed_username} ({removed_name}).",
        user=current_user,
    )
    flash(f"Removed user @{removed_username}.", "notice")
    return redirect(url_for("dashboard.home") + "#roster")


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
        return {"success": False, "message": "Username and password are required."}, 400

    if recent_failures(username) >= LOCKOUT_LIMIT:
        record_audit(
            "auth.lockout",
            "StegaCrypt sign-in attempts held due to lockout threshold.",
            actor=username or "unknown",
        )
        return {"success": False, "message": "Too many attempts for that username. Wait 15 minutes."}, 429

    user = db.session.scalar(select(User).where(User.username == username))
    password_ok = user.check_password(password) if user else check_password_hash(DUMMY_HASH, password)

    if user is None or not password_ok:
        record_audit(
            "auth.login.failure",
            "StegaCrypt sign-in refused: username or password mismatch.",
            actor=username or "unknown",
        )
        return {"success": False, "message": "That username and password do not match."}, 401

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
    if not current_user.is_authenticated or current_user.role != "lead":
        return {
            "success": False,
            "message": "Public registration is disabled. Accounts must be created by an Admin / Lead Investigator.",
        }, 403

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
        return {"success": False, "message": "Usernames start with a letter and use lowercase letters, numbers or underscores (3-32 characters)."}, 400
    if not _valid_passphrase(password):
        return {"success": False, "message": "Password must be at least 10 characters, with at least one letter and one number."}, 400
    if password != confirm:
        return {"success": False, "message": "The two passwords do not match."}, 400
    if db.session.scalar(select(User.id).where(User.username == username)):
        return {"success": False, "message": "That username is already enrolled."}, 409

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


@bp.route("/api/auth/session", methods=["GET", "OPTIONS"])
def api_session():
    if current_user.is_authenticated:
        return {
            "logged_in": True,
            "user": {
                "username": current_user.username,
                "display_name": current_user.display_name,
                "role": current_user.role,
                "role_label": current_user.role_label,
            },
        }
    return {"logged_in": False}, 200


@bp.route("/api/auth/logout", methods=["POST", "OPTIONS"])
def api_logout():
    if current_user.is_authenticated:
        record_audit("auth.logout", "StegaCrypt session closed.", user=current_user)
        logout_user()
    session.clear()
    return {"success": True, "message": "Signed out successfully."}

