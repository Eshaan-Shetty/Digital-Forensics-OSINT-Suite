# Digital Forensics & OSINT Suite (DFOS) — Project Handover & MCA Synopsis Reference

> **Purpose:** Technical handover, viva preparation, and Semester 3 → Semester 4 continuity document for the **Digital Forensics & OSINT Suite (DFOS)** codebase located in `Final/`.

---

## 1. Final Project Title & One-Line Summary

**Title:** *Digital Forensics & OSINT Suite (DFOS): A Modular, Self-Contained Workspace for Multi-Carrier Steganography, Metadata Provenance Analysis, and Evidence Triage*

**One-Line Summary:** A unified, non-destructive digital forensics web platform combining role-based investigator access and tamper-evident audit logging with client-side AES-256-CBC multi-carrier steganography (**StegaCrypt**) and server-side in-memory camera/GPS metadata inspection (**EXIFInspector**).

---

## 2. Domain Overview, Motivation & Exact Problem Statement

Digital forensic investigations frequently rely on fragmented, single-purpose utilities or cloud-hosted web tools that force analysts to upload sensitive evidence files to third-party servers, risking chain-of-custody breaches and metadata alteration. Existing standalone steganography and metadata tools also rarely enforce unified investigator authentication, role separation, or centralized audit logging, while standard floating-point GPS conversions and compressed messaging transfers often introduce coordinate drift or unhandled parser failures. **DFOS** addresses these gaps by consolidating forensic modules behind a single Flask-based authenticated workspace (`dashboard/`) where **StegaCrypt** performs all cryptographic and carrier-embedding operations locally in the browser via the Web Crypto API and **EXIFInspector** parses JPEG, HEIC, PNG, and TIFF structures strictly in memory without modifying source files or calling external lookup APIs.

---

## 3. Two-Semester Scope

### Semester 3 (Implemented Working Prototype)
- **Centralized Workspace & Security Foundation (`dashboard/`):**
  - Role-Based Access Control (`lead` / Lead Investigator vs. `investigator` / Standard Investigator) via Flask-Login (`0.6.3`) and SQLite (`instance/suite.db`).
  - Lead Investigator user provisioning (`/enroll`), full account editing (`/users/<id>/edit`), role updates, and deletion (`/users/<id>/delete`) with preserved historical audit logs.
  - CSRF token validation (`dashboard/app/security.py`), account lockout after 5 failed sign-ins within 15 minutes (`LOCKOUT_LIMIT = 5`), session hardening (`HttpOnly`, `SameSite=Lax`, 8-hour lifetime), and 7-day Chart.js activity + DataTables audit log views.
  - Unified light-white glassmorphic UI with arctic/ice-blue camo textures matching across Login, Dashboard, StegaCrypt, and EXIFInspector.
- **Module 01 — StegaCrypt (`stegacrypt/`):**
  - Client-side multi-carrier encoding/decoding across Images (`PNG`, `BMP`, `JPG`/`JPEG`), `PDF` documents, Audio (`WAV` 16-bit/8-bit PCM + automatic in-browser `MP3`-to-WAV conversion via Web Audio API), and Video (`MP4`/`AVI`).
  - `AES-256-CBC` encryption with `PBKDF2` (`SHA-256`, `100,000` rounds, random 16-byte salt & 16-byte IV) and custom `STEG` binary packet framing, mounted under `/stegacrypt/` and connected to `/api/auth/*`.
- **Module 02 — EXIFInspector (`dashboard/app/exif.py` & standalone `exif/`):**
  - Multi-parser EXIF extraction (`Pillow` `_getexif()`, `getexif()`, `IFD.Exif`, `IFD.GPSInfo`, plus `ExifRead` MakerNotes decoding) supporting `JPEG`, `HEIC`/`HEIF` (`pillow_heif`), `PNG`, and `TIFF` up to `32 MB`.
  - Exact rational `Fraction`-based DMS-to-decimal GPS conversion with safe `0/0` zero-denominator handling, browser-safe JPEG preview generation, and Leaflet coordinate preview.
- **Modules 03 & 04 (`WhatsApp Chat Forensics`, `PyTriage`):**
  - Registered as Phase II staged pipeline cards in the UI and dashboard metadata (`dashboard/app/dashboard.py`).

### Semester 4 (Implementation Completion, Optimization, Benchmarking, Deployment & Thesis)
- **Complete Modules 03 & 04:**
  - Implement **WhatsApp Chat Forensics** (Phase II): local `.txt` chat export parser, timeline extraction, deleted-message detection, participant statistics, and keyword/IOC indicator highlighting.
  - Implement **PyTriage** (Phase II): streaming `MD5`, `SHA-1`, and `SHA-256` hashing, magic-byte signature verification against file extensions, and entropy/extension-spoofing alerts.
