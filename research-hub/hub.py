#!/usr/bin/env python3
"""Research Hub: a one-page, self-hosted research CMS. Python standard library only.

  python3 hub.py                start on http://127.0.0.1:8700 (asks for a password the first time)
  python3 hub.py set-password   change the password and sign out every device
"""
import getpass
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import sqlite3
import sys
import threading
import time
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("HUB_DATA", ROOT / "data"))
PORT = int(os.environ.get("HUB_PORT", "8700"))
PDFS = DATA / "pdfs"
PHOTOS = DATA / "photos"
SECTIONS = {"workshop", "labs", "groups", "universities", "papers", "notes", "thoughts"}
SESSION_SECONDS = 30 * 86400
MAX_JSON = 2 * 1024 * 1024
MAX_PHOTO = 15 * 1024 * 1024
MAX_PDF = 95 * 1024 * 1024  # Cloudflare's free tunnel rejects bodies over 100 MB
STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/voxels.js": ("voxels.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/hero.webp": ("hero.webp", "image/webp"),
    "/source-serif.woff2": ("source-serif.woff2", "font/woff2"),
}
SETTINGS = {
    "title": "Shimu",
    "eyebrow": "Learning. Building. Improving.",
    "headline": "Building Big Ideas from *Small Boxes*",
    "intro": "Exploring LLM agents and agent safety, one tiny block at a time.",
    "workshop_notice": "- Be on time. The door closes at the start.\n"
                       "- Missing one class without a valid reason means a permanent ban from CAIR classes. "
                       "With a valid reason I leave this batch and can apply again.\n"
                       "- The paper must include one or two CAIR co-authors.\n"
                       "- Classes are on Monday mornings and pause during exams and university holidays.",
}
SCHEMA = """
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY, section TEXT NOT NULL, data TEXT NOT NULL,
  pdf_file TEXT, pdf_name TEXT,
  created REAL NOT NULL, updated REAL NOT NULL, deleted REAL);
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL, file TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, expires REAL NOT NULL);
"""


class HttpError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


# ---------- database ----------

@contextmanager
def db():
    con = sqlite3.connect(DATA / "hub.db", timeout=15)
    con.row_factory = sqlite3.Row
    try:
        with con:  # commits on success, rolls back on error
            yield con
    finally:
        con.close()


def get_setting(con, key, default=""):
    row = con.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return row["value"] if row else default


def put_setting(con, key, value):
    con.execute("INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, value))


def init_db():
    PDFS.mkdir(parents=True, exist_ok=True)
    PHOTOS.mkdir(exist_ok=True)
    with db() as con:
        con.executescript(SCHEMA)
        now = time.time()
        for section, items in json.loads((ROOT / "seed.json").read_text("utf-8")).items():
            # Each section loads its starter content once. "seeded" marks databases from before the workshop section.
            if get_setting(con, f"seeded_{section}") or (section != "workshop" and get_setting(con, "seeded")):
                continue
            put_setting(con, f"seeded_{section}", "1")
            for item in items:
                source = item.pop("body_from", None)
                if source:
                    path = ROOT / source
                    if not path.is_file():
                        continue
                    item["body"] = path.read_text("utf-8")
                pdf, stored = ROOT / item.pop("pdf_from", "missing"), None
                if pdf.is_file():
                    stored = f"seed-{secrets.token_hex(8)}.pdf"
                    shutil.copyfile(pdf, PDFS / stored)
                con.execute("INSERT INTO items (section,data,pdf_file,pdf_name,created,updated) VALUES (?,?,?,?,?,?)",
                            (section, json.dumps(item), stored, pdf.name if stored else None, now, now))


def public_item(con, row):
    photos = con.execute("SELECT id FROM photos WHERE item_id=? ORDER BY id", (row["id"],)).fetchall()
    return {"id": row["id"], "section": row["section"], "data": json.loads(row["data"]),
            "pdf": row["pdf_name"], "photos": [p["id"] for p in photos], "created": row["created"], "updated": row["updated"]}


def find_item(con, item_id, include_deleted=False):
    row = con.execute("SELECT * FROM items WHERE id=?", (item_id,)).fetchone()
    if not row or (row["deleted"] and not include_deleted):
        raise HttpError(404, "That entry no longer exists.")
    return row


def clean_fields(raw):
    if not isinstance(raw, dict) or len(raw) > 30:
        raise HttpError(400, "Invalid entry.")
    data = {}
    for key, value in raw.items():
        if not re.fullmatch(r"[a-z_]{1,30}", key) or not isinstance(value, str):
            raise HttpError(400, "Invalid field.")
        if value.strip():
            data[key] = value.strip()
    if not data.get("title"):
        raise HttpError(400, "A name or title is required.")
    if "url" in data and not re.match(r"https?://[^\s]+$", data["url"], re.I):
        raise HttpError(400, "Links must start with http:// or https://")
    return data


# ---------- password, sessions, rate limit ----------

def hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}${digest.hex()}"


