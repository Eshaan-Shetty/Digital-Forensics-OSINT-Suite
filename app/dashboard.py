from datetime import timedelta

from flask import Blueprint, render_template, session
from flask_login import current_user, login_required
from sqlalchemy import func, select

from .extensions import db
from .models import AuditLog, User, record_audit, utcnow

bp = Blueprint("dashboard", __name__)

MODULES = (
    {
        "index": "01",
        "name": "Steganography Engine",
        "phase": "Phase 3",
        "summary": "Hide and extract encrypted payloads in images and PDFs. Later: bit-plane views, chi-square tests, and audio or video carriers.",
    },
    {
        "index": "02",
        "name": "PyTriage",
        "phase": "Phase 2",
        "summary": "Static triage with MD5, SHA-1, and SHA-256, plus magic-byte checks that catch extension spoofing. Nothing leaves the machine.",
    },
    {
        "index": "03",
        "name": "EXIF Metadata Inspector",
        "phase": "Phase 2",
        "summary": "Read device provenance, timestamps, and coordinates from media. Degrees are converted locally. No lookup services.",
    },
    {
        "index": "04",
        "name": "WhatsApp Chat Forensics",
        "phase": "Phase 4",
        "summary": "Parse an exported chat on disk for timing, deletions, and indicators of compromise. Counts stay in local memory.",
    },
)

PRINCIPLES = (
    ("Integrity", "SHA-256 is taken before and after processing so the source can be shown unchanged."),
    ("Read only", "Evidence is analyzed from a separate stream. Outputs never overwrite the original."),
    ("Upload care", "Size limits, signature checks, and path checks sit in front of every later module."),
    ("Isolated", "No third-party web APIs. Parsing, hashing, and charts run on this server."),
)


def _activity(user_id=None):
    today = utcnow().date()
    days = [today - timedelta(days=offset) for offset in range(6, -1, -1)]
    labels = [day.strftime("%d %b") for day in days]
    counts = []
    for day in days:
        start = utcnow().replace(year=day.year, month=day.month, day=day.day, hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=1)
        query = select(func.count(AuditLog.id)).where(
            AuditLog.created_at >= start,
            AuditLog.created_at < end,
        )
        if user_id is not None:
            query = query.where(AuditLog.user_id == user_id)
        counts.append(db.session.scalar(query) or 0)
    return {"labels": labels, "counts": counts}


@bp.route("/")
@login_required
def home():
    if not session.get("workspace_noted"):
        record_audit("workspace.view", "Investigator opened the forensics dashboard.", user=current_user)
        session["workspace_noted"] = True

    is_lead = (current_user.role == "lead")

    if is_lead:
        all_investigators = db.session.scalars(select(User).order_by(User.id.asc())).all()
        investigators_count = len(all_investigators)
        events_count = db.session.scalar(select(func.count(AuditLog.id))) or 0
        user_events_count = None
        logs = db.session.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(50)).all()
        activity = _activity()
    else:
        all_investigators = []
        investigators_count = None
        events_count = None
        user_events_count = db.session.scalar(
            select(func.count(AuditLog.id)).where(AuditLog.user_id == current_user.id)
        ) or 0
        logs = db.session.scalars(
            select(AuditLog).where(AuditLog.user_id == current_user.id).order_by(AuditLog.created_at.desc()).limit(30)
        ).all()
        activity = _activity(user_id=current_user.id)

    return render_template(
        "dashboard.html",
        modules=MODULES,
        principles=PRINCIPLES,
        is_lead=is_lead,
        investigators=investigators_count,
        all_investigators=all_investigators,
        events=events_count,
        user_events=user_events_count,
        logs=logs,
        activity=activity,
    )