- **Algorithm & Security Optimization:**
  - Upgrade StegaCrypt's `AES-256-CBC` payload verification to authenticated encryption (`AES-256-GCM` or `AES-CBC + HMAC-SHA256`), and explore DCT-domain JPEG embedding and ISOBMFF `udta`/`free` atom insertion for `MP4` instead of EOF trailer appending.
  - Bundle Leaflet and Bootstrap/font assets locally for 100% air-gapped rendering without external CDN requests.
- **Automated Testing & Benchmarking:**
  - Build a formal `pytest` suite (unit, integration, RBAC, CSRF, lockout, and stego round-trip tests) and benchmark throughput/capacity/PSNR across image resolutions, audio durations, and large HEIC/RAW images.
- **Production Deployment & MCA Thesis:**
  - Package with a WSGI server (Gunicorn/Waitress), environment-driven secrets/config, PostgreSQL migration option, formal architecture/DFD diagrams, and final MCA dissertation.

---

## 4. Folder Structure

*(Excludes `.venv/`, `__pycache__/`, `.git/`, `node_modules/`, `.DS_Store`, and runtime `dashboard/instance/` secrets/database files.)*

```text
Final/
├── PROJECT_HANDOVER.md
├── dashboard/
│   ├── requirements.txt
│   ├── run.py
│   └── app/
│       ├── __init__.py               # Flask app factory, CSP/CORS headers, /stegacrypt/ mount
│       ├── auth.py                   # Login, enroll, edit_user, role/delete, /api/auth/* endpoints
│       ├── dashboard.py              # Module registry, 7-day activity aggregation, / route
│       ├── exif.py                   # /exif blueprint, rational GPS math, MakerNote & HEIC parsing
│       ├── extensions.py             # SQLAlchemy & Flask-Login extension instances
│       ├── models.py                 # User & AuditLog ORM models, lockout query, lead seeding
│       ├── security.py               # Per-session CSRF token generation & constant-time verification
│       ├── static/
│       │   ├── favicon.svg
│       │   ├── css/app.css           # Light-white glassmorphic & camo theme styles
│       │   ├── img/
│       │   │   ├── camo-blue.jpg
│       │   │   └── camo-white.jpg
│       │   ├── js/
│       │   │   ├── auth.js           # Password show/hide toggle
│       │   │   └── dashboard.js      # Live clock, localized <time>, Chart.js & DataTables init
│       │   ├── exif/
│       │   │   ├── css/{splash.css, theme.css}
│       │   │   └── js/mesh.js
│       │   └── vendor/
│       │       ├── bootstrap.min.css
│       │       ├── chart.umd.min.js
│       │       ├── dataTables.dataTables.min.css
│       │       ├── dataTables.min.js
│       │       └── jquery.min.js
│       └── templates/
│           ├── auth_base.html
│           ├── dashboard.html
│           ├── edit_user.html
│           ├── enroll.html
│           ├── flashes.html
│           ├── login.html
│           ├── not_found.html
│           └── exif/{index.html, login.html, splash.html}
├── exif/                             # Standalone EXIFInspector copy sharing dashboard/instance/suite.db
│   ├── app.py
│   ├── requirements.txt
│   ├── .secret_key
│   ├── static/
│   │   ├── css/{splash.css, theme.css}
│   │   └── js/mesh.js
│   └── templates/{index.html, login.html, splash.html}
└── stegacrypt/                       # Client-side Multi-Carrier Steganography frontend (mounted at /stegacrypt/)
    ├── encryption.png
    ├── index.html
    ├── login.html
    ├── script.js
    ├── splash.css
    ├── splash.html
    └── style.css
```

---

## 5. Hardware, Software & Exact Tech Stack

### Development & Target Environment
- **Operating System:** macOS (tested on Apple Silicon / Homebrew Python environment); cross-platform compatible with Linux and Windows Python 3.12+ environments.
- **Recommended Hardware:** 8 GB+ RAM, dual-core CPU or higher, ~500 MB free disk space (for Python environment and sample test media).
- **Supported Browsers:** Modern Chromium (Chrome/Edge), Firefox, or Safari with Web Cryptography API (`window.crypto.subtle`), HTML5 Canvas 2D, and Web Audio API (`AudioContext`) support.

### Python Runtime & Backend Dependencies
- **Python Version:** `Python 3.14.6` (virtual environment in `dashboard/.venv/`)
- **Declared Dependencies (`dashboard/requirements.txt`):**
  - `Flask==3.1.2`
  - `Flask-SQLAlchemy==3.1.1`
  - `Flask-Login==0.6.3`
  - `ExifRead==3.5.1`
  - `pillow==12.3.0`
  - `pillow_heif==1.8.1`
- **Additional Resolved Packages in `dashboard/.venv` (`pip list`):**
  - `SQLAlchemy==2.1.8`, `Werkzeug==3.1.9`, `Jinja2==3.1.6`, `MarkupSafe==3.0.4`, `itsdangerous==2.2.0`, `click==8.5.1`, `blinker==1.9.0`, `typing_extensions==4.16.0`