def check_password(password, stored):
    salt = bytes.fromhex(stored.split("$")[0])
    return hmac.compare_digest(hash_password(password, salt), stored)


def set_password():
    while True:
        first = getpass.getpass("Choose a password (at least 12 characters): ")
        if len(first) < 12:
            print("Too short. This page can be reached from the internet, so make it long.")
        elif first != getpass.getpass("Type it again: "):
            print("Those did not match.")
        else:
            break
    with db() as con:
        put_setting(con, "password", hash_password(first))
        con.execute("DELETE FROM sessions")
    print("Password saved. Every device has been signed out.")


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


class LoginLimiter:
    """10 failures per address, 200 overall, every 15 minutes."""

    def __init__(self):
        self.lock = threading.Lock()
        self.failures = []

    def claim(self, address):
        """Count an attempt before checking it, so parallel guesses can't slip through."""
        now = time.time()
        with self.lock:
            self.failures = [f for f in self.failures if f[0] > now - 900]
            if len(self.failures) >= 200 or sum(f[1] == address for f in self.failures) >= 10:
                raise HttpError(429, "Too many attempts. Try again in 15 minutes.")
            attempt = (now, address)
            self.failures.append(attempt)
            return attempt

    def release(self, attempt):
        with self.lock:
            if attempt in self.failures:
                self.failures.remove(attempt)


limiter = LoginLimiter()


