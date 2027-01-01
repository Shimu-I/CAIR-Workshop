# Research Hub

A private site with a page each for the CAIR workshop classes, labs, universities, papers (with PDFs), notes, posts and photos. You edit everything through forms.
It needs Python 3 on Linux or macOS and nothing else.

## Start

Run this once. It asks which emails can sign in and for one password they share, then keeps the hub running in the background:

```bash
python3 hub.py install
```

It starts with your computer, so you never run it again. Open http://127.0.0.1:8700.

Change the emails under **Customize**. To change the password and sign out every device, run `python3 hub.py set-login`.
On a computer without systemd (macOS), use `python3 hub.py` and keep the window open.

## Use it on a phone

A phone website on GitHub Pages opens the same entries, photos and PDFs, also when your computer is off. Everything you add is kept in a
**private** GitHub repository; the website itself holds only the design. Connect the repository under **Customize > Phone website**.

For a quick temporary link to the hub on this computer, `bash share.sh` prints an address that lasts until you close it.

## Add papers from Excel

On **Literature review**, press **Import Excel** and choose an `.xlsx` or `.csv` file with the columns Title, Link and
(optional) BibTeX. The hub suggests a category for each paper from words in its title, and you check the list before
anything is saved. Change the categories and their words under **Customize**.

## Your data

Everything you add is in `data/`: `hub.db` (SQLite), `pdfs/` and `photos/`. Git ignores this folder, so it is never pushed.
The running hub copies it to `backups/` once a week, which Git also ignores.

**Customize > Automatic GitHub update** is off at first. When on, it pushes class progress and a basic list of papers, labs and
universities. Photos, PDFs, notes and plans are never sent.

Gallery photos are saved in `data/photos/` as `2026-12-21_15-45_….jpg`, named by when they were taken.

Deleting an entry hides it and offers Undo; it stays in the database, along with its PDF.

`seed.json` is the starter content, loaded once when the database is first created.

## Change the site itself

Open **Customize** in the menu to add, rename, reorder or delete pages, choose the boxes in each form, edit the home
page, swap the background picture, and restore anything you deleted. No code needed.