- **Standalone EXIF (`exif/requirements.txt`):**
  - `Flask==3.1.3`, `ExifRead==3.5.1`, `pillow==12.3.0`, `pillow_heif==1.8.1`, `Werkzeug==3.1.8`, `Jinja2==3.1.6`, `MarkupSafe==3.0.3`, `itsdangerous==2.2.0`, `click==8.5.0`, `blinker==1.9.0`
- **Database:** Local SQLite (`dashboard/instance/suite.db`) via SQLAlchemy ORM (`users` and `audit_logs` tables).

### Frontend & Client-Side Libraries
- **Local Vendored Assets (`dashboard/app/static/vendor/`):**
  - `Bootstrap v5.3.3` (`bootstrap.min.css`)
  - `Chart.js v4.4.6` (`chart.umd.min.js`)
  - `jQuery v3.7.1` (`jquery.min.js`)
  - `DataTables v2.1.8` (`dataTables.min.js`, `dataTables.dataTables.min.css`)
- **Browser Native Web APIs (`stegacrypt/script.js`):**
  - Web Cryptography API (`PBKDF2` SHA-256 + `AES-CBC` 256-bit)
  - HTML5 Canvas 2D (`getImageData` / `putImageData` / `toDataURL`)
  - Web Audio API (`AudioContext.decodeAudioData` for MP3 → 16-bit PCM WAV conversion)
  - File / Blob / `DataView` / `Uint8Array` APIs
- **EXIFInspector UI Extras (`dashboard/app/templates/exif/index.html`):**
  - `Bootstrap 5.3.3` & `Leaflet 1.9.4` (map preview using OpenStreetMap tiles when online; coordinate and Google Maps verification link remain available offline).

### Test Datasets / Media Formats Supported
- **StegaCrypt:** Lossless `PNG`/`BMP`, lossy `JPG`/`JPEG`, `PDF` documents, `WAV` (8-bit/16-bit Linear PCM) & `MP3` audio, `MP4` & `AVI` video containers.
- **EXIFInspector:** Original camera `JPEG`/`JPG`, `HEIC`/`HEIF` (Apple/Samsung mobile photos), `PNG`, `TIFF` up to `32 MB` (`MAX_CONTENT_LENGTH`).

---

## 6. Detailed Module Breakdown

### Core Platform — Authentication, RBAC & Audit Dashboard (`dashboard/`)
- **Purpose:** Central entry point enforcing authentication, Lead/Investigator role separation, user lifecycle management, and tamper-evident local session auditing.
- **Key Features:**
  1. Role-based views (`Admin Dashboard` for `lead` vs. `Forensics Dashboard` for `investigator`), per-user or station-wide 7-day Chart.js activity graphs, and searchable DataTables audit logs.
  2. Full Lead Investigator user management: provision (`/enroll`), edit display name/username/role/password (`/users/<id>/edit`), and remove accounts (`/users/<id>/delete`) while preserving historical `AuditLog` entries (`user_id` set to `NULL`).
  3. Brute-force lockout (`LOCKOUT_LIMIT = 5` failures per 15 minutes), constant-time dummy-hash comparison on unknown usernames, CSRF protection (`secrets.compare_digest`), and JSON auth APIs (`/api/auth/*`) for StegaCrypt integration.
- **Input / Output Formats:** HTML form POSTs (`application/x-www-form-urlencoded`) & JSON REST payloads (`application/json`) → SQLite `users` & `audit_logs` records, rendered Jinja2 HTML, and JSON responses.
- **Core Algorithms / Libraries:** `Flask 3.1.2`, `Flask-Login 0.6.3`, `Flask-SQLAlchemy 3.1.1`, `Werkzeug` scrypt/PBKDF2 password hashing (`generate_password_hash` / `check_password_hash`), `Chart.js 4.4.6`, `DataTables 2.1.8`.
- **Routes / Endpoints:**
  - `GET /` (`dashboard.home`)
  - `GET, POST /login` (`auth.login`), `POST /logout` (`auth.logout`)
  - `GET, POST /enroll` (`auth.enroll`), `GET, POST /users/<int:user_id>/edit` (`auth.edit_user`), `POST /users/<int:user_id>/role` (`auth.update_user_role`), `POST /users/<int:user_id>/delete` (`auth.delete_user`)
  - `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/register`, `GET /api/auth/session`, `POST /api/auth/logout`
- **Completion Status:** **Completed (100% — Phase I Core)**.

---

### Module 01 — StegaCrypt: Multi-Carrier Steganography Engine (`stegacrypt/`)
- **Purpose:** Conceal and extract encrypted secret text payloads inside common multimedia and document carriers entirely client-side without uploading files or keys to any server.
- **Key Features:**
  1. Four carrier modes in one UI: **Image** (`PNG`/`BMP` 24-bit RGB spatial LSB + `JPEG` post-`0xFFD9` EOI trailer), **PDF** (EOF trailer encapsulation with legacy v1 decoder fallback), **Audio** (`WAV` 8/16-bit PCM sample LSB + in-browser `MP3`-to-WAV conversion via `AudioContext`), and **Video** (`MP4`/`AVI` container trailer encapsulation).
  2. Optional `AES-256-CBC` encryption with auto-generated 16-char keys or custom passphrases, real-time bit-capacity meter, and `STEG` binary packet header (`[Magic "STEG" 4B][Version 1B][Flags 1B][Length 4B Big-Endian][Payload][EOF Delimiter]`).
  3. Built-in media previews, one-click stego file download, key clipboard copy, and pre-filled Gmail compose instructions helper (`send*ViaGmail`).
