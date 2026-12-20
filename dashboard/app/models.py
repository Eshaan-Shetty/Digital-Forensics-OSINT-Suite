from datetime import datetime, timedelta, timezone

from flask import request
from flask_login import UserMixin
from sqlalchemy import select
from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db, login_manager

SEED_USERNAME = "investigator"
SEED_PASSWORD = "Forensics.Local"
SEED_DISPLAY_NAME = "Lead Investigator"

ACTION_LABELS = {
    "auth.login.success": "Signed in",
    "auth.login.failure": "Sign-in refused",
    "auth.logout": "Signed out",
    "auth.enroll": "User provisioned",
    "auth.role_change": "Role updated",
    "auth.user_edit": "User updated",
    "auth.user_delete": "User removed",
    "auth.lockout": "Sign-in locked",
    "workspace.view": "Opened workspace",
    "exif.inspect": "Inspected EXIF metadata",
}


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(UserMixin, db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(32), unique=True, nullable=False, index=True)
    display_name = db.Column(db.String(80), nullable=False)
    password_hash = db.Column(db.String(512), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="investigator")
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    last_login_at = db.Column(db.DateTime(timezone=True))

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)

    @property
    def role_label(self):
        if self.role == "lead":
            return "Lead Investigator"
        return "Investigator"

    @property
    def created_iso(self):
        stamp = self.created_at
        if stamp is None:
            return ""
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        return stamp.isoformat()

    @property
    def last_login_iso(self):
        stamp = self.last_login_at
        if stamp is None:
            return ""
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        return stamp.isoformat()


class AuditLog(db.Model):
    __tablename__ = "audit_logs"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    actor = db.Column(db.String(80), nullable=False)
    action = db.Column(db.String(64), nullable=False, index=True)
    detail = db.Column(db.String(240), nullable=False, default="")
    ip_address = db.Column(db.String(64), nullable=False, default="")
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    user = db.relationship("User", backref=db.backref("audit_logs", lazy="dynamic"))

    @property
    def label(self):
        return ACTION_LABELS.get(self.action, self.action)

    @property
    def created_iso(self):
        stamp = self.created_at
        if stamp is None:
            return ""
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        return stamp.isoformat()


@login_manager.user_loader
def load_user(user_id):
    return db.session.get(User, int(user_id))


def record_audit(action, detail="", user=None, actor=None):
    if user is not None:
        actor_name = user.display_name
        user_id = user.id
    else:
        actor_name = actor or "unknown"
        user_id = None

    entry = AuditLog(
        user_id=user_id,
        actor=actor_name[:80],
        action=action,
        detail=(detail or "")[:240],
        ip_address=(request.remote_addr or "")[:64],
        created_at=utcnow(),
    )
    db.session.add(entry)
    db.session.commit()
    return entry


def recent_failures(username, within_minutes=15):
    since = utcnow() - timedelta(minutes=within_minutes)
    return db.session.scalar(
        select(db.func.count(AuditLog.id)).where(
            AuditLog.action == "auth.login.failure",
            AuditLog.actor == username,
            AuditLog.created_at >= since,
        )
    ) or 0


def seed_lead_investigator():
    existing = db.session.scalar(select(User.id).limit(1))
    if existing:
        return
    lead = User(
        username=SEED_USERNAME,
        display_name=SEED_DISPLAY_NAME,
        role="lead",
    )
    lead.set_password(SEED_PASSWORD)
    db.session.add(lead)
    db.session.commit()
