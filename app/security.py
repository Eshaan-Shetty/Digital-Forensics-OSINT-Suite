import secrets

from flask import session


def ensure_csrf():
    token = session.get("csrf_token")
    if not token:
        token = secrets.token_hex(32)
        session["csrf_token"] = token
    return token


def csrf_ok(submitted):
    token = session.get("csrf_token")
    if not token or not submitted:
        return False
    return secrets.compare_digest(token, submitted)