- **Input / Output Formats:**
  - *Inputs:* Secret UTF-8 text + secret key + cover file (`.png`, `.bmp`, `.jpg`/`.jpeg`, `.pdf`, `.wav`, `.mp3`, `.mp4`, `.avi`).
  - *Outputs:* Downloadable stego carrier (`stego_*.png`, `stego_*.jpg`, `stego_*.pdf`, `stego_*.wav`, `stego_*.mp4`/`.avi`) on Encode; decrypted UTF-8 plaintext on Decode.
- **Core Algorithms / Libraries:** `StegoCrypto` using Web Crypto API (`PBKDF2` SHA-256 at `100,000` iterations → `AES-256-CBC`, 16-byte random salt & IV, `STEG_SEC_v1:` verification prefix); HTML5 Canvas `ImageData` RGB LSB; RIFF/WAVE binary header parser (`parseWavHeader`) & encoder (`audioBufferToWav`); Web Audio API.
- **Routes / Endpoints:**
  - Served directly by Flask in `dashboard/app/__init__.py`: `GET /stegacrypt/` and `GET /stegacrypt/<path:filename>` (`login.html`, `splash.html`, `index.html`, `script.js`, `style.css`, `splash.css`, `encryption.png`).
  - Syncs session with `/api/auth/session`, `/api/auth/login`, `/api/auth/logout`.
- **Completion Status:** **Completed (100% — Live)**.

---

### Module 02 — EXIFInspector: Camera Telemetry, MakerNotes & Rational GPS Inspector (`dashboard/app/exif.py` & `exif/`)
- **Purpose:** Non-destructively extract standard EXIF tags, manufacturer-specific MakerNotes, and exact GPS coordinates from evidence images strictly in memory.
- **Key Features:**
  1. Multi-format support including Apple/Samsung `.heic`/`.heif` (via `pillow_heif.register_heif_opener()`), `JPEG`, `PNG`, and `TIFF` up to `32 MB`, generating an in-memory JPEG base64 preview (`1200×1200` max thumbnail) for browser display.
  2. Exact rational DMS-to-decimal GPS conversion (`convert_to_degrees()`) using Python `fractions.Fraction` (`d + m/60 + s/3600`) with hemisphere sign handling and `0/0` zero-denominator protection.
  3. Proprietary MakerNote decoding via `ExifRead` (`process_file(..., details=True)`) into collapsible manufacturer tables, plus Leaflet coordinate preview and audit logging (`exif.inspect`) on every upload.
- **Input / Output Formats:**
  - *Inputs:* Multipart image upload (`image_file`: `.jpg`, `.jpeg`, `.png`, `.tiff`, `.heic`, `.heif`) + CSRF token.
  - *Outputs:* Server-rendered HTML tables (EXIF tags + decoded MakerNotes), decimal `latitude`/`longitude` (6-decimal precision), embedded Leaflet map pin, Google Maps URL, and `AuditLog` record.
- **Core Algorithms / Libraries:** `Pillow 12.3.0` (`Image`, `ExifTags.TAGS`, `GPSTAGS`, `IFD`), `pillow_heif 1.8.1`, `ExifRead 3.5.1`, Python `fractions.Fraction`, `Leaflet 1.9.4`.
- **Routes / Endpoints:**
  - Integrated blueprint (`bp = Blueprint("exif", __name__, url_prefix="/exif")`):
    - `GET, POST /exif/login` (`exif.login`), `POST /exif/logout` (`exif.logout`)
    - `GET /exif/` (`exif.splash`), `GET, POST /exif/inspector` (`exif.index`)
  - Standalone copy (`exif/app.py`, port `5001`): `/login`, `/logout`, `/`, `/inspector` (connects to `../dashboard/instance/suite.db`).
- **Completion Status:** **Completed (100% — Live)**.

---

### Module 03 — WhatsApp Chat Forensics (Planned — Phase II)
- **Purpose:** Parse exported WhatsApp chat logs locally to reconstruct communication timelines, detect deleted/redacted entries, and surface indicators of compromise (IOCs).
- **Planned Key Features:**
  1. Support Android & iOS `.txt` chat export date/timestamp formats locally in memory.
  2. Extract participant activity distributions, deleted-message markers, URLs/domains/IOCs, and media attachment references.
  3. Generate searchable timeline tables and exportable forensic summaries logged to `AuditLog`.
