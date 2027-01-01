"""Keeps this hub and a private GitHub repository the same. The phone website uses that repository.

It holds hub.json with the text, where the newest change of an entry wins, and files/ with the photos and PDFs.
Sign-ins, emails and backups are never read here.
"""
import base64
import json
import os
import re
import urllib.error
import urllib.request

API = os.environ.get("HUB_GITHUB_API", "https://api.github.com")
MAX_FILE = 40 * 1024 * 1024  # larger ones stay on this computer
FILE_NAME = {"pdfs": re.compile(r"[\w-]{1,120}\.pdf", re.A), "photos": re.compile(r"[\w-]{1,120}\.jpg", re.A)}
STARTS = {"pdfs": b"%PDF-", "photos": b"\xff\xd8\xff", "previews": b"\xff\xd8\xff"}


class SyncError(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None  # the key must not travel to another address


def call(repo, key, path="", body=None, accept="application/vnd.github+json", timeout=40):
    """Returns (status, content). Only the answers that the caller handles come back; the rest raise SyncError."""
    request = urllib.request.Request(f"{API}/repos/{repo}{path}", json.dumps(body).encode() if body else None, method="PUT" if body else "GET",
                                     headers={"Accept": accept, "Authorization": "Bearer " + key, "User-Agent": "hub"})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=timeout) as reply:
            return reply.status, reply.read()
    except urllib.error.HTTPError as error:
        if error.code == 401:
            raise SyncError("GitHub did not accept the access key. It may have expired. Make a new one and paste it here.") from error
        if error.code in (403, 429):
            raise SyncError("GitHub refused. The access key needs the permission Contents: Read and write.") from error
        if error.code in (404, 409, 413, 422):
            return error.code, b""
        raise SyncError(f"GitHub answered with error {error.code}. It will try again.") from error
    except OSError as error:
        raise SyncError("Could not reach GitHub. It will try again.") from error


def read_file(repo, key):
    status, about = call(repo, key)
    if status != 200:
        raise SyncError("This access key can't open that repository. Check the name, and which repository the key was made for.")
    if json.loads(about).get("private") is not True:
        raise SyncError("That repository is public, so nothing is sent. Make it private on GitHub first.")
    status, content = call(repo, key, "/contents/hub.json")
    if status != 200:
        return None, None
    found = json.loads(content)
    if found.get("encoding") == "base64":
        raw = base64.b64decode(found["content"])
    else:  # over 1 MB
        raw = call(repo, key, f"/git/blobs/{found['sha']}", accept="application/vnd.github.raw+json")[1]
    return json.loads(raw), found["sha"]


def pack(con):
    return [{"id": r["id"], "section": r["section"], "data": json.loads(r["data"]), "created": r["created"], "updated": r["updated"], "deleted": r["deleted"],
             "pdf": {"file": r["pdf_file"], "name": r["pdf_name"], "at": r["pdf_at"]}}
            for r in con.execute("SELECT * FROM items ORDER BY id")]


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def pack_photos(con):
    return [{"id": r["id"], "item": r["item_id"], "file": r["file"], "created": r["created"]} for r in con.execute("SELECT * FROM photos ORDER BY id")]


def merge_photos(con, photos, gone, remove):
    """Photos from both sides are kept, except those that one side removed."""
    for name in gone:
        if not FILE_NAME["photos"].fullmatch(name):
            raise SyncError("A photo on GitHub can't be read.")
        con.execute("INSERT OR IGNORE INTO gone VALUES (?)", (name,))
        if con.execute("DELETE FROM photos WHERE file=?", (name,)).rowcount:
            remove("photos", name)
            remove("previews", name)
    for photo in photos:
        if not (isinstance(photo["id"], int) and isinstance(photo["item"], int) and FILE_NAME["photos"].fullmatch(photo["file"]) and number(photo["created"])):
            raise SyncError("A photo on GitHub can't be read.")
        if not con.execute("SELECT 1 FROM photos WHERE file=? UNION SELECT 1 FROM gone WHERE file=?", (photo["file"], photo["file"])).fetchone():
            con.execute("INSERT INTO photos (id,item_id,file,created) VALUES (?,?,?,?)", (photo["id"], photo["item"], photo["file"], photo["created"]))


def merge_pdf(con, item_id, pdf, remove):
    if not pdf or not number(pdf["at"]):
        return
    old = con.execute("SELECT pdf_file,pdf_at FROM items WHERE id=?", (item_id,)).fetchone()
    if pdf["at"] <= old["pdf_at"]:
        return
    if pdf["file"] is not None and not (FILE_NAME["pdfs"].fullmatch(pdf["file"]) and isinstance(pdf["name"], str)):
        raise SyncError("A PDF on GitHub can't be read.")
    con.execute("UPDATE items SET pdf_file=?,pdf_name=?,pdf_at=? WHERE id=?", (pdf["file"], pdf["name"] and re.sub(r"[\x00-\x1f/\\]", "_", pdf["name"])[-150:], pdf["at"], item_id))
    if old["pdf_file"] and old["pdf_file"] != pdf["file"]:
        remove("pdfs", old["pdf_file"])


