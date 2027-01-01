"""Sends basic information from the hub to GitHub: class progress in README.md, and lists of papers, labs and universities.

Only the boxes named in PUBLIC leave this computer. Photos, PDFs, notes, professors, opportunities, statuses of
applications, stars and priorities are never read here. An entry with the tag "private" is left out.
"""
import html
import os
import re
import subprocess
from urllib.parse import urlsplit

LIST = "My-Research-List.md"
MESSAGE = "Update class progress and research list"
# page: heading, boxes shown after the name
PUBLIC = {
    "papers": ("Papers", ["authors", "year", "venue"]),
    "labs": ("Tech giant labs", []),
    "groups": ("Research labs", ["host", "country"]),
    "universities": ("Universities", ["country"]),
}
# A link to a shared file works like a key, so these are never published.
FILE_SHARING = ("drive.google.com", "docs.google.com", "photos.google.com", "photos.app.goo.gl", "dropbox.com", "1drv.ms",
                "onedrive.live.com", "sharepoint.com", "icloud.com", "mega.nz", "wetransfer.com", "notion.so", "notion.site")


class PublishError(Exception):
    pass


def plain(text):
    """One line, with nothing that Markdown or HTML would act on."""
    return re.sub(r"([\\`*_\[\]|#])", r"\\\1", html.escape(" ".join(text.split()), quote=False))


def public_link(url):
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
    except ValueError:
        return ""
    if parts.scheme not in ("http", "https") or "@" in parts.netloc or re.search(r"[\s<>]", url):
        return ""
    if "." not in host or re.fullmatch(r"[\d.:a-f]*[\d:][\d.:]*", host) or host.endswith((".local", ".ts.net", ".trycloudflare.com")):
        return ""
    return "" if any(host == h or host.endswith("." + h) for h in FILE_SHARING) else url


def is_private(data):
    return "private" in [t.strip().lower() for t in data.get("tags", "").split(",")]


def research_list(items):
    """items: (section, data) pairs. Sorted by name, so the order does not show my priorities."""
    lines = ["# My Research List", "", "Papers, labs and universities I follow. My Research Hub updates this page by itself.", ""]
    for section, (heading, boxes) in PUBLIC.items():
        rows = sorted((d for s, d in items if s == section and d.get("title") and not is_private(d)), key=lambda d: d["title"].lower())
        if not rows:
            continue
        lines += [f"## {heading} ({len(rows)})", ""]
        for d in rows:
            link = public_link(d.get("url", ""))
            name = f"[{plain(d['title'])}](<{link}>)" if link else plain(d["title"])
            facts = ", ".join(plain(d[b]) for b in boxes if d.get(b))
            lines.append(f"- {name}" + (f" ({facts})" if facts else ""))
        lines.append("")
    return "\n".join(lines)


def update_progress(readme, items):
    """Change only the ticks and the count in the class table."""
    done = {}
    for section, d in items:
        if section == "workshop" and d.get("number", "").isdigit():
            done[int(d["number"])] = d.get("status") == "Completed"

    def row(match):
        numbers = [int(n) for n in re.findall(r"\d+", match[1])]
        wanted = range(numbers[0], numbers[-1] + 1)
        if not all(n in done for n in wanted):
            return match[0]
        return f"{match[1]}{'✅' if all(done[n] for n in wanted) else '⬜'}{match[3]}"

    readme = re.sub(r"(?m)^(\| *\d+(?:[–-]\d+)? *\|[^|\n]*\| *)(✅|⬜)( *\|)", row, readme)
    if done:
        readme = re.sub(r"(?m)^\*\*Completed: \d+ / \d+\*\*$", f"**Completed: {sum(done.values())} / {len(done)}**", readme)
    return readme


def git(repo, *args, ok=(0,), timeout=90):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_SSH_COMMAND": "ssh -oBatchMode=yes", "LC_ALL": "C"}
    try:
        run = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, timeout=timeout, env=env, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise PublishError("Git did not answer. It will try again.") from error
    if run.returncode not in ok:
        offline = "Could not resolve host" in run.stderr or "unable to access" in run.stderr
        raise PublishError("No connection to GitHub. It will try again." if offline else f"Git refused: {run.stderr.strip()[:200]}")
    return run


def publish(repo, items):
    """Commit the two files and push them. Returns True if something new went to GitHub."""
    branch = git(repo, "symbolic-ref", "--short", "-q", "HEAD", ok=(0, 1)).stdout.strip()
    if branch != "master":
        raise PublishError("The project is not on the branch master, so nothing was sent.")
    git(repo, "fetch", "-q", "origin", "refs/heads/master:refs/remotes/origin/master")
    behind = git(repo, "rev-list", "HEAD..refs/remotes/origin/master").stdout.split()
    # Only send commits made here. My own unpushed work is never published by this.
    for commit in git(repo, "rev-list", "refs/remotes/origin/master..HEAD").stdout.split():
        names = set(git(repo, "show", "--format=", "--name-only", commit).stdout.split("\n")) - {""}
        if git(repo, "log", "-1", "--format=%s", commit).stdout.strip() != MESSAGE or not names <= {LIST, "README.md"}:
            raise PublishError("You have commits that are not on GitHub yet. Run git push, and this continues by itself.")
    if behind:
        git(repo, "merge", "-q", "--ff-only", "refs/remotes/origin/master")

    changed = []
    texts = {LIST: research_list(items)}
    if not git(repo, "status", "--porcelain", "--", "README.md").stdout.strip():  # leave it alone while I am editing it
        texts["README.md"] = update_progress((repo / "README.md").read_text("utf-8"), items)
    for name, text in texts.items():
        path = repo / name
        if not path.exists() or path.read_text("utf-8") != text:
            path.write_text(text, "utf-8")
    for name in texts:
        if git(repo, "status", "--porcelain", "--", name).stdout.strip():
            changed.append(name)
    if changed:
        git(repo, "add", "--", *changed)
        git(repo, "commit", "-q", "-m", MESSAGE, "--only", "--", *changed)
    if not git(repo, "rev-list", "refs/remotes/origin/master..HEAD").stdout.strip():
        return False
    git(repo, "push", "-q", "origin", "HEAD:refs/heads/master")
    return True
