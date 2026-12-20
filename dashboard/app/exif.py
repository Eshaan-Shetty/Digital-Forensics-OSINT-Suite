import base64
import io
import math
from fractions import Fraction
from functools import wraps

import exifread
import pillow_heif
from flask import Blueprint, redirect, render_template, request, session, url_for
from flask_login import current_user, login_user, logout_user
from PIL import Image
from PIL.ExifTags import GPSTAGS, IFD, TAGS
from sqlalchemy import select
from werkzeug.security import check_password_hash

from .auth import DUMMY_HASH, LOCKOUT_LIMIT
from .extensions import db
from .models import SEED_PASSWORD, SEED_USERNAME, User, recent_failures, record_audit, utcnow
from .security import csrf_ok

# Register HEIF/HEIC opener with Pillow (enables iPhone & Samsung .heic support)
pillow_heif.register_heif_opener()

bp = Blueprint("exif", __name__, url_prefix="/exif")


def exif_login_required(view):
    """Redirect unauthenticated requests to the EXIF Inspector login page."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not current_user.is_authenticated:
            return redirect(url_for("exif.login", next=request.path))
        return view(*args, **kwargs)
    return wrapped


def _to_rational(val):
    """Convert an EXIF rational (IFDRational, (num, den) tuple, Fraction, or number) to Fraction."""
    if isinstance(val, Fraction):
        return val
    if hasattr(val, "numerator") and hasattr(val, "denominator"):
        if val.denominator == 0:
            if val.numerator == 0:
                return Fraction(0)
            raise ZeroDivisionError("GPS rational has zero denominator")
        return Fraction(val.numerator, val.denominator)
    if isinstance(val, tuple) and len(val) == 2:
        if val[1] == 0:
            if val[0] == 0:
                return Fraction(0)
            raise ZeroDivisionError("GPS rational tuple has zero denominator")
        return Fraction(val[0], val[1])
    return Fraction(str(val))


def convert_to_degrees(value):
    """Convert GPS coordinates (DMS tuple of rationals) to decimal degrees using rational arithmetic."""
    if isinstance(value, (int, float, Fraction)):
        return float(value)
    d = _to_rational(value[0])
    m = _to_rational(value[1])
    s = _to_rational(value[2])
    decimal_deg = d + (m / Fraction(60)) + (s / Fraction(3600))
    return float(decimal_deg)


def extract_gps_data(exif_data):
    """Extract and parse latitude, longitude, and map link from EXIF."""
    gps_info = {}
    for tag_id, value in exif_data.items():
        tag_name = TAGS.get(tag_id, tag_id)
        if tag_name == "GPSInfo" or tag_id == 0x8825:
            if isinstance(value, dict):
                for gps_tag_id, gps_val in value.items():
                    sub_tag = GPSTAGS.get(gps_tag_id, gps_tag_id)
                    gps_info[sub_tag] = gps_val

    if not gps_info or "GPSLatitude" not in gps_info or "GPSLongitude" not in gps_info:
        return None

    try:
        lat = convert_to_degrees(gps_info["GPSLatitude"])
        lat_ref = str(gps_info.get("GPSLatitudeRef", "N")).upper()
        if "S" in lat_ref:
            lat = -abs(lat)

        lon = convert_to_degrees(gps_info["GPSLongitude"])
        lon_ref = str(gps_info.get("GPSLongitudeRef", "E")).upper()
        if "W" in lon_ref:
            lon = -abs(lon)

        if math.isnan(lat) or math.isnan(lon):
            return None

        lat_rounded = round(lat, 6)
        lon_rounded = round(lon, 6)
        return {
            "latitude": lat_rounded,
            "longitude": lon_rounded,
            "maps_url": f"https://www.google.com/maps?q={lat_rounded},{lon_rounded}",
        }
    except Exception:
        return None


def extract_makernote_data(image_bytes, image=None):
    """Decode proprietary camera MakerNote data into human-readable fields using ExifRead."""
    makernote_tags = {}
    try:
        tags = exifread.process_file(io.BytesIO(image_bytes), details=True)
        if not tags and image and "exif" in image.info:
            raw_exif_bytes = image.info["exif"]
            if raw_exif_bytes.startswith(b"Exif\x00\x00"):
                raw_exif_bytes = raw_exif_bytes[6:]
            tags = exifread.process_file(io.BytesIO(raw_exif_bytes), details=True)

        for key, val in tags.items():
            if key.startswith("MakerNote ") and key != "EXIF MakerNote":
                clean_name = key.replace("MakerNote ", "").strip()
                val_str = str(val).strip()
                if len(val_str) > 250:
                    val_str = val_str[:250] + "..."
                makernote_tags[clean_name] = val_str
    except Exception:
        pass
    return makernote_tags


def extract_all_exif(image):
    """Safely extract all EXIF tags across JPEG, HEIC, TIFF, PNG formats."""
    raw_exif = {}

    if hasattr(image, "_getexif"):
        try:
            legacy = image._getexif()
            if legacy:
                raw_exif.update(legacy)
        except Exception:
            pass

    try:
        exif = image.getexif()
        if exif:
            for k, v in exif.items():
                if k not in raw_exif:
                    raw_exif[k] = v

            try:
                exif_ifd = exif.get_ifd(IFD.Exif)
                if exif_ifd:
                    for k, v in exif_ifd.items():
                        if k not in raw_exif:
                            raw_exif[k] = v
            except Exception:
                pass

            try:
                gps_ifd = exif.get_ifd(IFD.GPSInfo)
                if gps_ifd:
                    if "GPSInfo" not in raw_exif:
                        raw_exif["GPSInfo"] = dict(gps_ifd)
                    elif isinstance(raw_exif["GPSInfo"], dict):
                        raw_exif["GPSInfo"].update(gps_ifd)
            except Exception:
                pass
    except Exception:
        pass

    return raw_exif


def generate_preview_base64(image_bytes):
    """Generate a browser-friendly JPEG base64 preview."""
    try:
        img = Image.open(io.BytesIO(image_bytes))
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        img.thumbnail((1200, 1200))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
        return base64.b64encode(buf.getvalue()).decode("utf-8")
    except Exception:
        return base64.b64encode(image_bytes).decode("utf-8")


def parse_exif(image_bytes):
    """Extract and sanitize all readable EXIF tags."""
    try:
        image = Image.open(io.BytesIO(image_bytes))
        raw_exif = extract_all_exif(image)
        if not raw_exif:
            return None, "No EXIF metadata found in this image."

        parsed_metadata = {}
        for tag_id, value in raw_exif.items():
            tag_name = TAGS.get(tag_id, tag_id)
            if tag_name == "GPSInfo" or tag_id == 0x8825:
                continue
            if tag_name == "MakerNote":
                parsed_metadata[str(tag_name)] = f"[{len(value)} bytes of proprietary manufacturer binary data]"
                continue
            if isinstance(value, bytes):
                value = value.decode(errors="ignore").strip("\x00")
            parsed_metadata[str(tag_name)] = str(value)

        gps_data = extract_gps_data(raw_exif)
        makernote_data = extract_makernote_data(image_bytes, image=image)
        return {"tags": parsed_metadata, "gps": gps_data, "makernote": makernote_data}, None

    except Exception as e:
        return None, f"Failed to parse image metadata: {str(e)}"


@bp.route("/login", methods=["GET", "POST"])
def login():
    if current_user.is_authenticated:
        return redirect(url_for("exif.splash"))

    error = None
    identifier = ""
    if request.method == "POST":
        if not csrf_ok(request.form.get("csrf_token")):
            error = "The form expired. Please try signing in again."
            return render_template("exif/login.html", error=error, identifier=identifier, seed_username=SEED_USERNAME, seed_password=SEED_PASSWORD)

        identifier = request.form.get("identifier", "").strip().lower()
        password = request.form.get("password", "")

        if not identifier or not password:
            error = "Please enter both your identifier and passphrase."
        elif recent_failures(identifier) >= LOCKOUT_LIMIT:
            record_audit(
                "auth.lockout",
                "EXIF Inspector sign-in attempts held due to lockout threshold.",
                actor=identifier or "unknown",
            )
            error = "Too many attempts for that identifier. Wait 15 minutes."
        else:
            user = db.session.scalar(select(User).where(User.username == identifier))
            password_ok = user.check_password(password) if user else check_password_hash(DUMMY_HASH, password)

            if user and password_ok:
                session.clear()
                session.permanent = True
                login_user(user)
                user.last_login_at = utcnow()
                db.session.commit()
                record_audit("auth.login.success", "EXIF Inspector session opened.", user=user)

                next_url = request.args.get("next", "")
                if next_url and next_url.startswith("/exif") and not next_url.startswith("//"):
                    return redirect(next_url)
                return redirect(url_for("exif.splash"))

            record_audit(
                "auth.login.failure",
                "EXIF Inspector sign-in refused: identifier or passphrase mismatch.",
                actor=identifier or "unknown",
            )
            error = "Invalid identifier or passphrase."

    return render_template(
        "exif/login.html",
        error=error,
        identifier=identifier,
        seed_username=SEED_USERNAME,
        seed_password=SEED_PASSWORD,
    )


@bp.route("/logout", methods=["POST"])
@exif_login_required
def logout():
    if csrf_ok(request.form.get("csrf_token")):
        record_audit("auth.logout", "EXIF Inspector session closed.", user=current_user)
        logout_user()
        session.clear()
    return redirect(url_for("exif.login"))


@bp.route("/")
@exif_login_required
def splash():
    return render_template("exif/splash.html")


@bp.route("/inspector", methods=["GET", "POST"])
@exif_login_required
def index():
    metadata = None
    error = None
    image_data = None

    if request.method == "POST":
        if not csrf_ok(request.form.get("csrf_token")):
            error = "The form expired. Please reload and submit again."
        else:
            file = request.files.get("image_file")
            if not file or not file.filename:
                error = "Please upload a valid image file."
            else:
                image_bytes = file.read()
                metadata, error = parse_exif(image_bytes)
                image_data = generate_preview_base64(image_bytes)
                safe_name = file.filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1][:80]
                record_audit(
                    "exif.inspect",
                    f"Inspected EXIF metadata for {safe_name}.",
                    user=current_user,
                )

    return render_template("exif/index.html", metadata=metadata, error=error, image_data=image_data)