# ---------- HTTP ----------

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "hub"
    sys_version = ""
    timeout = 60

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Robots-Tag", "noindex, nofollow")
        super().end_headers()

    def reply(self, status, body, content_type="application/json", headers=(), cache="no-store"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        if self.close_connection:
            self.send_header("Connection", "close")
        for name, value in headers:
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def body_length(self, limit):
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise HttpError(411, "Missing content length.")
        if length < 0 or length > limit:
            raise HttpError(413, f"Too large. The limit is {limit // 1024 // 1024} MB.")
        return length

    def read_json(self):
        try:
            value = json.loads(self.rfile.read(self.body_length(MAX_JSON)))
        except ValueError:
            raise HttpError(400, "Invalid JSON.")
        if not isinstance(value, dict):
            raise HttpError(400, "Invalid request.")
        return value

    def cookie_token(self):
        match = re.search(r"(?:^|;\s*)hub_session=([\w-]+)", self.headers.get("Cookie", ""))
        return match.group(1) if match else ""

    def signed_in(self):
        token = self.cookie_token()
        if not token:
            return False
        with db() as con:
            return bool(con.execute("SELECT 1 FROM sessions WHERE token_hash=? AND expires>?",
                                    (token_hash(token), time.time())).fetchone())

    def session_cookie(self, token, max_age):
        secure = "; Secure" if self.headers.get("X-Forwarded-Proto") == "https" else ""
        return ("Set-Cookie", f"hub_session={token}; Path=/; HttpOnly; SameSite=Strict; "
                              f"Max-Age={max_age}{secure}")

    def dispatch(self):
        path = urlsplit(self.path).path
        try:
            if self.command == "GET" and path in STATIC:
                name, content_type = STATIC[path]
                csp = ("default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
                       "img-src 'self' data:; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
                return self.reply(200, (ROOT / "static" / name).read_bytes(), content_type,
                                  [("Content-Security-Policy", csp)])
            # Other sites cannot send this header without a CORS preflight, which is never granted.
            if self.command != "GET" and self.headers.get("X-Hub") != "1":
                raise HttpError(403, "Request blocked.")
            if (self.command, path) == ("POST", "/api/login"):
                return self.login()
            if not self.signed_in():
                raise HttpError(401, "Please sign in.")
            for method, pattern, action in ROUTES:
                match = re.fullmatch(pattern, path)
                if method == self.command and match:
                    return action(self, *map(int, match.groups()))
            raise HttpError(404, "Not found.")
        except HttpError as error:
            self.close_connection = True  # the request body may be unread
            self.reply(error.status, {"error": str(error)})
        except (ConnectionError, TimeoutError):
            self.close_connection = True

    do_GET = do_POST = do_PUT = do_DELETE = dispatch

    def login(self):
        password = self.read_json().get("password")
        if not isinstance(password, str) or len(password) > 1000:
            raise HttpError(400, "Enter your password.")
        forwarded = self.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
        address = self.headers.get("CF-Connecting-IP") or forwarded or self.client_address[0]
        attempt = limiter.claim(address)
        with db() as con:
            stored = get_setting(con, "password")
        if not check_password(password, stored):
            raise HttpError(401, "Wrong password.")
        limiter.release(attempt)
        token = secrets.token_urlsafe(32)
        with db() as con:
            con.execute("DELETE FROM sessions WHERE expires<?", (time.time(),))
            con.execute("INSERT INTO sessions VALUES (?,?)",
                        (token_hash(token), time.time() + SESSION_SECONDS))
        self.reply(200, {"ok": True}, headers=[self.session_cookie(token, SESSION_SECONDS)])

    def logout(self):
        with db() as con:
            con.execute("DELETE FROM sessions WHERE token_hash=?", (token_hash(self.cookie_token()),))
        self.close_connection = True
        self.reply(200, {"ok": True}, headers=[self.session_cookie("", 0)])

    def list_all(self):
        with db() as con:
            rows = con.execute("SELECT * FROM items WHERE deleted IS NULL ORDER BY id").fetchall()
            self.reply(200, {**{key: get_setting(con, key, default) for key, default in SETTINGS.items()},
                             "items": [public_item(con, r) for r in rows]})

    def save_settings(self):
        body = self.read_json()
        values = {key: body.get(key) for key in SETTINGS}
        if not all(isinstance(v, str) for v in values.values()) or not values["title"].strip():
            raise HttpError(400, "A page name is required.")
        with db() as con:
            for key, value in values.items():
                put_setting(con, key, value.strip())
        self.reply(200, {"ok": True})

    def create(self):
        body = self.read_json()
        if body.get("section") not in SECTIONS:
            raise HttpError(400, "Unknown section.")
        data, now = clean_fields(body.get("data")), time.time()
        with db() as con:
            item_id = con.execute("INSERT INTO items (section,data,created,updated) VALUES (?,?,?,?)",
                                  (body["section"], json.dumps(data), now, now)).lastrowid
            item = public_item(con, find_item(con, item_id))
        self.reply(201, item)

    def update(self, item_id):
        data = clean_fields(self.read_json().get("data"))
        with db() as con:
            find_item(con, item_id)
            con.execute("UPDATE items SET data=?, updated=? WHERE id=?",
                        (json.dumps(data), time.time(), item_id))
            item = public_item(con, find_item(con, item_id))
        self.reply(200, item)

    def set_deleted(self, item_id, when):
        with db() as con:
            find_item(con, item_id, include_deleted=True)
            con.execute("UPDATE items SET deleted=? WHERE id=?", (when, item_id))
        self.close_connection = True
        self.reply(200, {"ok": True})

    def delete(self, item_id):
        self.set_deleted(item_id, time.time())

    def restore(self, item_id):
        self.set_deleted(item_id, None)

    def receive_file(self, path, limit, valid, kind):
        """Save the request body to path, but only once it is complete and is the right kind of file."""
        remaining, first = self.body_length(limit), True
        temp = path.with_name(path.name + ".part")
        try:
            with temp.open("wb") as out:
                while remaining:
                    chunk = self.rfile.read(min(remaining, 1 << 20))
                    if not chunk:
                        raise HttpError(400, "The upload was interrupted.")
                    if first and not valid(chunk[:1024]):
                        raise HttpError(415, f"That file is not {kind}.")
                    first = False
                    out.write(chunk)
                    remaining -= len(chunk)
            if first:
                raise HttpError(415, "That file is empty.")
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)

    def upload_pdf(self, item_id):
        name = re.sub(r"[\x00-\x1f/\\]", "_", unquote(self.headers.get("X-Filename", "")))[-150:]
        with db() as con:
            old = find_item(con, item_id)["pdf_file"]
        stored = f"{item_id}-{secrets.token_hex(8)}.pdf"
        self.receive_file(PDFS / stored, MAX_PDF, lambda start: b"%PDF-" in start, "a PDF")
        with db() as con:
            con.execute("UPDATE items SET pdf_file=?, pdf_name=?, updated=? WHERE id=?",
                        (stored, name or "paper.pdf", time.time(), item_id))
        if old:
            (PDFS / old).unlink(missing_ok=True)
        self.reply(200, {"ok": True})

    def upload_photo(self, item_id):
        with db() as con:
            find_item(con, item_id)
        stored = f"{item_id}-{secrets.token_hex(8)}.jpg"
        # The page converts every photo to JPEG before sending it.
        self.receive_file(PHOTOS / stored, MAX_PHOTO, lambda start: start.startswith(b"\xff\xd8\xff"), "a JPEG photo")
        with db() as con:
            photo_id = con.execute("INSERT INTO photos (item_id,file,created) VALUES (?,?,?)",
                                   (item_id, stored, time.time())).lastrowid
        self.reply(201, {"id": photo_id})

    def find_photo(self, con, photo_id):
        row = con.execute("SELECT * FROM photos WHERE id=?", (photo_id,)).fetchone()
        if not row:
            raise HttpError(404, "That photo no longer exists.")
        find_item(con, row["item_id"])
        return row

    def delete_photo(self, photo_id):
        with db() as con:
            row = self.find_photo(con, photo_id)
            con.execute("DELETE FROM photos WHERE id=?", (photo_id,))
        (PHOTOS / row["file"]).unlink(missing_ok=True)
        self.close_connection = True
        self.reply(200, {"ok": True})

    def read_photo(self, photo_id):
        with db() as con:
            path = PHOTOS / self.find_photo(con, photo_id)["file"]
        if not path.is_file():
            raise HttpError(404, "That photo is missing from the photos folder.")
        self.reply(200, path.read_bytes(), "image/jpeg", cache="private, max-age=3600")

    def read_pdf(self, item_id):
        with db() as con:
            row = find_item(con, item_id)
        path = PDFS / (row["pdf_file"] or "missing")
        if not row["pdf_file"] or not path.is_file():
            raise HttpError(404, "No PDF is stored for this entry.")
        self.reply(200, path.read_bytes(), "application/pdf",
                   [("Content-Disposition", f"inline; filename*=UTF-8''{quote(row['pdf_name'])}")])


ROUTES = [
    ("GET", r"/api/items", Handler.list_all),
    ("POST", r"/api/items", Handler.create),
    ("PUT", r"/api/items/(\d{1,15})", Handler.update),
    ("DELETE", r"/api/items/(\d{1,15})", Handler.delete),
    ("POST", r"/api/items/(\d{1,15})/restore", Handler.restore),
    ("PUT", r"/api/items/(\d{1,15})/pdf", Handler.upload_pdf),
    ("POST", r"/api/items/(\d{1,15})/photos", Handler.upload_photo),
    ("DELETE", r"/api/photos/(\d{1,15})", Handler.delete_photo),
    ("GET", r"/photo/(\d{1,15})", Handler.read_photo),
    ("GET", r"/pdf/(\d{1,15})", Handler.read_pdf),
    ("PUT", r"/api/settings", Handler.save_settings),
    ("POST", r"/api/logout", Handler.logout),
]


def main():
    init_db()
    if sys.argv[1:] == ["set-password"]:
        return set_password()
    if sys.argv[1:]:
        sys.exit(__doc__)
    with db() as con:
        has_password = bool(get_setting(con, "password"))
    if not has_password:
        if not sys.stdin.isatty():
            sys.exit("No password yet. Run: python3 hub.py set-password")
        set_password()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Research Hub is running at http://127.0.0.1:{PORT}  (Ctrl+C stops it)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
