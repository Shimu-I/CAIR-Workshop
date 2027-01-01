"use strict";
// Only on the phone website: does the work of hub.py in the browser, with the private GitHub repository as the database.
// The computer's hub uses the same file there (hub.json), so both show the same entries.

if (window.top !== window.self) throw new Error("This page does not open inside other pages.");

const REPO_TAG = document.querySelector('meta[name="hub-repo"]');
const REPO_URL = `${REPO_TAG.dataset.api}/repos/${REPO_TAG.content}`;
const SAVED = "hub_key", OPEN = "hub_open"; // the locked access key, and the unlocked one while signed in
const STAY_DAYS = 90, MAX_WRONG = 10, FIRST_ID = 1000000; // the computer numbers its entries below this
const TEXTS = ["title", "eyebrow", "headline", "intro", "button1_label", "button1_page", "button2_label", "button2_page", "menu_page", "topics", "workshop_notice"];
let copy = null; // { data, sha, at }: what the repository held when last asked

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
const stored = (name) => { try { return JSON.parse(localStorage.getItem(name)); } catch { return null; } };
const store = (name, value) => localStorage.setItem(name, JSON.stringify(value));
const toBase64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
const fromBase64 = (text) => Uint8Array.from(atob(text.replace(/\s/g, "")), (c) => c.charCodeAt(0));
const seconds = () => Date.now() / 1000;

// ---------- sign in ----------

async function lockFor(email, password, salt) {
  const words = new TextEncoder().encode(`${email.trim().toLowerCase()}\n${password}`);
  const base = await crypto.subtle.importKey("raw", words, "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function signIn({ email, password }) {
  const typed = $("access-key").value.trim(), saved = stored(SAVED);
  if (!saved || typed) {
    if (!typed) throw fail(400, "Paste your GitHub access key. This is needed once on each device.");
    if (password.length < 5) throw fail(400, "Use a password with at least 5 digits.");
    await readRepository(typed);
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const locked = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await lockFor(email, password, salt), new TextEncoder().encode(typed));
    store(SAVED, { salt: toBase64(salt), iv: toBase64(iv), locked: toBase64(new Uint8Array(locked)), wrong: 0 });
    store(OPEN, { key: typed, until: seconds() + STAY_DAYS * 86400 });
    $("access-key").value = ""; // from now on, only the email and password
    $("key-box").hidden = true;
    $("new-key").hidden = false;
    return;
  }
  store(SAVED, { ...saved, wrong: saved.wrong + 1 }); // counted before the check
  let key;
  try {
    key = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(saved.iv) },
      await lockFor(email, password, fromBase64(saved.salt)), fromBase64(saved.locked)));
  } catch {
    if (saved.wrong + 1 >= MAX_WRONG) {
      forgetDevice();
      showKeyBox();
      throw fail(400, "Too many wrong tries. Paste your GitHub access key to start again.");
    }
    throw fail(400, "Wrong email or password.");
  }
  store(SAVED, { ...saved, wrong: 0 });
  store(OPEN, { key, until: seconds() + STAY_DAYS * 86400 });
}

function forgetDevice() {
  localStorage.removeItem(SAVED);
  localStorage.removeItem(OPEN);
}

function accessKey() {
  const open = stored(OPEN);
  if (!open || open.until < seconds()) throw fail(401, "Please sign in.");
  return open.key;
}

// The sign-in form asks for the access key only when this device has none.
function showKeyBox() {
  $("key-box").hidden = false;
  $("new-key").hidden = true;
}
(() => {
  const input = Object.assign(document.createElement("input"), { id: "access-key", type: "password", autocomplete: "off" });
  const label = Object.assign(document.createElement("label"), { htmlFor: "access-key", textContent: "GitHub access key (only the first time on this device)" });
  const box = Object.assign(document.createElement("div"), { id: "key-box", hidden: Boolean(stored(SAVED)) });
  box.append(label, input);
  const again = Object.assign(document.createElement("button"), { id: "new-key", type: "button", className: "plain", textContent: "Use a new access key", hidden: !stored(SAVED), onclick: showKeyBox });
  document.querySelector("#login .error").before(box);
  document.querySelector("#login form").append(again);
})();

// ---------- the private repository ----------