- **Input / Output Formats:** *Input:* Exported WhatsApp `.txt` (or `.zip`) chat archive. *Output:* Parsed timeline view, participant metrics, and IOC report.
- **Core Algorithms / Libraries:** Planned Python regex/state-machine parser + `DataTables` / `Chart.js` visualizations.
- **Routes / Endpoints:** Registered in `MODULES` (`dashboard/app/dashboard.py`); currently displays `"Status: Standby"` and a Phase II staged alert.
- **Completion Status:** **Planned / Standby (0% backend implemented — scheduled for Semester 4)**.

---

### Module 04 — PyTriage: Static File Hashing & Magic-Byte Triage (Planned — Phase II)
- **Purpose:** Perform rapid static triage on suspect files by computing cryptographic digests and verifying true file headers against claimed extensions.
- **Planned Key Features:**
  1. Compute `MD5`, `SHA-1`, and `SHA-256` hashes locally without modifying original evidence bytes.
  2. Inspect leading magic bytes / file signatures to detect extension spoofing (e.g., an executable renamed to `.pdf` or `.jpg`).
  3. Record file triage events and hashes in the workstation `AuditLog`.
- **Input / Output Formats:** *Input:* Arbitrary suspect file upload (subject to `32 MB` limit). *Output:* Hash summary (`MD5`, `SHA-1`, `SHA-256`), detected MIME/magic signature, and spoofing status flag.
- **Core Algorithms / Libraries:** Planned Python `hashlib` + magic-byte signature table / `python-magic` (or pure-Python signature matcher).
- **Routes / Endpoints:** Registered in `MODULES` (`dashboard/app/dashboard.py`); currently displays `"Status: Standby"` and a Phase II staged alert.
- **Completion Status:** **Planned / Standby (0% backend implemented — scheduled for Semester 4)**.

---

## 7. System Architecture & End-to-End Data Flow

```text
+-----------------------------------------------------------------------------+
|                         Investigator Browser Client                         |
|  - Dashboard UI (Bootstrap 5.3, Chart.js 4.4, DataTables 2.1)               |
|  - StegaCrypt Engine (Web Crypto AES-256-CBC, Canvas LSB, Web Audio WAV)    |
+--------------------------+-------------------------------+------------------+
                           | HTTPS/HTTP (Session Cookie)   | Static /stegacrypt/*
                           v                               v
+-----------------------------------------------------------------------------+
|                    Flask Application Server (dashboard/run.py)              |
|  +------------------+   +-------------------+   +------------------------+  |
|  | auth.py &        |   | dashboard.py      |   | exif.py (/exif/*)      |  |
|  | security.py      |   | (/, 7-day metrics |   | - Pillow + pillow_heif |  |
|  | (CSRF, Lockout,  |   |  & module cards)  |   | - ExifRead MakerNotes  |  |
|  |  /api/auth/*)    |   +-------------------+   | - Fraction GPS Math    |  |
|  +--------+---------+                           +-----------+------------+  |
|           |                                                 |               |
|           v                                                 v               |
|  +-----------------------------------------------------------------------+  |
|  |       SQLAlchemy ORM -> SQLite (dashboard/instance/suite.db)          |  |
|  |       Tables: users | audit_logs                                      |  |
|  +-----------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------+
```

### End-to-End Data Flows (Block-Diagram Ready)

1. **Authentication & Dashboard Flow:**
   1. User opens `/` → `Flask-Login` checks session cookie; unauthenticated requests redirect to `/login`.
   2. User submits credentials + CSRF token to `POST /login` (or JSON to `POST /api/auth/login`) → `auth.py` checks `recent_failures()` (`< 5` in 15 min) and verifies password hash against SQLite `users` (`dashboard/instance/suite.db`).
   3. On success, session cookie is marked `HttpOnly`/`SameSite=Lax`, `last_login_at` updates, `AuditLog` records `auth.login.success`, and `/` renders role-specific KPI cards, 7-day activity chart, user roster (Lead only), and live module launchers.

2. **StegaCrypt Client-Side Flow (Zero Evidence Upload):**
   1. User launches `/stegacrypt/splash.html` → JS syncs active session via `GET /api/auth/session` and displays role badge.
   2. On `/stegacrypt/index.html`, user selects carrier mode (`Image`, `PDF`, `Audio`, or `Video`) and drops a cover file + secret text.
   3. **Encode:** If AES-256 is enabled, `StegoCrypto.encrypt()` derives a 256-bit key via `PBKDF2` (`SHA-256`, `100,000` rounds, 16B random salt) and encrypts `STEG_SEC_v1:<message>` with `AES-CBC` (16B random IV). `buildStegoPacket()` prepends `[STEG][0x01][flags][len]` and embeds via Canvas RGB LSB (`PNG`/`BMP`), RIFF PCM sample LSB (`WAV`/converted `MP3`), or EOF/container trailer (`JPG`, `PDF`, `MP4`, `AVI`), then yields a local Blob download.
   4. **Decode:** Decoder parses the `STEG` packet from raw trailer bytes or Canvas/WAV LSBs, derives the key using the embedded salt/IV, decrypts, validates `STEG_SEC_v1:`, and reveals plaintext in the UI.

