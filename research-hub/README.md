# Research Hub

A private site with a page each for the CAIR workshop classes, labs, universities, papers (with PDFs), notes and posts. You edit everything through forms.
It needs Python 3 on Linux or macOS and nothing else.

## Start

```bash
python3 hub.py
```

The first start asks you to choose a password. Then open http://127.0.0.1:8700.

To change the password and sign out every device:

```bash
python3 hub.py set-password
```

## Open it from anywhere

Leave the hub running and, in a second terminal, run:

```bash
bash share.sh
```

It prints an `https://….trycloudflare.com` address. It uses `cloudflared` if installed, otherwise Docker.

- Your computer must be on, awake and online.
- The address changes each time you run it. For a permanent one, use a named Cloudflare Tunnel (needs a domain) or Tailscale Funnel (free, fixed address).
- Traffic passes through Cloudflare. Files stay on your computer.

## Your data

Everything you add is in `data/`: `hub.db` (SQLite), `pdfs/` and `photos/`. Git ignores this folder, so it is never pushed.
To back up, stop the hub and copy `data/`.

Deleting an entry hides it and offers Undo; it stays in the database, along with its PDF.

`seed.json` is the starter content, loaded once when the database is first created.
To add a field to a form, add a line to `SECTIONS` in `static/app.js`.