async function github(path, options = {}, key = accessKey()) {
  let response;
  try {
    response = await fetch(REPO_URL + path, { ...options, cache: "no-store", headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${key}`, ...options.headers } });
  } catch {
    throw fail(0, "Can't reach GitHub. Check your internet connection.");
  }
  if (response.status === 401) {
    forgetDevice();
    showKeyBox();
    throw fail(400, "GitHub did not accept the access key. It may have expired. Make a new one and paste it here.");
  }
  if (response.status === 403 || response.status === 429) throw fail(403, "GitHub refused this. The access key may not allow changes, or there were too many requests. Try again later.");
  return response;
}

async function readRepository(key = accessKey()) {
  const about = await github("", {}, key);
  if (!about.ok) throw fail(400, "This access key can't open your private repository. Check which repository it was made for.");
  if (!(await about.json()).private) throw fail(400, "Your entries' repository is public. Make it private on GitHub first.");
  const response = await github("/contents/hub.json", {}, key);
  if (response.status === 404) throw fail(400, "There are no entries yet. Connect the hub on your computer first, under Customize.");
  if (!response.ok) throw fail(response.status, "GitHub returned an error. Try again.");
  const file = await response.json();
  let bytes;
  if (file.encoding === "base64") bytes = fromBase64(file.content);
  else { // over 1 MB
    const blob = await github(`/git/blobs/${file.sha}`, { headers: { Accept: "application/vnd.github.raw+json" } }, key);
    if (!blob.ok) throw fail(blob.status, "GitHub returned an error. Try again.");
    bytes = new Uint8Array(await blob.arrayBuffer());
  }
  copy = { data: JSON.parse(new TextDecoder().decode(bytes)), sha: file.sha, at: Date.now() };
  return copy.data;
}

// Runs the change on the newest copy. When something else was saved in between, it runs again on top of that.
let line_up = Promise.resolve();
function save_change(work) {
  const turn = line_up.then(async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!copy || attempt) await readRepository();
      const data = structuredClone(copy.data), result = work(data);
      const response = await github("/contents/hub.json", { method: "PUT", body: JSON.stringify({
        message: "Update from phone", sha: copy.sha, content: toBase64(new TextEncoder().encode(JSON.stringify(data))) }) });
      if (response.ok) {
        copy = { data, sha: (await response.json()).content.sha, at: Date.now() };
        return result;
      }
      if (response.status !== 409 && response.status !== 422) throw fail(response.status, "GitHub could not save this. Try again.");
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
    throw fail(409, "Could not save, because the entries kept changing. Try again.");
  });
  line_up = turn.catch(() => {});
  return turn;
}

// ---------- the same checks as hub.py ----------

function cleanFields(raw, needTitle = true) {
  const data = {};
  if (!raw || Object.keys(raw).length > 30) throw fail(400, "Invalid entry.");
  for (const [key, value] of Object.entries(raw)) {
    if (!/^[a-z][a-z0-9_]{0,40}$/.test(key) || typeof value !== "string") throw fail(400, "Invalid field.");
    if (value.trim()) data[key] = value.trim();
  }
  if (needTitle && !data.title) throw fail(400, "A name or title is required.");
  if (data.url && !/^https?:\/\/\S+$/i.test(data.url)) throw fail(400, "Links must start with http:// or https://");
  return data;
}

function checkPages(pages) {
  const good = (text) => typeof text === "string" && text.length <= 300;
  const unique = (list) => new Set(list).size === list.length;
  if (!Array.isArray(pages) || pages.length > 100) throw fail(400, "Invalid page list.");
  for (const page of pages) {
    const texts = [page.name, page.about ?? "", page.one ?? "", page.layout ?? "", ...page.fields.flatMap((f) => [f.label, f.type || "", f.hint || "", ...(f.options || [])])];
    if (!texts.every(good)) throw fail(400, "Some text is missing or too long.");
    if (!page.name.trim()) throw fail(400, "The page needs a name.");
    if (!page.fields.every((f) => f.label.trim())) throw fail(400, "Every box needs a name.");
    const keys = page.fields.map((f) => f.key);
    if (page.fields.length > 60 || !keys.includes("title") || !unique(keys)) throw fail(400, "Every page needs one title box, and no box twice.");
  }
  const ids = pages.map((p) => p.id);
  if (!unique(ids) || ids.some((id) => ["home", "customize", "search"].includes(id))) throw fail(400, "Two pages have the same address.");
  return pages.map((p) => ({ ...p, name: p.name.trim(), one: (p.one || "").trim() || "entry" }));
}

const shown = (data, { id, section, data: fields, created, updated, pdf }) => ({ id, section, data: fields, created, updated,
  pdf: pdf?.file ? pdf.name : null, photos: (data.photos || []).filter((p) => p.item === id).map((p) => p.id).sort((a, b) => a - b) });

function findEntry(data, id, alsoDeleted = false) {
  const item = data.items.find((i) => i.id === id);
  if (!item || (item.deleted && !alsoDeleted)) throw fail(404, "That entry no longer exists.");
  return item;
}
// A phone with a slow clock must not lose against the older version.
const touch = (item) => { item.updated = Math.max(seconds(), item.updated + 0.001); };

function addEntry(data, section, fields) {
  const id = data.items.reduce((top, i) => Math.max(top, i.id), FIRST_ID) + 1, now = seconds();
  const item = { id, section, data: fields, created: now, updated: now, deleted: null };
  data.items.push(item);
  return item;
}
const touchSite = (site) => { site.updated = Math.max(seconds(), site.updated + 0.001); };

// ---------- photos and PDFs: one file each, in files/ of the private repository ----------

const MAX_FILE = 25 * 1024 * 1024;
const randomName = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
const opened = new Map(); // what was already fetched since the page was opened

function findPhoto(id) {
  const photo = copy?.data.photos?.find((p) => p.id === id);
  if (!photo) throw fail(404, "That photo no longer exists.");
  return photo;
}

function addPhoto(data, item, file) {
  data.photos ||= [];
  const id = data.photos.reduce((top, p) => Math.max(top, p.id), FIRST_ID) + 1;
  data.photos.push({ id, item, file, created: seconds() });
  return id;
}

async function sendFile(folder, name, blob) {
  const content = await new Promise((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result.split(",")[1]);
    reader.onerror = () => failed(fail(400, "That file could not be read."));
    reader.readAsDataURL(blob);
  });
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await github(`/contents/files/${folder}/${name}`, { method: "PUT", body: JSON.stringify({ message: "Add a file from phone", content }) });
    if (response.ok) return;
    if (response.status !== 409) throw fail(response.status, "GitHub could not save this file. Try again.");
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1))); // something else was saved at the same moment
  }
  throw fail(409, "GitHub is busy. Try again.");
}

function fetchFile(folder, name, type) {
  const path = `${folder}/${name}`;
  if (!opened.has(path)) {
    const work = github(`/contents/files/${path}`, { headers: { Accept: "application/vnd.github.raw+json" } }).then(async (response) => {
      if (response.status === 404) throw fail(404, "This file is not online yet. It arrives when your computer is on.");
      if (!response.ok) throw fail(response.status, "GitHub returned an error. Try again.");
      return new Blob([await response.arrayBuffer()], { type });
    });
    work.catch(() => opened.delete(path)); // try again next time
    opened.set(path, work);
  }
  return opened.get(path);
}

async function photoBlob(id, preview) {
  const { file } = findPhoto(id);
  if (preview) try { return await fetchFile("previews", file, "image/jpeg"); } catch { /* the full photo is shown instead */ }
  return fetchFile("photos", file, "image/jpeg");
}

// Photos load when they come near the screen.
const waiting = new WeakMap();
const nearby = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting) { nearby.unobserve(target); waiting.get(target)?.(); }
}, { rootMargin: "300px" });

function phonePhoto(image, id, preview) {
  image.removeAttribute("src");
  image.removeAttribute("loading");
  image.classList.add("loading");
  image.dataset.photo = id;
  waiting.set(image, async () => {
    try {
      const blob = await photoBlob(id, preview);
      if (image.dataset.photo !== String(id)) return; // another photo was opened meanwhile
      image.onload = () => URL.revokeObjectURL(image.src);
      image.src = URL.createObjectURL(blob);
    } catch (error) { image.title = error.message; image.alt = error.message; }
    image.classList.remove("loading");
  });
  nearby.unobserve(image);
  nearby.observe(image);
}

function saveAs(blob, name) {
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name.replace(/[\\/:*?"<>|]/g, "_") });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function phoneDownload(kind, id, name) {
  try { saveAs(await photoBlob(id, false), name); } catch (error) { toast(error.message); }
}

// Shows a PDF inside the page. Phones would download it otherwise.
async function readPdf(item) {
  const entry = copy.data.items.find((i) => i.id === item.id);
  const say = el("p", { className: "meta", textContent: "Opening…" }), pages = el("div", { className: "pages" }, say);
  const download = el("button", { type: "button", className: "primary", textContent: "Download", disabled: true });
  const close = el("button", { type: "button", className: "cross", ariaLabel: "Close", textContent: "✕", onclick: () => reader.close() });
  const reader = el("dialog", { className: "reader" }, el("div", { className: "reader-head" }, el("strong", { textContent: item.pdf }), download, close), pages);
  let book;
  reader.onclose = () => { book?.destroy(); reader.remove(); };
  document.body.append(reader);
  reader.showModal();
  try {
    const blob = await fetchFile("pdfs", entry.pdf.file, "application/pdf");
    download.onclick = () => saveAs(blob, item.pdf);
    download.disabled = false;
    const pdfjs = await import("./pdfjs/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs/pdf.worker.min.mjs", document.baseURI).href;
    book = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false });
    const pdf = await book.promise;
    if (!reader.open) return;
    say.remove();
    const width = pages.clientWidth, first = (await pdf.getPage(1)).getViewport({ scale: 1 });
    // Only the pages near the screen are drawn, so a long PDF does not fill the phone's memory.
    const draw = new IntersectionObserver((entries) => entries.forEach(async ({ target, isIntersecting }) => {
      target.wanted = isIntersecting;
      if (!isIntersecting) { target.task?.cancel(); target.task = null; target.width = target.height = 0; return; }
      if (target.task) return;
      try {
        const page = await pdf.getPage(target.number), size = page.getViewport({ scale: 1 }), scale = width / size.width;
        if (!target.wanted || target.task) return;
        const view = page.getViewport({ scale: scale * Math.min(3, Math.max(2, devicePixelRatio)) });
        target.style.height = `${size.height * scale}px`;
        target.width = view.width;
        target.height = view.height;
        target.task = page.render({ canvas: target, viewport: view });
        await target.task.promise;
      } catch (error) { if (error.name !== "RenderingCancelledException") console.error(error); }
    }), { root: pages, rootMargin: "800px" });
    for (let n = 1; n <= pdf.numPages; n++) {
      const sheet = el("canvas", { width: 0, height: 0, ariaLabel: `Page ${n} of ${pdf.numPages}` });
      sheet.number = n;
      sheet.style.height = `${(first.height * width) / first.width}px`;
      pages.append(sheet);
      draw.observe(sheet);
    }
  } catch (error) {
    if (!reader.open) return;
    say.textContent = error.status ? error.message : "This PDF can't be shown here. Use Download to open it in another app.";
  }
}

// ---------- what the pages ask for ----------

async function phoneApi(method, path, body, headers = {}) {
  const id = Number(path.match(/\/(\d+)/)?.[1]);
  const route = `${method} ${path.replace(/\d+/, "N")}`;
  switch (route) {
    case "POST /api/login": return signIn(body);
    case "POST /api/logout": return localStorage.removeItem(OPEN);
    case "GET /api/items": {
      accessKey();
      const data = copy && Date.now() - copy.at < 10000 ? copy.data : await readRepository();
      return { ...data.site.settings, pages: data.site.pages, online: true, emails: [], items: data.items.filter((i) => !i.deleted).map((i) => shown(data, i)) };
    }
    case "GET /api/deleted": {
      const data = copy?.data || await readRepository();
      return { items: data.items.filter((i) => i.deleted).sort((a, b) => b.deleted - a.deleted).slice(0, 200).map((i) => shown(data, i)) };
    }
    case "POST /api/items": {
      const fields = cleanFields(body.data);
      return save_change((data) => shown(data, addEntry(data, body.section, fields)));
    }
    case "PUT /api/items/N": {
      const gallery = copy?.data.items.find((i) => i.id === id)?.section === "gallery"; // its photos need no title
      const fields = cleanFields(body.data, !gallery);
      return save_change((data) => { const item = findEntry(data, id); item.data = fields; touch(item); return shown(data, item); });
    }
    case "DELETE /api/items/N": return save_change((data) => { const item = findEntry(data, id, true); item.deleted = seconds(); touch(item); });
    case "POST /api/items/N/restore": return save_change((data) => { const item = findEntry(data, id, true); item.deleted = null; touch(item); });
    case "POST /api/papers/read": return { sheets: await readTable(new Uint8Array(await body.arrayBuffer())) };
    case "POST /api/papers/import": {
      const entries = body.items.map((fields) => cleanFields(fields));
      if (!entries.length || entries.length > 5000) throw fail(400, "Choose at least one paper.");
      return save_change((data) => ({ ids: entries.map((fields) => addEntry(data, "papers", fields).id) }));
    }
    case "PUT /api/pages": {
      const pages = checkPages(body.pages);
      return save_change((data) => { data.site.pages = pages; touchSite(data.site); });
    }
    case "PUT /api/settings": {
      if (!TEXTS.every((key) => typeof body[key] === "string") || !body.title.trim()) throw fail(400, "A page name is required.");
      return save_change((data) => { for (const key of TEXTS) data.site.settings[key] = body[key].trim(); touchSite(data.site); });
    }
    case "PUT /api/items/N/pdf": {
      if (body.size > MAX_FILE) throw fail(413, "From the phone, a PDF can be up to 25 MB. Add this one on your computer.");
      if (!(await body.slice(0, 1024).text()).includes("%PDF-")) throw fail(415, "That file is not a PDF.");
      const file = `${id}-${randomName()}.pdf`, name = decodeURIComponent(headers["X-Filename"] || "").slice(-150) || "paper.pdf";
      await sendFile("pdfs", file, body);
      return save_change((data) => { const item = findEntry(data, id); item.pdf = { file, name, at: Math.max(seconds(), (item.pdf?.at || 0) + 0.001) }; });
    }
    case "DELETE /api/items/N/pdf": return save_change((data) => { const item = findEntry(data, id); item.pdf = { file: null, name: null, at: Math.max(seconds(), (item.pdf?.at || 0) + 0.001) }; });
    case "POST /api/items/N/photos": {
      const file = `${id}-${randomName()}.jpg`;
      await sendFile("photos", file, body);
      return save_change((data) => { findEntry(data, id); return { id: addPhoto(data, id, file) }; });
    }
    case "POST /api/gallery": {
      const [date, time] = headers["X-Taken"].split("T"), file = `${date}_${time.replace(":", "-")}_${randomName()}.jpg`;
      await sendFile("photos", file, body);
      return save_change((data) => { const item = addEntry(data, "gallery", { date, time }); return { id: item.id, photo: addPhoto(data, item.id, file) }; });
    }
    case "PUT /api/photos/N/preview": return sendFile("previews", findPhoto(id).file, body);
    case "DELETE /api/photos/N": return save_change((data) => {
      const photo = (data.photos || []).find((p) => p.id === id);
      if (!photo) throw fail(404, "That photo no longer exists.");
      data.photos = data.photos.filter((p) => p !== photo);
      (data.gone ||= []).push(photo.file);
    });
    default: throw fail(404, "This works only in the hub on your computer.");
  }
}

// ---------- Excel and CSV files, as in sheets.py ----------

const MAX_ROWS = 5000, MAX_COLUMNS = 60, MAX_UNPACKED = 50 * 1024 * 1024;

async function readTable(raw) {
  if (raw.length > 10 * 1024 * 1024) throw fail(413, "Too large. The limit is 10 MB.");
  if (raw[0] === 0xd0 && raw[1] === 0xcf) throw fail(400, "This is an old .xls file or has a password. In Excel, use Save As and choose .xlsx.");
  if (raw[0] !== 0x50 || raw[1] !== 0x4b) return [readCsv(raw)];
  try {
    return await readXlsx(raw);
  } catch (error) {
    throw error.status ? error : fail(400, "This file could not be read. Save it again as .xlsx and try once more.");
  }
}

function readCsv(raw) {
  const wide = (raw[0] === 0xff && raw[1] === 0xfe && "utf-16le") || (raw[0] === 0xfe && raw[1] === 0xff && "utf-16be");
  if (!wide && raw.subarray(0, 4096).includes(0)) throw fail(400, "Choose an Excel file (.xlsx) or a .csv file.");
  let text;
  try { text = new TextDecoder(wide || "utf-8", { fatal: true }).decode(raw); } catch { text = new TextDecoder("windows-1252").decode(raw); }
  const first = text.split("\n", 1)[0];
  const separator = [",", ";", "\t"].reduce((best, c) => (first.split(c).length > first.split(best).length ? c : best));
  const rows = [[]];
  let cell = "", quoted = false;
  const endCell = () => { rows.at(-1).push([cell.trim(), ""]); cell = ""; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endCell();
      rows.push([]);
    } else cell += c;
  }
  if (cell || rows.at(-1).length) endCell(); else rows.pop();
  return rows.slice(0, MAX_ROWS).map((row) => (row.length === 1 && !row[0][0] ? [] : row.slice(0, MAX_COLUMNS)));
}

function zipEntries(raw) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.length), files = new Map();
  let end = raw.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const nameLength = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true);
    files.set(new TextDecoder().decode(raw.subarray(at + 46, at + 46 + nameLength)), {
      packed: view.getUint16(at + 10, true) === 8, start: start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true), size: view.getUint32(at + 20, true) });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

async function readXlsx(raw) {
  const files = zipEntries(raw);
  let unpacked = 0;
  async function xml(path) {
    const { packed, start, size } = files.get(path);
    let bytes = raw.subarray(start, start + size);
    if (packed) {
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(), parts = [];
      for (let part; !(part = await reader.read()).done;) {
        unpacked += part.value.length;
        if (unpacked > MAX_UNPACKED) throw fail(400, "This file is too large.");
        parts.push(part.value);
      }
      bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    }
    const page = new DOMParser().parseFromString(new TextDecoder().decode(bytes), "application/xml");
    if (page.querySelector("parsererror") || page.doctype) throw new Error("bad part");
    return page;
  }
  const all = (node, name) => [...node.getElementsByTagNameNS("*", name)];
  const refId = (node) => [...node.attributes].find((a) => a.name.includes(":") && a.localName === "id")?.value;
  const textOf = (node) => all(node, "t").filter((t) => t.parentNode.localName !== "rPh").map((t) => t.textContent).join("");
  async function targets(path) {
    const rels = path.replace(/([^/]+)$/, "_rels/$1.rels");
    return files.has(rels) ? Object.fromEntries(all(await xml(rels), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") || ""])) : {};
  }
  if (!files.has("xl/workbook.xml")) throw fail(400, "Choose an Excel file (.xlsx) or a .csv file.");
  const shared = files.has("xl/sharedStrings.xml") ? all(await xml("xl/sharedStrings.xml"), "si").map(textOf) : [];
  const parts = await targets("xl/workbook.xml"), sheets = [];
  for (const sheet of all(await xml("xl/workbook.xml"), "sheet")) {
    const target = parts[refId(sheet)] || "";
    const path = target.startsWith("/") ? target.slice(1) : new URL("xl/" + target, "http://x/").pathname.slice(1);
    if ((sheet.getAttribute("state") || "visible") !== "visible" || !files.has(path)) continue;
    const root = await xml(path), links = await targets(path), addresses = {}, rows = [];
    for (const link of all(root, "hyperlink")) addresses[(link.getAttribute("ref") || "").split(":")[0]] = links[refId(link)] || "";
    for (const row of all(root, "row").slice(0, MAX_ROWS)) {
      const cells = [];
      for (const cell of all(row, "c")) {
        const ref = cell.getAttribute("r") || "", letters = ref.match(/^[A-Z]+/)?.[0];
        const column = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : cells.length;
        if (column >= MAX_COLUMNS) continue;
        const kind = cell.getAttribute("t");
        let text = all(cell, "v")[0]?.textContent || "";
        if (kind === "s" && text) text = shared[Number(text)];
        else if (kind === "inlineStr") text = textOf(cell);
        else if (kind === "e") text = "";
        const formula = (all(cell, "f")[0]?.textContent || "").match(/^\s*HYPERLINK\(\s*"([^"]+)"/i);
        while (cells.length <= column) cells.push(["", ""]);
        cells[column] = [text.replaceAll("_x000D_", "").trim(), formula ? formula[1] : addresses[ref] || ""];
      }
      rows.push(cells);
    }
    sheets.push(rows);
  }
  return sheets;
}