3. **EXIFInspector Server-Side In-Memory Flow:**
   1. User launches `/exif/` and navigates to `/exif/inspector`.
   2. User uploads a `.jpg`/`.heic`/`.png`/`.tiff` file (`<= 32 MB`) with CSRF token via `POST /exif/inspector`.
   3. `exif.py` reads raw bytes into `io.BytesIO(image_bytes)` (never writing the upload to disk):
      - `extract_all_exif()` collects tags across `_getexif()`, `getexif()`, `IFD.Exif`, and `IFD.GPSInfo`.
      - `extract_gps_data()` converts DMS tuples via `fractions.Fraction` (`d + m/60 + s/3600`) to 6-decimal coordinates.
      - `extract_makernote_data()` invokes `exifread.process_file()` for manufacturer telemetry.
      - `generate_preview_base64()` creates a browser-safe `1200×1200` JPEG base64 thumbnail.
   4. `record_audit("exif.inspect", ...)` logs the sanitized filename to SQLite `audit_logs`, and `exif/index.html` renders the preview, Leaflet map card, EXIF tag table, and collapsible MakerNotes table.

---

## 8. Testing Done, Sample Test Cases, Performance Observations & Major Bugs Fixed

### Testing Done (Observed via Flask `test_client()` & Node Syntax Verification)
- **Automated Route, Auth & RBAC Verification (Python `test_client()`):**
  - Verified unauthenticated access to `/` redirects to `/login`, and `/api/auth/status` / `/api/auth/session` return valid JSON.
  - Verified `POST /api/auth/login` rejects invalid credentials (`401` with `"That username and password do not match."`) and opens authenticated sessions for valid Lead credentials (`200`).
  - Verified authenticated Lead access (`200`) to `/`, `/enroll`, `/users/1/edit`, `/users/2/edit`, `/exif/`, `/exif/inspector`, `/stegacrypt/splash.html`, `/stegacrypt/index.html`, `/static/css/app.css`, `/static/img/camo-blue.jpg`, and `/static/img/camo-white.jpg`.
  - Verified RBAC enforcement: non-lead `investigator` sessions (`analyst1`) are denied Lead routes (`/users/1/edit` returns `302` redirect) while receiving investigator-scoped dashboard views (`Phase II` staged alerts for WhatsApp Chat Forensics and PyTriage).
  - Verified standalone `exif/app.py` resolves `dashboard/instance/suite.db` (`exists: True`) and serves `/login` (`200`) and `/` (`302` when unauthenticated) using `dashboard/.venv`.
- **Client-Side JavaScript Verification (Node):**
  - Validated all inline `<script>` blocks (individually and combined per page to detect global scope redeclarations) across `stegacrypt/splash.html`, `stegacrypt/index.html`, and `stegacrypt/login.html`.

### Sample Test Cases Matrix

| Test ID | Module | Input / Action | Expected Result | Observed Status |
|---|---|---|---|---|
| **TC-01** | Auth & Lockout | `POST /api/auth/login` with wrong password | `401` JSON error, `auth.login.failure` audit row; locks at 5 attempts / 15 min | **Pass** |
| **TC-02** | RBAC & User Edit | Lead opens `/users/1/edit` vs. Investigator opens `/users/1/edit` | Lead receives `200` Edit User form; Investigator receives `302` redirect | **Pass** |
| **TC-03** | Dashboard Views | Lead & Investigator `GET /` | Lead sees User Management & `Case intake in Phase II`; Investigator sees `Phase II` tool alerts | **Pass** |
| **TC-04** | StegaCrypt Mount | `GET /stegacrypt/splash.html` & `/stegacrypt/index.html` | HTTP `200`, valid JS execution, role pill displayed after session sync | **Pass** |
| **TC-05** | EXIFInspector Auth | `GET /exif/` & `/exif/inspector` (authenticated) | HTTP `200`, CSRF-protected upload form, shared SQLite session | **Pass** |
| **TC-06** | Stripped Metadata | Upload WhatsApp-compressed image (no EXIF) to `parse_exif()` | Safely returns `"No EXIF metadata found in this image."` without crash | **Verified in code** |
| **TC-07** | Zero-Denominator GPS | Image containing `0/0` rational GPS tag | `_to_rational()` returns `Fraction(0)` instead of `ZeroDivisionError` | **Verified in code** |

### Performance & UX Observations
- **In-Memory Processing:** Both StegaCrypt (`ArrayBuffer` / Canvas) and EXIFInspector (`io.BytesIO`, `32 MB` cap) avoid temporary disk writes; `EXIFInspector` downscales previews to `1200×1200` JPEG (quality `85`) so large HEIC/TIFF files render quickly in browser previews.
- **Audio LSB Capacity & MP3 Conversion:** Converting compressed `.mp3` files to 16-bit PCM WAV via `AudioContext` expands file size significantly (uncompressed PCM), and decoding always expects the generated `.wav` output since lossy MP3 frames discard LSBs.
- **Fast Stego Pre-Check:** Both PNG/BMP Canvas decoding (`stegacrypt/script.js` lines 560–568) and WAV sample decoding (lines 1185–1193) inspect the first 10 bytes for the `STEG` magic header before scanning the rest of the carrier, avoiding full-file bit extraction on non-stego media.

