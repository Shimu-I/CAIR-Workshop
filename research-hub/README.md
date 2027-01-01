# Research Hub

A private site with a page each for the CAIR workshop classes, labs, universities, opportunities, professors, papers (with PDFs), notes, posts and photos. You edit everything through forms.
The full user manual is in the [main README](../README.md#user-manual).
It needs Python 3 on Linux or macOS and nothing else.

## Start

Run this once. It asks which emails can sign in and for one password they share, then keeps the hub running in the background:

```bash
python3 hub.py install
```

It starts with your computer, so you never run it again. Open http://127.0.0.1:8700.

Change the emails under **Customize**. To change the password and sign out every device, run `python3 hub.py set-login`.
On a computer without systemd (macOS), use `python3 hub.py` and keep the window open.

## Open it from anywhere

Your computer must be on, awake and online, because the site and its data live there.

**A permanent address (recommended).** Install [Tailscale](https://tailscale.com/download), sign in, then run once:

```bash
sudo tailscale funnel --bg 8700
```

It prints an `https://….ts.net` address that stays the same and comes back after a restart.

**A quick temporary link.** `bash share.sh` prints a `trycloudflare.com` address that lasts until you close it.
It uses `cloudflared` if installed, otherwise Docker.

The password can be a simple number of 5 digits or more. To make up for that, the site accepts only 10 wrong tries a day
from the internet. After that, sign in on the computer itself or wait a day; devices already signed in keep working.

## Add papers from Excel

On **Literature review**, press **Import Excel** and choose an `.xlsx` or `.csv` file with the columns Title, Link and
(optional) BibTeX. The hub suggests a category for each paper from words in its title, and you check the list before
anything is saved. Change the categories and their words under **Customize**.

## Your data

Everything you add is in `data/`: `hub.db` (SQLite), `pdfs/` and `photos/`. Git ignores this folder, so it is never pushed.

The running hub copies everything to `backups/` once a week and keeps the last 8 copies. Git ignores that folder too. To restore, see the
[main README](../README.md#backup-and-restore). `HUB_BACKUPS` changes the folder.

Gallery photos are saved in `data/photos/` as `2026-12-21_15-45_….jpg`, named by when they were taken.

Deleting an entry hides it and offers Undo; it stays in the database, along with its PDF.

`seed.json` is the starter content, loaded once when the database is first created.

## Change the site itself

Open **Customize** in the menu to add, rename, reorder or delete pages, choose the boxes in each form, edit the home
page, swap the background picture, and restore anything you deleted. No code needed.
