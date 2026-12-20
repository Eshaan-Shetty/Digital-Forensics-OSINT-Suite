import io
import os
import hmac
import base64
import math
import secrets
import sqlite3
from functools import wraps
from fractions import Fraction
from flask import Flask, render_template, request, redirect, url_for, session, abort
from werkzeug.security import check_password_hash
from PIL import Image
from PIL.ExifTags import TAGS, GPSTAGS, IFD
import pillow_heif
import exifread

# Register HEIF/HEIC opener with Pillow (enables iPhone & Samsung .heic support)
pillow_heif.register_heif_opener()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SUITE_DB_PATH = os.path.abspath(
    os.path.join(BASE_DIR, "..", "dashboard", "instance", "suite.db")
)
DB_PATH = os.environ.get("SUITE_DB_PATH", SUITE_DB_PATH)
SECRET_KEY_PATH = os.path.join(BASE_DIR, ".secret_key")

def _load_secret_key():
    """Load persistent secret key from .secret_key or generate one."""
    if os.path.exists(SECRET_KEY_PATH):
        with open(SECRET_KEY_PATH, "r", encoding="utf-8") as f:
            key = f.read().strip()
            if key:
                return key
    return os.environ.get("SECRET_KEY") or secrets.token_hex(32)

app = Flask(__name__)
app.secret_key = _load_secret_key()
app.config['MAX_CONTENT_LENGTH'] = 32 * 1024 * 1024  # 32 MB upload limit (HEIC/RAW files can be larger)

def get_db():
    """Return a SQLite connection to the shared suite.db with row access by column name."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def get_csrf_token():
    """Return or initialize the per-session CSRF token."""
    token = session.get("_csrf_token")
    if not token:
        token = secrets.token_hex(32)
        session["_csrf_token"] = token
    return token

def validate_csrf():
    """Validate submitted CSRF token against session token."""
    expected = session.get("_csrf_token", "")
    submitted = request.form.get("csrf_token", "")
    if not expected or not submitted or not hmac.compare_digest(expected, submitted):
        abort(400, description="Invalid or missing CSRF token.")

def get_current_user():
    """Return the signed-in user dict or None."""
    user_id = session.get("user_id")
    if not user_id:
        return None
    return {
        "id": user_id,
        "username": session.get("username", ""),
        "display_name": session.get("display_name", session.get("username", "")),
    }

@app.context_processor
def inject_template_globals():
    """Expose current_user, csrf_token, and dashboard_url to all templates."""
    return {
        "current_user": get_current_user(),
        "csrf_token": get_csrf_token,
        "dashboard_url": os.environ.get("MAIN_DASHBOARD_URL", "/"),
    }

def login_required(view):
    """Redirect unauthenticated requests to the login page."""
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not session.get("user_id"):
            return redirect(url_for("login", next=request.path))
        return view(*args, **kwargs)
    return wrapped

def _to_rational(val):
    """Convert an EXIF rational (IFDRational, (num, den) tuple, Fraction, or number) to Fraction."""
    if isinstance(val, Fraction):
        return val
    if hasattr(val, 'numerator') and hasattr(val, 'denominator'):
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

    if not gps_info or 'GPSLatitude' not in gps_info or 'GPSLongitude' not in gps_info:
        return None

    try:
        lat = convert_to_degrees(gps_info['GPSLatitude'])
        lat_ref = str(gps_info.get('GPSLatitudeRef', 'N')).upper()
        if 'S' in lat_ref:
            lat = -abs(lat)

        lon = convert_to_degrees(gps_info['GPSLongitude'])
        lon_ref = str(gps_info.get('GPSLongitudeRef', 'E')).upper()
        if 'W' in lon_ref:
            lon = -abs(lon)

        if math.isnan(lat) or math.isnan(lon):
            return None

        lat_rounded = round(lat, 6)
        lon_rounded = round(lon, 6)
        return {
            "latitude": lat_rounded,
            "longitude": lon_rounded,
            "maps_url": f"https://www.google.com/maps?q={lat_rounded},{lon_rounded}"
        }
    except Exception:
        return None

def extract_makernote_data(image_bytes, image=None):
    """Decode proprietary camera MakerNote data into human-readable fields using ExifRead."""
    makernote_tags = {}
    try:
        tags = exifread.process_file(io.BytesIO(image_bytes), details=True)
        # If exifread didn't parse HEIF container directly, inspect raw EXIF bytes from Pillow image
        if not tags and image and 'exif' in image.info:
            raw_exif_bytes = image.info['exif']
            if raw_exif_bytes.startswith(b'Exif\x00\x00'):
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
    
    # 1. Try legacy _getexif() (JPEG, TIFF)
    if hasattr(image, '_getexif'):
        try:
            legacy = image._getexif()
            if legacy:
                raw_exif.update(legacy)
        except Exception:
            pass

    # 2. Extract using standard getexif() and sub-IFDs (HEIC, modern Pillow)
    try:
        exif = image.getexif()
        if exif:
            for k, v in exif.items():
                if k not in raw_exif:
                    raw_exif[k] = v

            # Exif sub-IFD (camera settings, timestamps, etc.)
            try:
                exif_ifd = exif.get_ifd(IFD.Exif)
                if exif_ifd:
                    for k, v in exif_ifd.items():
                        if k not in raw_exif:
                            raw_exif[k] = v
            except Exception:
                pass

            # GPS sub-IFD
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
    """Generate a browser-friendly JPEG base64 preview (crucial for HEIC display in web browsers)."""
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
                continue  # Handled separately in GPS card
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

@app.route("/login", methods=["GET", "POST"])
def login():
    if session.get("user_id"):
        return redirect(url_for("splash"))

    error = None
    identifier = ""
    if request.method == "POST":
        validate_csrf()
        identifier = request.form.get("identifier", "").strip().lower()
        password = request.form.get("password", "")

        if not identifier or not password:
            error = "Please enter both your identifier and passphrase."
        else:
            with get_db() as conn:
                user = conn.execute(
                    "SELECT id, username, display_name, password_hash, role FROM users WHERE lower(username) = lower(?)",
                    (identifier,),
                ).fetchone()

            if user and check_password_hash(user["password_hash"], password):
                session.clear()
                session["user_id"] = user["id"]
                session["username"] = user["username"]
                session["display_name"] = user["display_name"] or user["username"]
                session["role"] = user["role"]
                session["_csrf_token"] = secrets.token_hex(32)
                next_url = request.args.get("next", "")
                if next_url and next_url.startswith("/") and not next_url.startswith("//"):
                    return redirect(next_url)
                return redirect(url_for("splash"))
            error = "Invalid identifier or passphrase."

    return render_template("login.html", error=error, identifier=identifier)


@app.route("/register", methods=["GET", "POST"])
def register():
    abort(403, description="Public registration is disabled. Accounts must be provisioned by an Admin / Lead Investigator.")

@app.route("/logout", methods=["POST"])
def logout():
    validate_csrf()
    session.clear()
    return redirect(url_for("login"))

@app.route("/")
@login_required
def splash():
    return render_template("splash.html")

@app.route("/inspector", methods=["GET", "POST"])
@login_required
def index():
    metadata = None
    error = None
    image_data = None

    if request.method == "POST":
        validate_csrf()
        file = request.files.get("image_file")
        if not file or file.filename == "":
            error = "Please upload a valid image file."
        else:
            image_bytes = file.read()
            metadata, error = parse_exif(image_bytes)
            image_data = generate_preview_base64(image_bytes)

    return render_template("index.html", metadata=metadata, error=error, image_data=image_data)

if __name__ == "__main__":
    app.run(debug=True, port=5001)