### Major Bugs Fixed During Development
1. **StegaCrypt Splash Header Missing User Role Pill (`SyntaxError` + Redirect Race):** `stegacrypt/splash.html` previously contained two separate global `<script>` blocks that both declared `const logoutBtn` (and later `const navbar`), causing a `SyntaxError` that prevented `syncSession()` from running, plus an early `localStorage` check that redirected dashboard-authenticated users to `login.html` before `/api/auth/session` could respond. Consolidated into an IIFE checking `/api/auth/session` first and fixed `API_BASE` to use same-origin paths under `/stegacrypt/`.
2. **Workspace Consolidation & Broken Path References:** Renamed `digital-forensics-osint-suite` → `dashboard/`, `exif_tool` → `exif/`, and `StegaCrypt-By-Eshaan-Shetty` → `stegacrypt/`; updated `steg_path` in `dashboard/app/__init__.py`, updated `SUITE_DB_PATH` in `exif/app.py`, and removed duplicate `exif/venv`.
3. **Phase Labels on Live & Standby Tools:** Updated `dashboard/app/dashboard.py` and `dashboard/app/templates/dashboard.html` so Phase I holds the two live modules (`Steganography Engine` & `EXIF Metadata Inspector`) and Phase II holds the two standby modules (`WhatsApp Chat Forensics` & `PyTriage`), rendered dynamically via `{{ module.phase }}`.
4. **UI Consistency, Contrast & Layout Fixes:** Unified Dashboard, Login, Enroll, Edit User, StegaCrypt, and EXIFInspector under a single light-white glassmorphic + arctic/blue camo design system; fixed `LEAD INVESTIGATOR` role badge wrapping (`white-space: nowrap`), single-line hero/manifest headings, aligned form buttons, and consistent white + `#2563eb` hover buttons.

---

## 9. Current Limitations & Realistic Semester 4 Roadmap

### Current Limitations (Honest Technical Assessment)
1. **Standby Modules Not Yet Implemented:** `WhatsApp Chat Forensics` (Phase II) and `PyTriage` (Phase II) are UI pipeline placeholders only.
2. **Trailer-Based Steganography Detectability & Fragility:** `JPG`, `PDF`, `MP4`, and `AVI` carriers append the `STEG` packet past EOF/container markers rather than modifying DCT coefficients or container atoms (`udta`/`free`); this preserves visual/playback fidelity and avoids re-encoding but increases file size and is detectable by EOF/binary inspection or stripped by social media re-compression.
3. **Encryption Integrity Check:** `StegaCrypto` uses `AES-256-CBC` with a plaintext prefix (`STEG_SEC_v1:`) rather than an authenticated AEAD cipher (`AES-GCM`) or `Encrypt-then-MAC` (`HMAC-SHA256`), meaning bit-flipping tampering in ciphertext blocks isn't cryptographically authenticated before decryption.
4. **External CDN Assets in EXIFInspector:** `dashboard/app/templates/exif/index.html` and `splash.html` load Bootstrap JS/CSS, Leaflet JS/CSS, Google Fonts, and OpenStreetMap map tiles from public CDNs; when strictly offline, styling/map tiles degrade unless locally bundled.
5. **Development Server & Single-Node SQLite:** `dashboard/run.py` uses Flask's built-in development server (`debug=True`) and SQLite, which is ideal for single-workstation/demo usage but not multi-worker production concurrency.
6. **No Automated `pytest` Suite Yet:** Verification currently relies on targeted Flask `test_client()` and Node checks rather than a persistent `tests/` regression suite.

### Realistic Semester 4 Roadmap
1. **Weeks 1–3:** Implement **PyTriage** (Phase II) blueprint (`MD5`/`SHA-1`/`SHA-256`, magic-byte header verification, extension-spoofing detection) and **WhatsApp Chat Forensics** (Phase II) local `.txt` parser + timeline/IOC dashboard.
2. **Weeks 4–5:** Upgrade `StegoCrypto` from `AES-256-CBC` to `AES-256-GCM` (Web Crypto native AEAD) while maintaining v1 read compatibility, and vendor Leaflet locally for full offline EXIF map rendering.
3. **Weeks 6–7:** Write a formal `pytest` suite (`tests/`) covering auth, RBAC, CSRF, lockout, EXIF/HEIC/GPS edge cases, and StegaCrypt round-trips; collect PSNR/capacity/latency benchmarks for the thesis.
4. **Weeks 8–10:** Configure production WSGI deployment (`gunicorn` + environment-based `SECRET_KEY` / reverse-proxy config) and finalize the MCA project report, DFD/architecture diagrams, and defense slides.

---

## 10. Recommended Screenshots & Demo Checklist

### Startup Command
```bash
cd "/Users/eshaanshetty/Documents/ES I MCA/3rd Sem/Major_Project/Final"
./dashboard/.venv/bin/python dashboard/run.py
```
Open `http://127.0.0.1:5050` in Chrome/Safari.

