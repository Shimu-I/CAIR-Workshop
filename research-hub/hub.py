#!/usr/bin/env python3
"""Research Hub: a one-page, self-hosted research CMS. Python standard library only.

  python3 hub.py install     set the sign-in and keep the hub running in the background from now on (Linux)
  python3 hub.py             run it in this window instead, on http://127.0.0.1:8700
  python3 hub.py set-login   change the email or password and sign out every device
  python3 hub.py emails a@x.com b@y.com   choose which emails can sign in
  python3 hub.py backup      make today's backup now (the running hub does this every week by itself)
  python3 hub.py uninstall   stop running in the background (your data stays)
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
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

from publish import PUBLIC, PublishError, publish
from sheets import SheetError, read_table
from sync import SyncError, exchange, exchange_files

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("HUB_DATA", ROOT / "data"))
PORT = int(os.environ.get("HUB_PORT", "8700"))
# Ignored by Git, like data/. A test copy of the hub keeps its own.
BACKUPS = Path(os.environ.get("HUB_BACKUPS") or (DATA if "HUB_DATA" in os.environ else ROOT) / "backups")
BACKUP_EVERY = 7  # days
KEEP_BACKUPS = 8
# The Git project that basic information is sent to. A test copy of the hub has none unless HUB_REPO names one.
REPO = Path(os.environ["HUB_REPO"]) if "HUB_REPO" in os.environ else None if "HUB_DATA" in os.environ else ROOT.parent
PUBLISH_CHECK = int(os.environ.get("HUB_PUBLISH_CHECK", "300"))  # seconds
PDFS = DATA / "pdfs"
PHOTOS = DATA / "photos"
BACKGROUND = DATA / "background.jpg"  # replaces static/hero.webp when present
BUILT_IN = {"workshop", "labs", "groups", "universities", "opportunities", "professors", "papers", "notes", "thoughts", "gallery"}
SESSION_SECONDS = 90 * 86400
MAX_JSON = 2 * 1024 * 1024
MAX_SHEET = 10 * 1024 * 1024
MAX_PHOTO = 15 * 1024 * 1024
MAX_PDF = 95 * 1024 * 1024  # Cloudflare's free tunnel rejects bodies over 100 MB
STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/papers.js": ("papers.js", "text/javascript; charset=utf-8"),
    "/gallery.js": ("gallery.js", "text/javascript; charset=utf-8"),
    "/customize.js": ("customize.js", "text/javascript; charset=utf-8"),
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
    "button1_label": "Open literature review →", "button1_page": "papers",
    "button2_label": "Write a thought", "button2_page": "thoughts",
    "menu_page": "papers",
    # One category per line, then words to look for in a paper's title. On a tie, the higher line wins.
    "topics": "\n".join([
        "Agent safety: prompt injection, jailbreak, harmful, misuse, red team, ai safety, safety, security, attack, defense, "
        "adversarial, guardrail, backdoor, poisoning, alignment, trustworthy, privacy, risk, threat, vulnerabilit",
        "LLM agents: agent, agentic, multi-agent, llm agent, use tools, tool use, tool learning, tool calling, "
        "reasoning and acting, autonomous, web navigation, self-reflection",
        "RAG and retrieval: retrieval, retrieval-augmented, rag, dense passage, knowledge base, vector search, embedding search",
        "Computer vision: image, image recognition, vision, visual, object detection, segmentation, convolution, video, diffusion, "
        "residual learning, face, pose estimation, text-to-image, 3d",
        "Reinforcement learning: reinforcement learning, policy gradient, policy optimization, q-learning, atari, reward, game of go",
        "Speech and audio: speech, audio, music, voice, speaker",
        "Medical AI: medical, clinical, cancer, disease, patient, health, mri, x-ray, diagnosis",
        "Graph learning: graph neural, graph convolution, graph attention, knowledge graph, node embedding, link prediction",
        "LLM: attention is all you need, language model, llm, transformer, gpt, bert, llama, pre-train, pretrain, few-shot learner, "
        "in-context, chain-of-thought, prompting, prompt, instruction, human feedback, rlhf, scaling law, fine-tuning, "
        "mixture-of-experts, tokeniz, hallucination, language understanding",
        "NLP: translation, sentiment, named entity, question answering, summarization, word representation, word embedding, "
        "text classification, sequence to sequence, dialogue, natural language",
        "Deep learning basics: batch normalization, dropout, stochastic optimization, gradient descent, backpropagation, "
        "deep learning, neural network, autoencoder, generative adversarial",
    ]),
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
  created REAL NOT NULL, updated REAL NOT NULL, deleted REAL, pdf_at REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS gone (file TEXT PRIMARY KEY);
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


PHONE_IDS = 1_000_000


def add_item(con, section, data, now):
    """Entries made on the phone are numbered from a million, so both never give out the same number."""
    last = con.execute("SELECT max(id) FROM items WHERE id<?", (PHONE_IDS,)).fetchone()[0] or 0
    return con.execute("INSERT INTO items (id,section,data,created,updated) VALUES (?,?,?,?,?)",
                       (last + 1, section, json.dumps(data), now, now)).lastrowid


def add_photo(con, item_id, file, now):
    last = con.execute("SELECT max(id) FROM photos WHERE id<?", (PHONE_IDS,)).fetchone()[0] or 0
    return con.execute("INSERT INTO photos (id,item_id,file,created) VALUES (?,?,?,?)", (last + 1, item_id, file, now)).lastrowid


def init_db():
    PDFS.mkdir(parents=True, exist_ok=True)
    PHOTOS.mkdir(exist_ok=True)
    (PHOTOS / "previews").mkdir(exist_ok=True)
    with db() as con:
        con.executescript(SCHEMA)
        if "pdf_at" not in [c["name"] for c in con.execute("PRAGMA table_info(items)")]:  # a database from before the phone website
            con.execute("ALTER TABLE items ADD COLUMN pdf_at REAL NOT NULL DEFAULT 0")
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
                item_id = add_item(con, section, item, now)
                con.execute("UPDATE items SET pdf_file=?, pdf_name=? WHERE id=?", (stored, pdf.name if stored else None, item_id))


# ---------- backup ----------

def backup_days():
    return sorted(p for p in BACKUPS.glob("hub-????-??-??.db"))


def only_me(path, mode):
    try:
        path.chmod(mode)
    except OSError:
        pass  # Windows drives mounted on Linux have no such permissions


def backup():
    """Copy the database to hub-<today>.db, and every PDF and photo that is not in the backup yet."""
    files = BACKUPS / "files"
    BACKUPS.mkdir(parents=True, exist_ok=True)
    only_me(BACKUPS, 0o700)
    for folder in (PDFS, PHOTOS, PHOTOS / "previews"):
        target = files / folder.relative_to(DATA)
        target.mkdir(parents=True, exist_ok=True)
        for path in folder.iterdir():
            copy = target / path.name
            if path.is_file() and path.suffix != ".part" and not (copy.exists() and copy.stat().st_size == path.stat().st_size):
                shutil.copyfile(path, copy)
    if BACKGROUND.is_file():
        shutil.copyfile(BACKGROUND, files / BACKGROUND.name)
    # The database comes last and appears only when complete, so a dated file always means a finished backup.
    final = BACKUPS / f"hub-{datetime.now():%Y-%m-%d}.db"
    temp = final.with_suffix(".part")
    temp.unlink(missing_ok=True)
    source, copy = sqlite3.connect(DATA / "hub.db", timeout=15), sqlite3.connect(temp)
    try:
        source.backup(copy)
        with copy:
            copy.execute("DELETE FROM sessions")  # devices sign in again after a restore
            copy.execute("DELETE FROM settings WHERE key='phone_key'")
    finally:
        source.close()
        copy.close()
    only_me(temp, 0o600)
    temp.replace(final)
    for old in backup_days()[:-KEEP_BACKUPS]:
        old.unlink()
    return final


def backup_due():
    days = backup_days()
    return not days or (datetime.now() - datetime.strptime(days[-1].stem, "hub-%Y-%m-%d")).days >= BACKUP_EVERY


def backup_weekly():
    """Runs beside the server. Checks every hour, so a computer that was off catches up."""
    while True:
        try:
            if backup_due():
                backup()
        except (OSError, sqlite3.Error) as error:
            print(f"Backup failed: {error}", file=sys.stderr, flush=True)
        time.sleep(3600)


def backup_status():
    try:
        days = backup_days()
    except OSError:
        days = []
    return {"last": days[-1].stem[4:] if days else "", "folder": str(BACKUPS)}


# ---------- automatic GitHub update ----------

publish_now = threading.Event()


def can_publish():
    return bool(REPO and (REPO / ".git").exists())


def publish_status(con):
    return {"possible": can_publish(), "on": get_setting(con, "publish") == "on",
            "last": float(get_setting(con, "publish_last", "0")), "problem": get_setting(con, "publish_problem")}


def publish_if_changed(seen):
    """Send the basic information when it changed and editing has paused. Returns what was sent last."""
    with db() as con:
        if get_setting(con, "publish") != "on":
            return None
        rows = con.execute("SELECT section,data,updated,deleted FROM items").fetchall()
    latest = max((max(r["updated"], r["deleted"] or 0) for r in rows), default=0)
    if time.time() - latest < min(120, PUBLISH_CHECK):
        return seen
    items = [(r["section"], json.loads(r["data"])) for r in rows if not r["deleted"] and r["section"] in {*PUBLIC, "workshop"}]
    now = json.dumps(items, sort_keys=True)
    if now == seen:
        return seen
    problem, sent = "", False
    try:
        sent = publish(REPO, items)
    except (PublishError, OSError) as error:
        problem, now = str(error), None  # try again at the next check
    with db() as con:
        put_setting(con, "publish_problem", problem)
        if sent:
            put_setting(con, "publish_last", str(time.time()))
    return now


def publish_loop():
    seen = None
    while True:
        try:
            seen = publish_if_changed(seen)
        except Exception as error:  # never stop the loop, and never stop the hub
            print(f"GitHub update failed: {error}", file=sys.stderr, flush=True)
        publish_now.wait(PUBLISH_CHECK)
        publish_now.clear()


# ---------- phone website ----------

sync_now = threading.Event()
sync_lock = threading.Lock()
SYNC_CHECK = int(os.environ.get("HUB_SYNC_CHECK", "60"))  # seconds between looks for changes made on the phone


def read_site(con):
    """The texts and pages from Customize, which are shared as one piece."""
    return {"updated": float(get_setting(con, "site_updated", "0")), "pages": json.loads(get_setting(con, "pages", "null")),
            "settings": {key: get_setting(con, key, default) for key, default in SETTINGS.items()}}


def write_site(con, site):
    values = site["settings"]
    if not all(isinstance(values[key], str) for key in SETTINGS):
        raise SyncError("The settings on GitHub can't be read.")
    for key in SETTINGS:
        put_setting(con, key, values[key])
    if site["pages"] is not None:
        put_setting(con, "pages", json.dumps(clean_pages(site["pages"])))
    put_setting(con, "site_updated", str(float(site["updated"])))


def site_changed(con):
    put_setting(con, "site_updated", str(time.time()))


def sync_once():
    """Returns (received, sent), or None when no phone website is connected."""
    with sync_lock:
        with db() as con:
            repo, key = get_setting(con, "phone_repo"), get_setting(con, "phone_key")
        if not key:
            return None
        try:
            result, problem = exchange(db, repo, key, clean_fields, read_site, write_site, lambda *file: stored_file(*file).unlink(missing_ok=True)), ""
        except (SyncError, HttpError) as error:
            result, problem = None, str(error)
        except (KeyError, TypeError, ValueError, AttributeError):
            result, problem = None, "The file hub.json on GitHub can't be read."
        with db() as con:
            put_setting(con, "phone_problem", problem)
            if result is not None:
                put_setting(con, "phone_last", str(time.time()))
        if problem:
            raise SyncError(problem)
        return result


def stored_file(folder, name):
    return {"pdfs": PDFS, "photos": PHOTOS, "previews": PHOTOS / "previews"}[folder] / name


def sync_files():
    with db() as con:
        repo, key = get_setting(con, "phone_repo"), get_setting(con, "phone_key")
        photos = [r["file"] for r in con.execute("SELECT file FROM photos ORDER BY id DESC")]
        wanted = [("previews", f) for f in photos] + [("photos", f) for f in photos]
        wanted += [("pdfs", r["pdf_file"]) for r in con.execute("SELECT pdf_file FROM items WHERE pdf_file IS NOT NULL")]
    if not key or not wanted:
        return
    try:
        large = exchange_files(repo, key, wanted, stored_file)
        problem = f"Too large for the phone website, so only on this computer: {len(large)} file(s) over 40 MB." if large else ""
    except SyncError as error:
        problem = str(error)
    if problem:
        with db() as con:
            put_setting(con, "phone_problem", problem)


def sync_loop():
    while True:
        try:
            if sync_once() is not None:
                sync_files()
        except SyncError:
            pass  # shown on the Customize page
        except Exception as error:  # never stop the loop
            print(f"Phone website: {error}", file=sys.stderr, flush=True)
        if sync_now.wait(SYNC_CHECK):
            time.sleep(min(3, SYNC_CHECK))  # several quick changes go together
        sync_now.clear()


def suggested_repo():
    """research-hub-data under the same GitHub name as this project."""
    try:
        owner = re.search(r"github\.com[:/]([\w-]+)/", (REPO / ".git/config").read_text("utf-8")) if REPO else None
    except OSError:
        owner = None
    return f"{owner[1]}/research-hub-data" if owner else ""


def phone_status(con):
    return {"repo": get_setting(con, "phone_repo") or suggested_repo(), "on": bool(get_setting(con, "phone_key")),
            "last": float(get_setting(con, "phone_last", "0")), "problem": get_setting(con, "phone_problem")}


def public_item(con, row):
    photos = con.execute("SELECT id FROM photos WHERE item_id=? ORDER BY id", (row["id"],)).fetchall()
    return {"id": row["id"], "section": row["section"], "data": json.loads(row["data"]),
            "pdf": row["pdf_name"], "photos": [p["id"] for p in photos], "created": row["created"], "updated": row["updated"]}


def find_item(con, item_id, include_deleted=False):
    row = con.execute("SELECT * FROM items WHERE id=?", (item_id,)).fetchone()
    if not row or (row["deleted"] and not include_deleted):
        raise HttpError(404, "That entry no longer exists.")
    return row


def clean_fields(raw, need_title=True):
    if not isinstance(raw, dict) or len(raw) > 30:
        raise HttpError(400, "Invalid entry.")
    data = {}
    for key, value in raw.items():
        if not re.fullmatch(r"[a-z][a-z0-9_]{0,40}", key) or not isinstance(value, str):
            raise HttpError(400, "Invalid field.")
        if value.strip():
            data[key] = value.strip()
    if need_title and not data.get("title"):
        raise HttpError(400, "A name or title is required.")
    if "url" in data and not re.match(r"https?://[^\s]+$", data["url"], re.I):
        raise HttpError(400, "Links must start with http:// or https://")
    return data


def preview_path(path):
    return path.parent / "previews" / path.name


def clean_pages(raw):
    """Check the page list from the Customize page and keep only the parts we know."""
    def text(value, limit=300):
        if not isinstance(value, str) or len(value) > limit:
            raise HttpError(400, "Some text is missing or too long.")
        return value.strip()

    def key(value):
        if not isinstance(value, str) or not re.fullmatch(r"[a-z][a-z0-9_]{0,40}", value):
            raise HttpError(400, "Invalid page.")
        return value

    if not isinstance(raw, list) or len(raw) > 100:
        raise HttpError(400, "Invalid page list.")
    pages = []
    for page in raw:
        if not isinstance(page, dict) or not isinstance(page.get("fields"), list) or len(page["fields"]) > 60:
            raise HttpError(400, "Invalid page.")
        fields = []
        for field in page["fields"]:
            if not isinstance(field, dict):
                raise HttpError(400, "Invalid box.")
            clean = {"key": key(field.get("key")), "label": text(field.get("label"))}
            if not clean["label"]:
                raise HttpError(400, "Every box needs a name.")
            for name in ("type", "hint"):
                if field.get(name):
                    clean[name] = text(field[name])
            for name in ("half", "big", "required", "hidden"):
                if field.get(name):
                    clean[name] = True
            if isinstance(field.get("options"), list):
                clean["options"] = [text(o) for o in field["options"][:100] if text(o)]
            fields.append(clean)
        keys = [f["key"] for f in fields]
        if "title" not in keys or len(set(keys)) != len(keys):
            raise HttpError(400, "Every page needs one title box, and no box twice.")
        name = text(page.get("name"))
        if not name:
            raise HttpError(400, "The page needs a name.")
        pages.append({"id": key(page.get("id")), "name": name, "one": text(page.get("one", "")) or "entry",
                      "about": text(page.get("about", "")), "layout": text(page.get("layout", "")),
                      "pdf": bool(page.get("pdf")), "photos": bool(page.get("photos")),
                      "deleted": bool(page.get("deleted")), "fields": fields})
    ids = [p["id"] for p in pages]
    if len(set(ids)) != len(ids) or set(ids) & {"home", "customize", "search"}:
        raise HttpError(400, "Two pages have the same address.")
    return pages


# ---------- password, sessions, rate limit ----------

def hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}${digest.hex()}"


def check_password(password, stored):
    salt = bytes.fromhex(stored.split("$")[0])
    return hmac.compare_digest(hash_password(password, salt), stored)


def parse_emails(text):
    """Split on spaces or commas. All of them share the one password."""
    emails = list(dict.fromkeys(re.split(r"[\s,;]+", text.strip().lower())))
    if not 1 <= len(emails) <= 20 or not all(e.isprintable() and re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", e) for e in emails):
        raise ValueError("Enter at least one full email address, with a space between each.")
    return emails


def set_emails(*emails):
    try:
        found = parse_emails(" ".join(emails))
    except ValueError as error:
        sys.exit(str(error))
    with db() as con:
        put_setting(con, "email", " ".join(found))
        con.execute("DELETE FROM sessions")
    print(f"Saved. {len(found)} email address(es) can sign in.")


def ask_hidden(prompt):
    """Like getpass, but shows a * for each character so it is clear that typing works."""
    try:
        import termios
        import tty
        fd = sys.stdin.fileno()
        before = termios.tcgetattr(fd)
    except Exception:  # Windows, or not a real terminal
        return getpass.getpass(prompt)
    print(prompt, end="", flush=True)
    typed = ""
    try:
        tty.setcbreak(fd)  # Ctrl+C still works
        while (char := sys.stdin.read(1)) not in ("\n", "\r", "\x04", ""):
            if char in ("\x7f", "\b"):
                if typed:
                    typed = typed[:-1]
                    print("\b \b", end="", flush=True)
            elif char.isprintable():
                typed += char
                print("*", end="", flush=True)
    finally:
        termios.tcsetattr(fd, termios.TCSADRAIN, before)
        print()
    return typed


def set_login(ask_emails=True):
    with db() as con:
        saved = get_setting(con, "email")
    if saved:
        print(f"Sign-in emails: {saved}")
        emails = saved.split()
    while ask_emails or not saved:
        typed = input("Email addresses, separated by spaces" + (" (press Enter to keep these): " if saved else ": "))
        try:
            emails = parse_emails(typed or saved)
            break
        except ValueError as error:
            print(error)
    while True:
        first = ask_hidden("Choose a password (5 digits or more): ")
        if len(first) < 5:
            print("Too short. Use at least 5 digits.")
        elif len(set(first)) == 1 or first in "01234567890" or first in "09876543210":
            print("That is one of the first numbers anyone would try. Choose a less obvious one.")
        elif first != ask_hidden("Type it again: "):
            print("Those did not match.")
        else:
            break
    with db() as con:
        put_setting(con, "email", " ".join(emails))
        put_setting(con, "password", hash_password(first))
        con.execute("DELETE FROM sessions")
    print("Saved. Only these emails, with this password, can sign in. Every device has been signed out.")


def has_login():
    with db() as con:
        return bool(get_setting(con, "email") and get_setting(con, "password"))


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
DAILY_TRIES = 10
daily_lock = threading.Lock()


def claim_daily_try():
    """A short number is only safe if guesses are scarce: 10 wrong tries a day from the internet, for everyone together.

    Counted before the check and kept in the database, so neither parallel guesses nor a restart give extra tries.
    """
    with daily_lock, db() as con:
        now = time.time()
        tries = [t for t in json.loads(get_setting(con, "wrong_tries", "[]")) if t > now - 86400]
        if len(tries) >= DAILY_TRIES:
            raise HttpError(429, "Too many wrong tries today. Try again tomorrow, or sign in on the computer that runs the hub.")
        put_setting(con, "wrong_tries", json.dumps(tries + [now]))
        return now


def release_daily_try(claimed):
    with daily_lock, db() as con:
        tries = json.loads(get_setting(con, "wrong_tries", "[]"))
        if claimed in tries:
            tries.remove(claimed)
        put_setting(con, "wrong_tries", json.dumps(tries))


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
                if name == "hero.webp" and BACKGROUND.is_file():
                    return self.reply(200, BACKGROUND.read_bytes(), "image/jpeg")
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
                    action(self, *map(int, match.groups()))
                    if method != "GET":
                        sync_now.set()
                    return None
            raise HttpError(404, "Not found.")
        except HttpError as error:
            self.close_connection = True  # the request body may be unread
            self.reply(error.status, {"error": str(error)})
        except (ConnectionError, TimeoutError):
            self.close_connection = True

    do_GET = do_POST = do_PUT = do_DELETE = dispatch

    def login(self):
        body = self.read_json()
        email, password = body.get("email"), body.get("password")
        if not isinstance(email, str) or not isinstance(password, str) or len(email) + len(password) > 1000:
            raise HttpError(400, "Enter your email and password.")
        forwarded = self.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
        address = self.headers.get("CF-Connecting-IP") or forwarded or self.client_address[0]
        attempt = limiter.claim(address)
        host = self.headers.get("Host", "").rsplit(":", 1)[0]
        on_this_computer = host in ("127.0.0.1", "localhost") and not any(
            self.headers.get(h) for h in ("CF-Connecting-IP", "X-Forwarded-For", "X-Forwarded-Proto", "X-Forwarded-Host"))
        daily = None if on_this_computer else claim_daily_try()
        with db() as con:
            stored, owner = get_setting(con, "password"), get_setting(con, "email")
        password_ok = check_password(password, stored)  # always runs, so timing does not reveal the email
        typed = email.strip().lower().encode()
        email_ok = any([hmac.compare_digest(typed, known.encode()) for known in owner.split()])
        if daily and (password_ok or not email_ok):
            release_daily_try(daily)  # only wrong passwords for a real email count, so strangers can't use up the tries
        if not (password_ok and email_ok):
            raise HttpError(401, "Wrong email or password.")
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
                             "pages": json.loads(get_setting(con, "pages", "null")),
                             "own_background": BACKGROUND.is_file(), "backup": backup_status(), "publish": publish_status(con), "phone": phone_status(con),
                             "emails": get_setting(con, "email").split(),
                             "items": [public_item(con, r) for r in rows]})

    def save_settings(self):
        body = self.read_json()
        values = {key: body.get(key) for key in SETTINGS}
        if not all(isinstance(v, str) for v in values.values()) or not values["title"].strip():
            raise HttpError(400, "A page name is required.")
        with db() as con:
            for key, value in values.items():
                put_setting(con, key, value.strip())
            site_changed(con)
        self.reply(200, {"ok": True})

    def save_publish(self):
        on = self.read_json().get("on")
        if not isinstance(on, bool) or (on and not can_publish()):
            raise HttpError(400, "This copy of the hub is not inside a Git project.")
        with db() as con:
            put_setting(con, "publish", "on" if on else "")
            put_setting(con, "publish_problem", "")
        publish_now.set()
        self.reply(200, {"ok": True})

    def save_phone(self):
        """Connects the private repository. The first exchange runs now, so a wrong name or key shows at once."""
        body = self.read_json()
        repo, key = str(body.get("repo", "")).strip(), str(body.get("key", "")).strip()
        repo = re.sub(r"^https://github\.com/|(\.git)?/*$", "", repo)
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", repo) or not re.fullmatch(r"[\w-]{10,300}", key):
            raise HttpError(400, "Enter the repository as name/repository, and paste the whole access key.")
        with sync_lock, db() as con:
            before = {k: get_setting(con, k) for k in ("phone_repo", "phone_key", "phone_problem")}
            put_setting(con, "phone_repo", repo)
            put_setting(con, "phone_key", key)
            if not get_setting(con, "site_updated"):
                site_changed(con)  # the first time, this computer's pages are the ones to keep
        try:
            received, sent = sync_once()
        except SyncError as error:
            with db() as con:
                for k, value in before.items():
                    put_setting(con, k, value)
            raise HttpError(400, str(error))
        self.reply(200, {"received": received, "sent": sent})

    def forget_phone(self):
        with sync_lock, db() as con:
            put_setting(con, "phone_key", "")
            put_setting(con, "phone_problem", "")
        self.close_connection = True
        self.reply(200, {"ok": True})

    def save_emails(self):
        try:
            emails = parse_emails(str(self.read_json().get("emails", "")))
        except ValueError as error:
            raise HttpError(400, str(error))
        with db() as con:
            put_setting(con, "email", " ".join(emails))
            con.execute("DELETE FROM sessions WHERE token_hash<>?", (token_hash(self.cookie_token()),))
        self.reply(200, {"ok": True})

    def save_pages(self):
        pages = clean_pages(self.read_json().get("pages"))
        with db() as con:
            put_setting(con, "pages", json.dumps(pages))
            site_changed(con)
        self.reply(200, {"ok": True})

    def list_deleted(self):
        with db() as con:
            rows = con.execute("SELECT * FROM items WHERE deleted IS NOT NULL ORDER BY deleted DESC LIMIT 200").fetchall()
            self.reply(200, {"items": [public_item(con, r) for r in rows]})

    def save_background(self):
        self.receive_file(BACKGROUND, MAX_PHOTO, lambda start: start.startswith(b"\xff\xd8\xff"), "a JPEG picture")
        self.reply(200, {"ok": True})

    def reset_background(self):
        BACKGROUND.unlink(missing_ok=True)
        self.close_connection = True
        self.reply(200, {"ok": True})

    def create(self):
        body = self.read_json()
        data, now = clean_fields(body.get("data")), time.time()
        with db() as con:
            pages = json.loads(get_setting(con, "pages", "[]"))
            if body.get("section") not in BUILT_IN | {p["id"] for p in pages}:
                raise HttpError(400, "That page no longer exists.")
            item_id = add_item(con, body["section"], data, now)
            item = public_item(con, find_item(con, item_id))
        self.reply(201, item)

    def update(self, item_id):
        raw = self.read_json().get("data")
        with db() as con:
            # Gallery photos are uploaded without a title; it can be added later.
            data = clean_fields(raw, need_title=find_item(con, item_id)["section"] != "gallery")
            con.execute("UPDATE items SET data=?, updated=? WHERE id=?",
                        (json.dumps(data), time.time(), item_id))
            item = public_item(con, find_item(con, item_id))
        self.reply(200, item)

    def set_deleted(self, item_id, when):
        with db() as con:
            find_item(con, item_id, include_deleted=True)
            con.execute("UPDATE items SET deleted=?, updated=? WHERE id=?", (when, time.time(), item_id))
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
            con.execute("UPDATE items SET pdf_file=?, pdf_name=?, updated=?, pdf_at=? WHERE id=?",
                        (stored, name or "paper.pdf", time.time(), time.time(), item_id))
        if old:
            (PDFS / old).unlink(missing_ok=True)
        self.reply(200, {"ok": True})

    def remove_pdf(self, item_id):
        with db() as con:
            old = find_item(con, item_id)["pdf_file"]
            con.execute("UPDATE items SET pdf_file=NULL, pdf_name=NULL, updated=?, pdf_at=? WHERE id=?", (time.time(), time.time(), item_id))
        if old:
            (PDFS / old).unlink(missing_ok=True)
        self.close_connection = True
        self.reply(200, {"ok": True})

    def upload_photo(self, item_id):
        with db() as con:
            find_item(con, item_id)
        stored = f"{item_id}-{secrets.token_hex(8)}.jpg"
        # The page converts every photo to JPEG before sending it.
        self.receive_file(PHOTOS / stored, MAX_PHOTO, lambda start: start.startswith(b"\xff\xd8\xff"), "a JPEG photo")
        with db() as con:
            photo_id = add_photo(con, item_id, stored, time.time())
        self.reply(201, {"id": photo_id})

    def read_sheet(self):
        """Only reads the file. Nothing is saved until the list has been checked on the page."""
        raw = self.rfile.read(self.body_length(MAX_SHEET))
        try:
            self.reply(200, {"sheets": read_table(raw)})
        except SheetError as error:
            raise HttpError(400, str(error))

    def import_papers(self):
        items = self.read_json().get("items")
        if not isinstance(items, list) or not 1 <= len(items) <= 5000:
            raise HttpError(400, "Choose at least one paper.")
        entries, now = [clean_fields(item) for item in items], time.time()
        with db() as con:  # all of them or none
            ids = [add_item(con, "papers", data, now) for data in entries]
        self.reply(201, {"ids": ids})

    def add_to_gallery(self):
        """One photo becomes one gallery entry. The page reads when it was taken and sends that along."""
        try:
            taken = datetime.strptime(self.headers.get("X-Taken", ""), "%Y-%m-%dT%H:%M")
        except ValueError:
            taken = datetime.now()
        stored = f"{taken:%Y-%m-%d_%H-%M}_{secrets.token_hex(6)}.jpg"
        self.receive_file(PHOTOS / stored, MAX_PHOTO, lambda start: start.startswith(b"\xff\xd8\xff"), "a JPEG photo")
        now, data = time.time(), {"date": f"{taken:%Y-%m-%d}", "time": f"{taken:%H:%M}"}
        with db() as con:
            item_id = add_item(con, "gallery", data, now)
            photo_id = add_photo(con, item_id, stored, now)
        self.reply(201, {"id": item_id, "photo": photo_id})

    def save_preview(self, photo_id):
        with db() as con:
            path = PHOTOS / self.find_photo(con, photo_id)["file"]
        self.receive_file(preview_path(path), MAX_PHOTO, lambda start: start.startswith(b"\xff\xd8\xff"), "a JPEG photo")
        self.reply(200, {"ok": True})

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
            con.execute("INSERT OR IGNORE INTO gone VALUES (?)", (row["file"],))  # so the phone website drops it too
        (PHOTOS / row["file"]).unlink(missing_ok=True)
        preview_path(PHOTOS / row["file"]).unlink(missing_ok=True)
        self.close_connection = True
        self.reply(200, {"ok": True})

    def read_preview(self, photo_id):
        self.read_photo(photo_id, preview=True)

    def read_photo(self, photo_id, preview=False):
        with db() as con:
            path = PHOTOS / self.find_photo(con, photo_id)["file"]
        if preview and preview_path(path).is_file():
            path = preview_path(path)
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
    ("DELETE", r"/api/items/(\d{1,15})/pdf", Handler.remove_pdf),
    ("GET", r"/api/deleted", Handler.list_deleted),
    ("PUT", r"/api/emails", Handler.save_emails),
    ("PUT", r"/api/publish", Handler.save_publish),
    ("PUT", r"/api/phone", Handler.save_phone),
    ("DELETE", r"/api/phone", Handler.forget_phone),
    ("PUT", r"/api/pages", Handler.save_pages),
    ("PUT", r"/api/background", Handler.save_background),
    ("DELETE", r"/api/background", Handler.reset_background),
    ("POST", r"/api/items/(\d{1,15})/photos", Handler.upload_photo),
    ("DELETE", r"/api/photos/(\d{1,15})", Handler.delete_photo),
    ("POST", r"/api/papers/read", Handler.read_sheet),
    ("POST", r"/api/papers/import", Handler.import_papers),
    ("POST", r"/api/gallery", Handler.add_to_gallery),
    ("PUT", r"/api/photos/(\d{1,15})/preview", Handler.save_preview),
    ("GET", r"/photo/(\d{1,15})", Handler.read_photo),
    ("GET", r"/photo/(\d{1,15})/preview", Handler.read_preview),
    ("GET", r"/pdf/(\d{1,15})", Handler.read_pdf),
    ("PUT", r"/api/settings", Handler.save_settings),
    ("POST", r"/api/logout", Handler.logout),
]


SERVICE = Path.home() / ".config/systemd/user/research-hub.service"


def install():
    """Run in the background through systemd: starts with the computer and restarts if it stops."""
    if not has_login():
        set_login(ask_emails=False)  # only asks for emails when none are saved
    quoted = [str(p).replace("%", "%%") for p in (sys.executable, ROOT / "hub.py")]
    SERVICE.parent.mkdir(parents=True, exist_ok=True)
    SERVICE.write_text(f"""[Unit]