def merge(con, items, clean, remove):
    """Store every entry that is newer than the one here. clean checks the boxes, as when saving a form."""
    received = 0
    for item in items:
        if not (isinstance(item["id"], int) and 0 < item["id"] < 10**15 and re.fullmatch(r"[a-z][a-z0-9_]{0,40}", item["section"])
                and number(item["created"]) and number(item["updated"]) and (item["deleted"] is None or number(item["deleted"]))):
            raise SyncError("An entry on GitHub can't be read.")
        old = con.execute("SELECT section,updated FROM items WHERE id=?", (item["id"],)).fetchone()
        if old and item["updated"] <= old["updated"]:
            merge_pdf(con, item["id"], item.get("pdf"), remove)
            continue
        data = json.dumps(clean(item["data"], need_title=item["section"] != "gallery"))
        if old:
            con.execute("UPDATE items SET section=?,data=?,updated=?,deleted=? WHERE id=?", (item["section"], data, item["updated"], item["deleted"], item["id"]))
        else:
            con.execute("INSERT INTO items (id,section,data,created,updated,deleted) VALUES (?,?,?,?,?,?)",
                        (item["id"], item["section"], data, item["created"], item["updated"], item["deleted"]))
        merge_pdf(con, item["id"], item.get("pdf"), remove)
        received += 1
    return received


def in_order(doc):
    """The same entries in another order are not a change."""
    return [doc["site"], sorted(doc["items"], key=lambda i: i["id"]), sorted(doc.get("photos", []), key=lambda p: p["id"]), sorted(set(doc.get("gone", [])))]


def exchange(db, repo, key, clean, read_site, write_site, remove):
    """Returns how many entries were received and sent."""
    received = 0
    for _ in range(4):
        theirs, sha = read_file(repo, key)
        lost = []
        with db() as con:
            if theirs:
                received += merge(con, theirs["items"], clean, lambda *file: lost.append(file))
                merge_photos(con, theirs.get("photos", []), theirs.get("gone", []), lambda *file: lost.append(file))
                if theirs["site"]["updated"] > read_site(con)["updated"]:
                    write_site(con, theirs["site"])
            mine = {"site": read_site(con), "items": pack(con), "photos": pack_photos(con), "gone": [r["file"] for r in con.execute("SELECT file FROM gone ORDER BY file")]}
        for folder, name in lost:  # only after the database is saved
            remove(folder, name)
        known = {i["id"]: i["updated"] for i in theirs["items"]} if theirs else {}
        sent = sum(i["updated"] > known.get(i["id"], 0) for i in mine["items"])
        if theirs and in_order(mine) == in_order(theirs):
            return received, 0
        content = base64.b64encode(json.dumps(mine, ensure_ascii=False).encode()).decode()
        status, _reply = call(repo, key, "/contents/hub.json", {"message": "Update from computer", "content": content, **({"sha": sha} if sha else {})})
        if status in (200, 201):
            return received, sent
    raise SyncError("The phone was saving at the same time. It will try again.")


def exchange_files(repo, key, wanted, local):
    """Copies photos and PDFs that only one side has. wanted: (folder, name) pairs; local(folder, name) gives the path here.

    Returns the names that were too large to send.
    """
    status, content = call(repo, key, "/git/trees/HEAD?recursive=1")
    there = {t["path"] for t in json.loads(content)["tree"]} if status == 200 else set()
    large = []
    for folder, name in wanted:
        path, address = local(folder, name), f"files/{folder}/{name}"
        if path.is_file() and address not in there:
            if path.stat().st_size > MAX_FILE:
                large.append(name)
                continue
            body = {"message": "Add a file from computer", "content": base64.b64encode(path.read_bytes()).decode()}
            for _ in range(4):
                status, _reply = call(repo, key, f"/contents/{address}", body, timeout=600)
                if status != 409:  # 409: the phone saved something at the same moment
                    break
            if status == 413:
                large.append(name)
        elif not path.is_file() and address in there:
            status, raw = call(repo, key, f"/contents/{address}", accept="application/vnd.github.raw+json", timeout=600)
            if status == 200 and STARTS[folder] in raw[:1024]:
                temp = path.with_name(path.name + ".part")
                temp.write_bytes(raw)
                temp.replace(path)
    return large