### Recommended Screenshots for Report & Slides
1. **Sign-In Page (`/login`):** Shows split white-camo & ice-blue-camo layout, `DFOS` module overview (`01`–`04`), and login card.
2. **Admin Dashboard (`/` as Lead Investigator):** Shows `Lead Investigator` role pill, 4 KPI cards (`Investigators`, `Audit events`, `Evidence items`, `Modules live`), 4 module cards, 7-day `Chart.js` activity graph, `Authorized Users & Roles` table (`Edit` / `Remove` / `+ Add User`), and searchable `Station Audit Log`.
3. **User Management (`/enroll` or `/users/<id>/edit`):** Demonstrates RBAC account provisioning and editing.
4. **StegaCrypt Splash & Engine (`/stegacrypt/splash.html` & `/stegacrypt/index.html`):** Show Image LSB encode result with auto-generated AES-256 key + capacity meter, and Decode revealing the hidden message.
5. **EXIFInspector Splash & Results (`/exif/` & `/exif/inspector`):** Show an uploaded sample photo displaying camera tags, decoded MakerNotes table, rational GPS coordinates, and Leaflet map preview.

### Safe Dummy Files to Prepare Before Live Viva Demo
*(Use only synthetic or non-personal sample files — never personal photos or private chats.)*
- **1 × Cover PNG** (e.g., a clean landscape stock/synthetic `.png`, ≥ `800×600`) for StegaCrypt Image LSB Encode/Decode.
- **1 × Sample PDF** (e.g., a blank/dummy 1-page `.pdf`) for StegaCrypt PDF trailer demo.
- **1 × Short WAV clip** (e.g., a 3–5 second royalty-free `.wav` tone/clip) for StegaCrypt Audio LSB demo.
- **1 × Public/Sample EXIF+GPS Photo** (e.g., a synthetic or public-domain camera `.jpg`/`.heic` with sample GPS EXIF tags, such as `exif-samples` from GitHub) **plus** **1 × Stripped Image** (e.g., a plain screenshot) to prove EXIFInspector safely reports `"No EXIF metadata found in this image."`.

---

## 11. Key Official Libraries, Standards & Technical Docs Used (Vancouver Citation Reference)

1. Pallets Projects. **Flask** (Version 3.1.2) [Software & Documentation]. Available from: https://flask.palletsprojects.com/
2. Pallets Projects. **Werkzeug** (Version 3.1.9) [Software & Documentation]. Available from: https://werkzeug.palletsprojects.com/
3. SQLAlchemy Authors. **SQLAlchemy** (Version 2.1.8) & **Flask-SQLAlchemy** (Version 3.1.1) [Software & Documentation]. Available from: https://www.sqlalchemy.org/ and https://flask-sqlalchemy.palletsprojects.com/
4. Countryman M. **Flask-Login** (Version 0.6.3) [Software & Documentation]. Available from: https://flask-login.readthedocs.io/
5. Clark A, Lundh F, et al. **Pillow (PIL Fork)** (Version 12.3.0) [Software & Documentation]. Available from: https://pillow.readthedocs.io/
6. BigCat88. **pillow-heif** (Version 1.8.1) [Software & Documentation]. Available from: https://pillow-heif.readthedocs.io/
7. Ianaré Sévi, et al. **ExifRead** (Version 3.5.1) [Software & Documentation]. Available from: https://pypi.org/project/ExifRead/
8. World Wide Web Consortium (W3C). **Web Cryptography API** (PBKDF2 & AES-CBC Specifications) [Technical Standard]. Available from: https://www.w3.org/TR/WebCryptoAPI/
9. World Wide Web Consortium (W3C). **Web Audio API** & **HTML Living Standard — Canvas 2D Context** [Technical Standards]. Available from: https://www.w3.org/TR/webaudio/ and https://html.spec.whatwg.org/multipage/canvas.html
10. National Institute of Standards and Technology (NIST). **FIPS PUB 197: Advanced Encryption Standard (AES)** & **NIST SP 800-132: Recommendation for Password-Based Key Derivation (PBKDF2)**. Gaithersburg, MD: NIST; 2001/2010. Available from: https://csrc.nist.gov/publications/fips and https://csrc.nist.gov/publications/detail/sp/800-132/final
11. Camera & Imaging Products Association (CIPA) / JEITA. **Exchangeable image file format for digital still cameras: Exif Version 2.32 (CIPA DC-008)**. Available from: https://www.cipa.jp/std/documents/download_e.html?DC-008-Translation-2019-E
12. Bootstrap Authors. **Bootstrap** (Version 5.3.3); Chart.js Contributors. **Chart.js** (Version 4.4.6); SpryMedia Ltd. **DataTables** (Version 2.1.8); Agafonkin V. **Leaflet** (Version 1.9.4). Available from: https://getbootstrap.com/, https://www.chartjs.org/, https://datatables.net/, and https://leafletjs.com/