Description=Research Hub
StartLimitIntervalSec=0

[Service]
ExecStart="{quoted[0]}" "{quoted[1]}"
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
""")
    subprocess.run(["systemctl", "--user", "daemon-reload"], check=True)
    subprocess.run(["systemctl", "--user", "enable", "research-hub"], check=True)
    subprocess.run(["systemctl", "--user", "restart", "research-hub"], check=True)
    lingering = subprocess.run(["loginctl", "enable-linger"]).returncode == 0
    print(f"\nDone. The hub now runs in the background at http://127.0.0.1:{PORT}")
    print("It starts when the computer starts." if lingering else "It starts when you log in to the computer.")


def uninstall():
    subprocess.run(["systemctl", "--user", "disable", "--now", "research-hub"])
    SERVICE.unlink(missing_ok=True)
    print("The hub no longer runs in the background. Your data is untouched.")


def main():
    init_db()
    if sys.argv[1:2] == ["emails"]:
        return set_emails(*sys.argv[2:])
    if sys.argv[1:] == ["backup"]:
        return print(f"Saved {backup()}")
    commands = {"set-login": set_login, "install": install, "uninstall": uninstall}
    if len(sys.argv) == 2 and sys.argv[1] in commands:
        return commands[sys.argv[1]]()
    if sys.argv[1:]:
        sys.exit(__doc__)
    if not has_login():
        if not sys.stdin.isatty():
            sys.exit("No sign-in yet. Run: python3 hub.py set-login")
        set_login()
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        sys.exit(f"Port {PORT} is in use. The hub may already be running: http://127.0.0.1:{PORT}")
    print(f"Research Hub is running at http://127.0.0.1:{PORT}  (Ctrl+C stops it)", flush=True)
    threading.Thread(target=backup_weekly, daemon=True).start()
    threading.Thread(target=sync_loop, daemon=True).start()
    if can_publish():
        threading.Thread(target=publish_loop, daemon=True).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit("\nStopped. Nothing was saved.")
