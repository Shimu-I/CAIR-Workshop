# CAIR Research Workshop

My notes and progress from the **Research Workshop Series: From Research Ideation to Paper Submission**, run by the Centre for Artificial Intelligence and Robotics (CAIR), United International University.

The series has 11 hands-on lectures, held weekly on Mondays since 28 December 2026, going from a first research idea to a submitted paper. I update this repo after each class.

This repo also holds the code of my [Research Hub website](#research-hub-website), with its full user manual below.

## Class Progress

**Completed: 1 / 11**

| Class | Topic | Status | Materials |
|:-----:|-------|:------:|-----------|
| 1 | What to expect and how to think like a researcher | ✅ | [Notes](Class-Takeaways/class-1/class-1.md) · [Sheet](Class-Takeaways/class-1/class-1-sheet.pdf) |
| 2 | How to read a paper | ⬜ | |
| 3 | Comprehensive literature survey in the age of LLMs | ⬜ | |
| 4 | How to find research gaps | ⬜ | |
| 5 | Formulating a compelling problem statement | ⬜ | |
| 6 | Review and hands-on writing | ⬜ | |
| 7–8 | From research to a story | ⬜ | |
| 9–10 | Writing the introduction, contributions, conclusion, abstract and title | ⬜ | |
| 11 | Hands-on wrap-up and paper submission | ⬜ | |

## My Paper Progress

- [ ] Paper list and reading notes
- [ ] Literature survey
- [ ] Research gap list
- [ ] Problem statement
- [ ] Reviewed draft section
- [ ] Story outline
- [ ] Full paper draft
- [ ] Paper submitted

## Repository Structure

```text
Class-Takeaways/   Notes and sheets, one folder per class
workshop-info/     Official workshop information
research-hub/      Code of my private research website
```

More details: [Call for Applications (PDF)](workshop-info/CAIR_Research_Workshop_Series_Call_for_Applications.pdf)

## Research Hub (Website)

[`research-hub/`](research-hub/) is the website I built for my research. It keeps my workshop classes, labs, universities, professors, opportunities, papers, notes and photos in one place, and shows what needs my attention next. I change everything through forms, without touching code.

It is private and needs a sign-in. It runs on my own computer, not on GitHub Pages or GitHub Actions, because it needs a server and a database. This repo holds only its code, not my data.

**In this manual**

- [Features](#features)
- [Set it up](#set-it-up)
- [User manual](#user-manual)
- [Change the site without code](#change-the-site-without-code)
- [Backup and restore](#backup-and-restore)
- [Commands](#commands)
- [How it works](#how-it-works)
- [Limits](#limits)
- [Problems and fixes](#problems-and-fixes)

### Features

| Page | What it does |
|---|---|
| Home | **This week** and **Coming up**: deadlines with days left, follow-ups with professors, and the next class. Also shows papers read and a link to every page |
| CAIR workshop | Progress bar, notice board, and one entry per class: what they gave, preparation, output, photos, PDF, and what I can show from it |
| Tech giant labs | AI company labs with links |
| Research labs | University and nonprofit groups, in priority order, by country, with stars |
| Universities | Programs, rankings, deadlines, funding, status and an application checklist |
| Opportunities | Internships, remote programs, funded PhDs, summer schools and scholarships, nearest deadline first |
| Professors | Who to contact, what I read of theirs, when I emailed, and when to follow up |
| Literature review | Papers by topic with PDF, findings, gaps and BibTeX. Imports from Excel |
| Notes and Thoughts | Study notes, and blog-like posts |
| Photo gallery | Phone photos grouped by month, with the date and time taken |
| Customize | Change pages, form boxes, home text and picture, restore deleted things, see the last backup |

### Set it up

You need Linux with Python 3.12 or similar. Nothing else has to be installed.

```bash
git clone https://github.com/Shimu-I/CAIR-Workshop.git
```

```bash
python3 CAIR-Workshop/research-hub/hub.py install
```

The second command asks which emails can sign in and for one password they share (a number of 5 digits or more works). The hub then runs in the background and starts with the computer. Open <http://127.0.0.1:8700>.

A new hub starts with a little example content from [`seed.json`](research-hub/seed.json). On a Mac, run `python3 hub.py` instead and keep the window open. Windows is not tested.

To open it from a phone or another place, see [Open it from anywhere](research-hub/README.md#open-it-from-anywhere). The computer must stay on, awake and online.

### User manual

#### The basics

1. Sign in with your email and password. A device stays signed in for 90 days.
2. Pick a page in the left menu. **Hide** closes the menu and **Menu** opens it.
3. Press **Add ...** at the top of a page to add an entry, or **Edit** on an entry to change or delete it.
4. Press **Save**. Nothing is saved before that, except tick boxes, stars and the **Mark ...** buttons, which save at once.
5. Press `/` to search every page. Click a tag to find everything that mentions it.

#### Home: what needs me next

- **This week** lists what is due in the next 7 days, and follow-ups that are late.
- **Coming up** lists up to six more things in the next 75 days.
- A deadline leaves the list when its date passes, or when the status becomes Applied, Admitted, Accepted, Rejected or Not for me.

#### After each workshop class

1. Press **Mark completed** on the class. The progress bar at the top fills. **Undo completed** takes it back.
2. Press **Edit** and fill in **What they gave** and **Output**. Add photos or the PDF.
3. Write one line in **What I can show from this**. Later these lines help with a CV or an email.
4. Write **My preparation for this class** in the next one.
5. If a class moves, change its date with **Edit**. The other dates do not move by themselves.

News about the whole workshop goes in **Notice board > Edit**.

#### Universities and research labs

- **Order:** entries are sorted by **Group**, then **My priority** (1 comes first), then deadline, then name.
- **Country list:** choose one country, the top 12 or All countries.
- **Star:** press ☆ to keep an entry on top. Press ★ to remove the star.
- **Application checklist:** starring a university adds one (CV, statement, transcript, English test, letters, fee, funding). The count updates as you tick. Change the list in **Edit**.
- **World ranking** is text you type. It does not update by itself.
- **Status** goes from Suggested to Considering, Preparing, Applied, and Admitted or Rejected.

#### Opportunities

1. Press **Add opportunity**. Fill in the link, program, university, deadline and funding.
2. Under **Professors, labs and universities**, link the entries it belongs to.
3. Open the checklist and tick things off.
4. Change **Status** as you go: Found, Preparing, Applied, Accepted, Rejected, Not for me.

Open ones with the nearest deadline come first, then those without a date, then passed ones.

The **University** and **Program** lists at the top narrow the page down. Use either one, or both together.

#### Professors

1. Read one or two of their papers, and write what you would say in **Their papers I read, and what I'd say**.
2. Send the email from your own mail app. The hub does not send email.
3. Press **Mark emailed**. It saves today's date and sets a follow-up two weeks later. Change that date in **Edit**.
4. When the follow-up shows on Home, write again and press **Mark followed up**.
5. When they answer, press **Mark replied**, and write it down under **Their reply**.

Use **Not now** for someone who asks not to be emailed.

The **Country** and **University** lists at the top narrow the page down. Use either one, or both together. After you pick a country, the second list shows only its universities.

#### Linking entries

Papers, professors and opportunities have a box for linking. Type a name, pick it from the list, and it becomes a small button; press it to remove the link. The link shows on both sides, so a lab's entry lists the papers you read from it.

#### Papers

- Press **Add paper**. Only the title is required. Papers with the same **Topic** are shown together.
- **Status** (To read, Reading, Read) colours the paper's block on Home.
- Paste **BibTeX** and the empty boxes are filled in when you save.
- **Import Excel** reads `.xlsx` or `.csv` files with the columns Title, Link and (optional) BibTeX. It suggests a topic from words in the title, and you check the list before anything is saved.

#### Photos and PDFs

- In **Photo gallery**, press **Add photos**, or **Take photo** on a phone. The date comes from the camera.
- Photos are made smaller (at most 2560 pixels) and their location data is removed, so keep your originals.
- An entry can have one PDF of up to 95 MB.

#### Formatting in long text boxes

| Type this | To get |
|---|---|
| `# Heading` | A heading |
| `**bold**` and `*italic*` | Bold and italic |
| `- item` or `1. item` | A list |
| `- [ ] task` | A tick box you can click |
| `> text` | A quote |
| `[name](https://example.com)` | A link |

#### Deleting

Press **Edit**, then **Delete**. **Undo** works for 10 seconds. After that, restore it from **Customize > Deleted**.

### Change the site without code

Open **Customize** in the menu to:

- add, rename, reorder or delete pages
- choose the boxes in each form: text, choices, dates, links, tags and more
- change the name, headline, introduction, buttons and background picture
- change which emails can sign in
- change the words that sort papers into topics
- bring back deleted pages and entries

Removing a box keeps what was written in it.

### Backup and restore

The running hub saves a copy every week in `research-hub/backups/`. Git ignores this folder, so it is never pushed:

- `hub-<date>.db` is the database for that day. The last 8 weekly copies are kept.
- `files/` holds the PDFs, photos and background picture.

If the computer was off, the copy is made when it is on again. **Customize** shows the date of the last one. The copies are on the same disk as the hub, so also put that folder on a USB drive or in a private cloud folder. Never add it to a public repository.

**To restore:**

1. Stop the hub: `systemctl --user stop research-hub`
2. Rename `research-hub/data` to keep it, and make a new empty `data` folder.
3. Copy everything inside `files/` into `data`.
4. Copy the `hub-<date>.db` you want into `data`, and rename it `hub.db`.
5. Start the hub: `systemctl --user start research-hub`, then sign in again.

### Commands

Run the `hub.py` commands inside `research-hub/`.

| To | Command |
|---|---|
| Install, and run in the background | `python3 hub.py install` |
| Change the password and sign out every device | `python3 hub.py set-login` |
| Make today's backup now | `python3 hub.py backup` |
| Stop running in the background (data stays) | `python3 hub.py uninstall` |
| Check that it is running | `systemctl --user status research-hub` |
| Restart it | `systemctl --user restart research-hub` |
| See its messages | `journalctl --user -u research-hub -n 30` |

### How it works

```text
Browser  (static/: HTML, CSS and plain JavaScript)
   |  JSON over HTTP, with a sign-in cookie
hub.py   (Python standard library web server, 127.0.0.1:8700)
   |
data/    hub.db (SQLite), pdfs/, photos/      never pushed to GitHub
   |  once a week
backups/ the last 8 copies                    never pushed to GitHub
```

1. `hub.py` serves the page. The page asks for all entries and draws them in the browser.
2. Every entry is one row in a single table: which page it belongs to, and its text as JSON. That is why pages and boxes can change without changing the database.
3. Saving sends the entry back to `hub.py`, which checks it and stores it. Deleting only hides the row.
4. Linked entries store each other's numbers, and the page looks them up in both directions.

| File | What it holds |
|---|---|
| [`hub.py`](research-hub/hub.py) | Server, sign-in, database, uploads, backup, install |
| [`sheets.py`](research-hub/sheets.py) | Reads Excel and CSV files |
| [`static/app.js`](research-hub/static/app.js) | Pages, entries, forms, home, search |
| [`static/papers.js`](research-hub/static/papers.js) | Excel import and BibTeX |
| [`static/gallery.js`](research-hub/static/gallery.js) | Photos |
| [`static/customize.js`](research-hub/static/customize.js) | The Customize page |
| [`static/voxels.js`](research-hub/static/voxels.js) | The block drawings |

**Privacy and security:** the server listens only on this computer unless you open it to the internet yourself. Every entry, PDF and photo needs a sign-in. The password is stored as a salted hash, and wrong tries are limited.

### Limits

- It does not work while the computer is off, asleep or offline.
- It sends no email or phone reminders. Deadlines show only on the site.
- It does not check websites, so deadlines and rankings stay as typed. Check the official page before applying.
- Everyone who signs in sees and changes the same things. If two devices edit one entry, the last save wins.
- Closing a form without **Save** loses the changes.
- Search does not look inside PDFs.
- Photos removed inside a form, and replaced PDFs, can only come back from a backup.

### Problems and fixes

| Problem | What to do |
|---|---|
| "This site can't be reached" | Restart the hub, wait 10 seconds and reload |
| A change does not show | Reload the page |
| "Wrong email or password" | Check the email. To reset the password, run `python3 hub.py set-login` on the computer |
| "Too many attempts" | Wait 15 minutes |
| "Port 8700 is in use" | The hub is probably already running: open <http://127.0.0.1:8700> |
| An iPhone photo (HEIC) is refused | Save it as JPEG and try again |
| Something was deleted | **Customize > Deleted > Restore** |
