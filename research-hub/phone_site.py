"""Makes the phone website from static/. GitHub runs this (see .github/workflows/phone.yml).

  python3 phone_site.py FOLDER OWNER/PRIVATE-REPOSITORY

The website holds no entries. static/github.js reads them from the private repository after signing in.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def build(out, repo, api="https://api.github.com"):
    out = Path(out)
    shutil.copytree(ROOT / "static", out, dirs_exist_ok=True)
    page = (out / "index.html").read_text("utf-8")
    csp = (f"default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; connect-src {api}; img-src 'self' data: blob:; "
           "font-src 'self'; form-action 'none'; base-uri 'none'")
    head = (f'<meta http-equiv="Content-Security-Policy" content="{csp}">\n<meta name="robots" content="noindex">\n'
            f'<meta name="referrer" content="no-referrer">\n<meta name="hub-repo" content="{repo}" data-api="{api}">\n')
    # The website lives in a folder of github.io, so addresses must not start from the top.
    page = page.replace('href="/', 'href="').replace('src="/', 'src="')
    for old, new in (('<meta name="viewport"', head + '<meta name="viewport"'), ('<script src="app.js">', '<script src="github.js"></script>\n<script src="app.js">')):
        if page.count(old) != 1:
            sys.exit(f"index.html changed: {old} not found once")
        page = page.replace(old, new)
    (out / "index.html").write_text(page, "utf-8")
    style = (out / "style.css").read_text("utf-8")
    (out / "style.css").write_text(style.replace('url("/', 'url("').replace("url(/", "url("), "utf-8")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    build(*sys.argv[1:4])
