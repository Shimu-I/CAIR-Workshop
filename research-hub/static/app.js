"use strict";

// The pages the hub starts with. Changes made on the Customize page are saved in the database and win over these.
// Keys with a special meaning: title, url, status, deadline, date, tags, group, number, priority, star, checklist, followup, related.
const title = (label) => ({ key: "title", label, required: true });
const url = { key: "url", label: "Link", type: "url", hint: "https://…" };
const links = { key: "links", label: "More links", type: "links", hint: "One per line, for example:\nhttps://github.com/name\nhttps://linkedin.com/in/name\nProject page https://example.com" };
const tags = { key: "tags", label: "Tags", hint: "agents, prompt injection" };
const long = (key, label, hint) => ({ key, label, hint, type: "textarea" });
const half = (key, label, hint, type) => ({ key, label, hint, type, half: true });

const priority = half("priority", "My priority", "1 comes first", "number");
const group = (things) => half("group", "Group", `Groups ${things} on the page, in order of the number in front`);

// Entries on other pages that belong together. Stored as their numbers; each side shows the other.
const related = (label) => ({ key: "related", label, type: "refs" });
const checklist = { ...long("checklist", "Application checklist", "- [ ] makes a tick box") };
const CHECKLIST = ["CV", "Statement of purpose", "Transcript", "English test (IELTS or TOEFL)", "Recommendation letters",
  "Application fee or fee waiver", "Funding or scholarship"].map((t) => `- [ ] ${t}`).join("\n");

const DEFAULT_PAGES = [
  { id: "workshop", name: "CAIR workshop", one: "class", pdf: true, photos: true,
    about: "All 11 classes: what they gave, what I prepared, notices and my output.", defaults: { status: "Upcoming" },
    fields: [title("Class topic"), half("number", "Class number", "", "number"), half("date", "Date", "", "date"),
      { ...half("status", "Status"), options: ["Upcoming", "Completed", "Postponed"] },
      half("group", "Phase", "Groups classes on the page"),
      long("notice", "Notifications", "Room change, deadline, announcement. Shown in blue until you clear it."),
      long("preparation", "My preparation for this class", "- [ ] makes a tick box"),
      long("given", "What they gave", "Slides, tasks, links"),
      long("output", "Output", "- [ ] what I have to make"),
      long("evidence", "What I can show from this", "One line for my CV or an email, for example: wrote a one-page review of ReAct"),
      long("notes", "My notes"), { ...url, label: "Link to slides or recording" }] },
  { id: "labs", name: "Tech giant labs", one: "lab", layout: "tiles", about: "Research teams at the big AI companies, with links to visit them.", meta: ["focus"],
    fields: [title("Lab name"), url, { key: "focus", label: "What they work on" }, tags, long("notes", "My notes")] },
  { id: "groups", name: "Research labs", one: "research lab", photos: true, layout: "tiles", about: "University and nonprofit groups working on agents and AI safety.", meta: ["host", "country", "people", "focus"],
    fields: [title("Lab or group name"), url, links, group("labs"), priority, half("country", "Country", "Adds it to that country in the Country list"), half("host", "University or organisation"), half("people", "People to follow"),
      { key: "focus", label: "What they work on" }, tags, long("notes", "My notes")] },
  { id: "universities", name: "Universities", one: "university", photos: true, about: "Where I might do higher studies, with programs, deadlines and status.", meta: ["program", "country", "people"],
    fields: [title("University"), url, links, group("universities"), priority, { key: "ranking", label: "World ranking", hint: "QS 10, CSRankings 23" }, half("program", "Program I'm targeting"), half("country", "Country", "Adds it to that country in the Country list"),
      half("lab", "Lab I'm targeting"), half("people", "Professors I'm targeting"),
      { ...half("status", "Status"), options: ["Suggested", "Considering", "Preparing", "Applied", "Admitted", "Rejected"] },
      half("deadline", "Application deadline", "", "date"),
      long("requirements", "Requirements and funding"), checklist, long("notes", "My notes")] },
  { id: "opportunities", name: "Opportunities", one: "opportunity", about: "Internships, remote programs, funded PhDs and summer schools, nearest deadline first.", meta: ["host", "country", "funding"],
    defaults: { status: "Found", checklist: "- [ ] Check that I'm eligible\n- [ ] CV\n- [ ] Statement or cover letter" },
    fields: [title("Opportunity"), url, links, { ...half("group", "Program"), options: ["PhD", "Internship", "Remote program", "Research assistant", "Summer school", "Workshop or event", "Scholarship", "Other"] },
      { ...half("status", "Status"), options: ["Found", "Preparing", "Applied", "Accepted", "Rejected", "Not for me"] },
      half("deadline", "Deadline", "", "date"), half("host", "University or organiser"), half("country", "Where"), half("funding", "Funding or cost"),
      related("Professors, labs and universities"), long("requirements", "Who can apply"), checklist, tags, long("notes", "My notes")] },
  { id: "professors", name: "Professors", one: "professor", about: "Who I want to work with, what I read, when I emailed and when to follow up.", meta: ["host", "country"],
    defaults: { status: "To read" },
    fields: [title("Professor"), url, links, half("host", "University"), half("country", "Country"), half("email", "Email"),
      { ...half("status", "Status"), options: ["To read", "Ready to email", "Emailed", "Followed up", "Replied", "Not now"] },
      half("emailed", "Emailed on", "", "date"), half("followup", "Follow up on", "", "date"), related("Labs and universities"),
      long("read", "Their papers I read, and what I'd say"), long("reply", "Their reply"), tags, long("notes", "My notes")] },
  { id: "papers", name: "Literature review", one: "paper", about: "Papers by topic, with PDFs, key findings, gaps and my take.", meta: ["authors", "year", "venue"], pdf: true, defaults: { status: "To read" },
    fields: [title("Paper title"), url, half("authors", "Authors"), half("group", "Topic", "Groups papers on the page"),
      half("year", "Year"), half("venue", "Venue"),
      { ...half("status", "Status"), options: ["To read", "Reading", "Read"] }, { ...tags, half: true },
      long("problem", "Problem", "What question does it answer?"), long("method", "Method"),
      related("Professors, labs and universities"),
      long("findings", "Key findings"), long("gaps", "Limitations and gaps", "What could I work on?"),
      long("notes", "My take"), { ...long("bibtex", "BibTeX", "Optional. Paste it here and the empty boxes are filled in when you save") }] },
  { id: "notes", name: "Notes", one: "note", about: "Study and class notes to come back to.", layout: "posts", pdf: true,
    fields: [title("Title"), { ...long("body", "Note", "Markdown works: # heading, **bold**, - list, > quote"), big: true }, tags] },
  { id: "thoughts", name: "Thoughts", one: "post", about: "My own ideas and reflections, written like a blog.", layout: "posts",
    fields: [title("Title"), half("date", "Date", "", "date"), { ...tags, half: true },
      { ...long("body", "Post", "Markdown works: # heading, **bold**, - list, > quote"), big: true }] },
  { id: "gallery", name: "Photo gallery", one: "photo", about: "Photos from my phone, sorted by the day they were taken.",
    fields: [{ key: "title", label: "Title" }, half("date", "Date taken", "", "date"), half("time", "Time taken", "", "time"), tags, long("notes", "About this photo")] },
];

let ALL_PAGES = DEFAULT_PAGES; // includes deleted ones
let SECTIONS = DEFAULT_PAGES;
const pageById = (id) => SECTIONS.find((s) => s.id === id);

// Boxes added to the hub after a page was customized. Removed boxes are still listed as hidden, so they stay removed.
function withNewFields(fields, defaults = []) {
  const all = [...fields];
  defaults.forEach((f, i) => { if (!fields.some((x) => x.key === f.key)) all.splice(i, 0, f); });
  return all;
}

function readPages(saved) {
  const base = (id) => DEFAULT_PAGES.find((p) => p.id === id);
  ALL_PAGES = saved
    ? [...saved.map((p) => ({ ...base(p.id), ...p,
      fields: withNewFields(p.fields, base(p.id)?.fields).filter((f) => !f.hidden), removed: p.fields.filter((f) => f.hidden) })), ...DEFAULT_PAGES.filter((p) => !saved.some((s) => s.id === p.id))]
    : DEFAULT_PAGES;
  SECTIONS = ALL_PAGES.filter((p) => !p.deleted);
}

// Short boxes the user added, which are shown under the title with their names.
function extraFacts(section, data) {
  const built = DEFAULT_PAGES.find((p) => p.id === section.id);
  const known = built ? built.fields.map((f) => f.key) : ["title", "url", "tags", "group", ...(section.layout === "posts" ? ["date"] : [])];
  return section.fields.filter((f) => !["textarea", "url", "links", "refs"].includes(f.type) && data[f.key] && !known.includes(f.key))
    .map((f) => `${f.label}: ${f.type === "date" ? showDate(data[f.key]) : data[f.key]}`);
}

const $ = (id) => document.getElementById(id);
let state = { title: "", eyebrow: "", headline: "", intro: "", workshop_notice: "", items: [] };
let openIds = new Set();
let editing = null;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== ""));
  return node;
}

async function api(method, path, body, headers = {}) {
  if (window.phoneApi) return phoneApi(method, path, body, headers); // the phone website has no hub behind it
  let response;
  const isFile = body instanceof Blob;
  try {
    response = await fetch(path, {
      method, headers: { "X-Hub": "1", ...headers },
      body: isFile ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the hub. Check that it is still running on your computer.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "The hub returned an error. Try again.");
    error.status = response.status;
    throw error;
  }
  return result;
}

// ---------- Markdown: escape everything first, then add a small set of tags ----------

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function inline(text) {
  return text.split(/(`[^`]+`)/).map((part, i) => {
    if (i % 2) return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
    // Links are split out so emphasis rules never touch the address.
    return part.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>)]+)/).map((bit, j) => {
      if (j % 2) {
        const match = bit.match(/^\[([^\]]+)\]\((.+)\)$/);
        return `<a href="${escapeHtml(match ? match[2] : bit)}" target="_blank" rel="noopener">${escapeHtml(match ? match[1] : bit)}</a>`;
      }
      return escapeHtml(bit)
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/\*(\S(?:.*?\S)?)\*/g, "<em>$1</em>");
    }).join("");
  }).join("");
}

// "- [ ] task" becomes a tick box that remembers which line it came from.
function listItem(text, row) {
  const box = text.match(/^\[([ xX])\]\s+(.*)/);
  if (!box) return `<li>${inline(text)}</li>`;
  return `<li class="task"><label><input type="checkbox" data-row="${row}"${box[1] === " " ? "" : " checked"}><span>${inline(box[2])}</span></label></li>`;
}

function markdown(source) {
  const html = [];
  let block = null; // { type: "p" | "ul" | "ol" | "blockquote", lines: [] }
  let code = null;
  const flush = () => {
    if (!block) return;
    const { type, lines } = block;
    html.push(type === "ul" || type === "ol"
      ? `<${type}>${lines.map((l, i) => listItem(l, block.rows[i])).join("")}</${type}>`
      : `<${type}>${lines.map(inline).join(type === "p" ? "<br>" : " ")}</${type}>`);
    block = null;
  };
  let row = -1;
  const add = (type, line) => {
    if (block?.type !== type) { flush(); block = { type, lines: [], rows: [] }; }
    block.lines.push(line);
    block.rows.push(row);
  };
  for (const line of source.replace(/\r/g, "").split("\n")) {
    row++;
    let m;
    if (/^\s*```/.test(line)) {
      if (code) { html.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`); code = null; }
      else { flush(); code = []; }
    } else if (code) code.push(line);
    else if (!line.trim()) flush();
    else if ((m = line.match(/^#{1,6}\s+(.*)/))) { flush(); html.push(`<h5>${inline(m[1])}</h5>`); }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); html.push("<hr>"); }
    else if ((m = line.match(/^\s*[-*+]\s+(.*)/))) add("ul", m[1]);
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) add("ol", m[1]);
    else if ((m = line.match(/^\s*>\s?(.*)/))) add("blockquote", m[1]);
    else if (block && block.type !== "p" && /^\s/.test(line)) block.lines[block.lines.length - 1] += " " + line.trim();
    else add("p", line.trim());
  }
  if (code) html.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
  flush();
  return html.join("");
}

// ---------- page ----------

// Rendered text whose tick boxes save straight away.
function prose(item, key, changed = () => {}) {
  const node = el("div", { className: "prose", innerHTML: markdown(item.data[key]) });
  node.onchange = async (event) => {
    const input = event.target, lines = item.data[key].replace(/\r/g, "").split("\n"), row = input.dataset.row;
    lines[row] = lines[row].replace(/\[[ xX]\]/, input.checked ? "[x]" : "[ ]");
    const before = item.data;
    item.data = { ...before, [key]: lines.join("\n") };
    changed();
    try {
      await api("PUT", `/api/items/${item.id}`, { data: item.data });
    } catch (error) {
      item.data = before;
      input.checked = !input.checked;
      changed();
      toast(error.status === 401 ? "You were signed out. Reload the page to sign in." : error.message);
    }
  };
  return node;
}

const splitTags = (text = "") => text.split(",").map((t) => t.trim()).filter(Boolean);
const external = (href, text) => el("a", { href, target: "_blank", rel: "noopener", textContent: text });

function showDate(value) {
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value + "T00:00");
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function today() {
  const now = new Date();
  return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const daysUntil = (date) => Math.round((new Date(date + "T00:00") - new Date(today() + "T00:00")) / 86400000);
function inDays(date) {
  const n = daysUntil(date);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? `in ${n} days` : `${-n} days ago`;
}
const addDays = (n) => { const d = new Date(today() + "T12:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const dueText = (date) => `Due ${showDate(date)} (${daysUntil(date) < 0 ? "passed" : inDays(date)})`;

// ---------- entries that belong together ----------

const refIds = (text = "") => text.split(",").map(Number).filter(Boolean);
const LINKABLE = ["professors", "groups", "labs", "universities"];
function relatedTo(item) {
  const ids = refIds(item.data.related);
  return state.items.filter((i) => i.id !== item.id && pageById(i.section) && (ids.includes(i.id) || refIds(i.data.related).includes(item.id)));
}

// One line per page, for example "Papers: AgentDojo (Read)".
function relatedRows(item) {
  const found = relatedTo(item);
  return SECTIONS.filter((s) => found.some((i) => i.section === s.id)).map((s) => {
    const row = el("p", { className: "related" }, el("span", { textContent: s.name + ":" }));
    for (const i of found.filter((x) => x.section === s.id)) {
      row.append(el("a", { href: `#item-${i.id}`, textContent: itemName(i) + (["papers", "professors", "opportunities"].includes(s.id) && i.data.status ? ` (${i.data.status})` : "") }));
    }
    return row;
  });
}

// Type a name, pick it from the list, and it becomes a chip that can be removed.
function refsInput(field, id, value) {
  const stored = el("input", { type: "hidden", value: value || "" });
  stored.dataset.key = field.key;
  const choices = new Map();
  for (const i of state.items) {
    const page = pageById(i.section);
    if (page && LINKABLE.includes(i.section) && i.section !== editing.section.id) choices.set(`${itemName(i)} · ${page.name}`, i.id);
  }
  const chips = el("div", { className: "chips" });
  const draw = () => chips.replaceChildren(...refIds(stored.value).map((n) => state.items.find((i) => i.id === n)).filter(Boolean).map((i) => {
    const remove = el("button", { type: "button", className: "chip", textContent: `${itemName(i)} ✕`, onclick: () => {
      stored.value = refIds(stored.value).filter((n) => n !== i.id).join(",");
      editing.dirty = true;
      draw();
      input.focus();
    } });
    remove.setAttribute("aria-label", `Remove ${itemName(i)}`);
    return remove;
  }));
  const list = el("datalist", { id: id + "-list" }, ...[...choices.keys()].sort().map((name) => el("option", { value: name })));
  const input = el("input", { id, autocomplete: "off", placeholder: "Type a name and pick it from the list" });
  input.setAttribute("list", list.id);
  input.oninput = () => {
    const pick = choices.get(input.value);
    if (!pick) return;
    stored.value = [...new Set([...refIds(stored.value), pick])].join(",");
    input.value = "";
    draw();
  };
  draw();
  return el("div", {}, chips, input, list, stored);
}

// One link per line, with or without a name in front. Well-known sites get their own name.
const SITES = { "github.com": "GitHub", "linkedin.com": "LinkedIn", "x.com": "X", "twitter.com": "X", "youtube.com": "YouTube",
  "scholar.google.com": "Google Scholar", "huggingface.co": "Hugging Face", "facebook.com": "Facebook", "arxiv.org": "arXiv" };
function linkRow(text) {
  const row = el("div", { className: "more-links" });
  for (const line of (text || "").split("\n")) {
    const found = line.match(/https?:\/\/\S+|(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?/i);
    if (!found) continue;
    const href = /^https?:/i.test(found[0]) ? found[0] : "https://" + found[0];
    if (!URL.canParse(href)) continue;
    const host = new URL(href).hostname.replace(/^www\./, "");
    const site = Object.keys(SITES).find((s) => host === s || host.endsWith("." + s));
    row.append(external(href, line.slice(0, found.index).replace(/[\s:–-]+$/, "").trim() || SITES[site] || host));
  }
  return row.childNodes.length ? row : null;
}

const itemName = (item) => item.data.title || `Photo from ${showDate(itemDate(item))}`;
const itemDate = (item) => item.data.date || new Date(item.created * 1000).toISOString().slice(0, 10);

function renderItem(section, item) {
  if (section.id === "gallery") return renderPhoto(section, item);
  const d = item.data;
  const links = el("div", { className: "links" });
  if (item.pdf) links.append(el("a", { href: `/pdf/${item.id}`, target: "_blank", textContent: "PDF", title: item.pdf, onclick: (event) => { if (window.phoneApi) { event.preventDefault(); readPdf(item); } } }));
  for (const f of section.fields) {
    if (f.type === "url" && f.key !== "url" && /^https?:\/\//i.test(d[f.key] || "")) links.append(external(d[f.key], f.label));
  }
  const moreLinks = section.fields.filter((f) => f.type === "links").map((f) => linkRow(d[f.key]));
  const edit = el("button", { className: "plain", textContent: "Edit", onclick: () => openEditor(section, item) });
  edit.setAttribute("aria-label", `Edit ${d.title}`);
  if (section.id === "workshop") {
    const mark = el("button", { className: "plain", textContent: d.status === "Completed" ? "Undo completed" : "Mark completed", onclick: () => markClass(item, mark) });
    mark.setAttribute("aria-label", `${mark.textContent}: ${d.title}`);
    links.append(mark);
  }
  if (starrable(section)) links.append(starButton(item));
  if (section.id === "professors") links.append(...contactButtons(item));
  links.append(edit);

  const facts = section.meta ? section.meta.map((k) => d[k]).filter(Boolean) : [];
  if (section.id === "papers" && d.status) facts.push(d.status);
  if (section.layout === "posts") facts.push(showDate(d.date || item.created));
  if (section.id === "workshop") facts.push(d.date ? showDate(d.date) : "Date not set", item === nextClass() ? "Next class" : d.status);
  if (section.id === "opportunities") facts.push(d.deadline && dueText(d.deadline), d.status);
  if (section.id === "professors") facts.push(d.status, d.emailed && `Emailed ${showDate(d.emailed)}`, d.followup && `Follow up ${showDate(d.followup)} (${inDays(d.followup)})`, d.email);
  const extras = extraFacts(section, d);
  facts.push(...extras);
  const meta = facts.length ? el("p", { className: "meta", textContent: facts.filter(Boolean).join(" · ") }) : null;

  const detail = el("div", { className: "detail" });
  for (const field of section.fields) {
    if (field.type !== "textarea" || ["notice", "checklist"].includes(field.key) || !d[field.key]) continue;
    if (field.key === "bibtex") { detail.append(bibtexBlock(d.bibtex)); continue; }
    if (field.key !== "body") detail.append(el("h4", { textContent: field.label }));
    detail.append(prose(item, field.key));
  }
  let more = null;
  if (detail.childNodes.length) {
    more = el("details", { open: openIds.has(item.id) },
      el("summary", { textContent: section.layout === "posts" ? "Read" : section.id === "workshop" ? "Details" : "Notes" }), detail);
    more.ontoggle = () => openIds[more.open ? "add" : "delete"](item.id);
  }
  const checks = section.fields.some((f) => f.key === "checklist") && d.checklist ? checklistBox(item) : null;
  const tagRow = el("div", { className: "tags" });
  for (const tag of splitTags(d.tags)) {
    tagRow.append(el("button", { className: "plain tag", textContent: "#" + tag,
      onclick: () => {
        if (section.id === "papers" && !$("search").value.trim()) paperFind = "#" + tag; // stay on the page and list its papers
        else $("search").value = tag;
        renderSections();
        window.scrollTo(0, 0);
      } }));
  }
  const name = section.id === "workshop" && d.number ? `Class ${d.number}: ${d.title}`
    : ranked(section) && d.priority ? `${d.priority}. ${d.title}` : d.title;
  const heading = el("h3", {}, d.url ? external(d.url, name) : name);
  const tagList = tagRow.childNodes.length ? tagRow : null;
  const photos = item.photos.length ? photoStrip(item) : null;
  // Blocks and classes keep their text in a column of its own, so these rows go inside it.
  const wraps = section.id === "workshop" || section.id === "papers", extrasBelow = [...relatedRows(item), checks];
  const article = (...parts) => el("article", { className: "item", id: `item-${item.id}` }, ...parts, ...(wraps ? [] : extrasBelow));

  if (section.id === "universities") {
    const cell = (text) => el("span", { className: "cell", textContent: text || "" });
    const stage = { Preparing: "active", Applied: "active", Admitted: "done" }[d.status] || "";
    return article(
      el("div", { className: "top" }, heading, cell([d.program, d.country].filter(Boolean).join(", ")),
        cell(d.deadline ? dueText(d.deadline) : ""),
        d.status ? el("span", { className: `cell state ${stage}`, textContent: d.status }) : cell(""), links),
      d.ranking ? el("p", { className: "meta", textContent: d.ranking }) : null,
      d.lab || d.people || extras.length ? el("p", { className: "meta", textContent: [d.lab && `Lab: ${d.lab}`, d.people && `Professors: ${d.people}`, ...extras].filter(Boolean).join(" · ") }) : null, ...moreLinks, tagList, photos, more);
  }
  const row = el("div", { className: "row" }, heading, links);
  if (section.id === "workshop") {
    const color = d.status === "Completed" ? paperColor("Read") : paperColor(item === nextClass() ? "Reading" : "");
    const notice = d.notice ? prose(item, "notice") : null;
    notice?.classList.add("notice");
    return article(Voxels.block(color, 15), el("div", {}, row, meta, ...moreLinks, notice, photos, more, ...extrasBelow));
  }
  if (section.id === "papers") return article(Voxels.block(paperColor(d.status), 15), el("div", {}, row, meta, ...moreLinks, tagList, photos, more, ...extrasBelow));
  if (section.layout === "tiles") return article(el("div", { className: "emblem" }, Voxels.emblem(d.title)), row, meta, ...moreLinks, tagList, photos, more);
  return article(row, meta, ...moreLinks, tagList, photos, more);
}

// Tick boxes with a count, for example "Application checklist: 2 of 7 done".
function checklistBox(item) {
  const key = `list-${item.id}`, summary = el("summary");
  const count = () => {
    const boxes = item.data.checklist.match(/^\s*[-*+]\s+\[[ xX]\]/gm) || [], done = boxes.filter((b) => /x\]/i.test(b)).length;
    summary.textContent = `Application checklist: ${done} of ${boxes.length} done`;
  };
  count();
  const node = el("details", { open: openIds.has(key) }, summary, el("div", { className: "detail" }, prose(item, "checklist", count)));
  node.ontoggle = () => openIds[node.open ? "add" : "delete"](key);
  return node;
}

// The next step for a professor: emailed, followed up, replied. The follow-up date is set two weeks ahead and can be edited.
function contactButtons(item) {
  const step = (text, changes, message) => {
    const button = el("button", { className: "plain", textContent: text });
    button.setAttribute("aria-label", `${text}: ${item.data.title}`);
    button.onclick = async () => { if (await saveChange(item, changes, button)) toast(message); };
    return button;
  };
  const replied = step("Mark replied", { status: "Replied", followup: "" }, "Marked as replied. Press Edit to write down the reply.");
  const { status } = item.data;
  if (status === "Emailed") return [step("Mark followed up", { status: "Followed up", followup: "" }, "Marked as followed up."), replied];
  if (status === "Followed up") return [replied];
  if (status === "Replied" || status === "Not now") return [];
  const date = addDays(14);
  return [step("Mark emailed", { status: "Emailed", emailed: today(), followup: date }, `Follow-up set for ${showDate(date)}. Change it with Edit.`)];
}

// Papers are blocks: pale until opened, light blue while reading, solid blue once read.
const paperColor = (status) => ({ Read: "#1f46c9", Reading: "#8fb0fb" }[status] || "#cfd0d8");

const classes = () => state.items.filter((i) => i.section === "workshop" && pageById("workshop"))
  .sort((a, b) => (a.data.number || 999) - (b.data.number || 999) || a.id - b.id);
const nextClass = () => classes().find((c) => c.data.status !== "Completed");

// One step per class. A step that was just completed fills up; the others are drawn as they are.
let stepsSeen = null;
function progressBar(all) {
  const done = all.filter((c) => c.data.status === "Completed"), next = nextClass();
  const bar = el("div", { className: "steps" }, ...all.map((c) => {
    const step = el("a", { href: `#item-${c.id}`, title: `Class ${c.data.number || ""}: ${c.data.title} (${c === next ? "next" : c.data.status || "Upcoming"})`,
      className: c.data.status === "Completed" ? "done" : c === next ? "next" : "" }, el("i"));
    step.setAttribute("aria-label", step.title);
    if (stepsSeen && done.includes(c) && !stepsSeen.has(c.id) && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      step.firstChild.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 700, easing: "ease-out" });
    }
    return step;
  }));
  stepsSeen = new Set(done.map((c) => c.id));
  const percent = all.length ? Math.round(done.length / all.length * 100) : 0;
  return el("div", { className: "progress-bar" },
    el("div", { className: "row" }, el("h3", { textContent: `${done.length} of ${all.length} classes completed` }), el("span", { textContent: `${percent}%` })),
    bar,
    el("p", { className: "meta", textContent: next ? `Next: class ${next.data.number || ""}, ${next.data.title}${next.data.date ? `, ${showDate(next.data.date)}` : ""}` : all.length ? "All classes completed." : "" }));
}

// Saves a small change made with a button on the page. Returns false if it could not be saved.
async function saveChange(item, changes, button) {
  const before = item.data;
  button.disabled = true;
  item.data = { ...before, ...changes };
  let saved = true;
  try {
    await api("PUT", `/api/items/${item.id}`, { data: item.data });
  } catch (error) {
    item.data = before;
    saved = false;
    toast(error.status === 401 ? "You were signed out. Reload the page to sign in." : error.message);
  }
  render();
  return saved;
}

const markClass = (item, button) => saveChange(item, { status: item.data.status === "Completed" ? "Upcoming" : "Completed" }, button);

function starButton(item) {
  const on = Boolean(item.data.star);
  const button = el("button", { className: `plain star${on ? " on" : ""}`, textContent: on ? "★" : "☆", title: on ? "Remove star" : "Star: keep on top" });
  button.setAttribute("aria-label", `Star ${item.data.title}`);
  button.setAttribute("aria-pressed", on);
  button.onclick = async () => {
    const y = window.scrollY;
    const list = !on && !item.data.checklist && pageById(item.section).id === "universities" && pageById(item.section).fields.some((f) => f.key === "checklist");
    if (!await saveChange(item, { star: on ? "" : "starred", ...(list ? { checklist: CHECKLIST } : {}) }, button)) return;
    window.scrollTo(0, y); // the entry moves, the page stays where it was
    document.querySelector(`#item-${item.id} .star`)?.focus({ preventScroll: true });
    toast(on ? `Star removed from "${item.data.title}".` : `"${item.data.title}" is now on top${list ? ", with an application checklist" : ""}.`);
  };
  return button;
}

// The progress bar, the climb and the notice board at the top of the workshop section.
function renderWorkshop() {
  const all = classes(), done = all.filter((c) => c.data.status === "Completed").length;
  const art = Voxels.climb(all.map((c) => c.data.status === "Completed"), all.indexOf(nextClass()));
  art.setAttribute("role", "img");
  art.setAttribute("aria-label", `${done} of ${all.length} classes completed`);
  const board = el("div", { className: "prose", innerHTML: markdown(state.workshop_notice || "No notices right now.") });
  for (const box of board.querySelectorAll("input")) box.disabled = true;
  return el("div", { className: "workshop-top" },
    all.length ? progressBar(all) : null,
    el("div", { className: "climb" }, all.length ? art : null),
    el("div", { className: "board" },
      el("div", { className: "row" }, el("h3", { textContent: "Notice board" }),
        el("button", { className: "plain", textContent: "Edit", ariaLabel: "Edit notice board", onclick: () => openEditor("notices") })),
      board));
}

const ranked = (section) => section.id === "universities" || section.id === "groups";
// Classes and photos keep their order by date, so they have no star.
const starrable = (section) => !["workshop", "gallery"].includes(section.id);
function sortItems(section, items) {
  if (section.id === "workshop") return classes().filter((c) => items.includes(c));
  if (section.id === "gallery") return sortPhotos(items);
  if (section.layout === "posts") return items.sort((a, b) => itemDate(b).localeCompare(itemDate(a)) || b.id - a.id);
  if (ranked(section)) {
    return items.sort((a, b) => (Number(a.data.priority) || Infinity) - (Number(b.data.priority) || Infinity) || (a.data.deadline || "9999").localeCompare(b.data.deadline || "9999") || a.data.title.localeCompare(b.data.title));
  }
  if (section.id === "opportunities") { // open ones by deadline, then those without one, then passed ones
    const when = (i) => (!i.data.deadline ? "8" : i.data.deadline < today() ? "9" : "") + (i.data.deadline || "");
    return items.sort((a, b) => when(a).localeCompare(when(b)) || a.data.title.localeCompare(b.data.title));
  }
  if (section.id === "professors") { // follow-ups first
    return items.sort((a, b) => (a.data.followup || "9").localeCompare(b.data.followup || "9") || a.data.title.localeCompare(b.data.title));
  }
  return items.sort((a, b) => a.data.title.localeCompare(b.data.title));
}

// Everything with a date that still needs me: deadlines, follow-ups and the next class.
const FINISHED = ["Applied", "Admitted", "Accepted", "Rejected", "Not for me"];
function upcoming() {
  const rows = [], add = (item, date, what) => rows.push({ item, date, what });
  for (const item of state.items) {
    const { deadline, status, followup } = item.data;
    if (!pageById(item.section)) continue;
    if (deadline >= today() && !FINISHED.includes(status)) add(item, deadline, item.section === "opportunities" ? item.data.group || "Opportunity" : "Application deadline");
    if (item.section === "professors" && followup && !["Replied", "Not now"].includes(status)) add(item, followup, "Follow up by email");
  }
  const next = nextClass();
  if (next?.data.date) add(next, next.data.date, next.data.date < today() ? "Class: mark it completed, or change its date" : "CAIR class");
  // A university and an opportunity that are linked often share one deadline. Show it once.
  return rows.filter(({ item, date }) => !(item.section === "universities" && rows.some((r) => r.item.section === "opportunities" && r.date === date && relatedTo(r.item).includes(item))))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function renderWeek() {
  const rows = upcoming().filter((r) => daysUntil(r.date) <= 75), week = rows.filter((r) => daysUntil(r.date) <= 7);
  const later = rows.slice(week.length, week.length + 6);
  const list = (items) => el("ul", {}, ...items.map(({ item, date, what }) => el("li", { className: daysUntil(date) <= 7 ? "soon" : "" },
    el("strong", { textContent: inDays(date) }),
    el("div", {}, el("a", { href: `#item-${item.id}`, textContent: item.section === "workshop" && item.data.number ? `Class ${item.data.number}: ${item.data.title}` : itemName(item) }),
      el("p", { className: "meta", textContent: `${what} · ${showDate(date)}` })))));
  return el("section", { className: "week" }, el("h2", { textContent: "This week" }),
    week.length ? list(week) : el("p", { className: "meta", textContent: "Nothing due in the next 7 days." }),
    later.length ? el("h3", { textContent: "Coming up" }) : null, later.length ? list(later) : null);
}

// Each menu item is a page. The address is #papers for a page, or #item-12 for one entry on its page.
// Universities and research labs have a country list: #universities shows starred entries and the top 12, #universities/Canada one country.
const linkedItem = () => state.items.find((i) => location.hash === `#item-${i.id}`);
function currentPage() {
  const id = linkedItem()?.section || location.hash.slice(1).split("/")[0];
  return pageById(id) || id === "customize" ? id : "home";
}

const TOP = 12;
const STARRED = "Starred", NO_COUNTRY = "No country";
const countryOf = (item) => item.data.country || NO_COUNTRY;
function placesOf(section) {
  const items = state.items.filter((i) => i.section === section.id);
  if (!ranked(section) || !items.some((i) => i.data.country)) return [];
  const top = items.filter((i) => Number(i.data.priority) > 0 && Number(i.data.priority) <= TOP);
  const first = items.filter((i) => i.data.star || top.includes(i));
  const names = [...new Set(items.map(countryOf))].sort((a, b) => (a === NO_COUNTRY) - (b === NO_COUNTRY) || a.localeCompare(b));
  return [...(first.length ? [{ name: first.length > top.length || !top.length ? `Starred and top ${TOP}` : `Top ${TOP}`, hash: section.id, items: first }] : []),
    ...names.map((name) => ({ name, hash: `${section.id}/${encodeURIComponent(name)}`, items: items.filter((i) => countryOf(i) === name) })),
    { name: "All countries", hash: `${section.id}/All`, items }];
}
function currentPlace(places) {
  const item = linkedItem();
  if (item) return places.find((p) => p.name === countryOf(item));
  return places.find((p) => p.hash === location.hash.slice(1)) || places[0];
}

function showPage() {
  const item = linkedItem();
  if (item && pageById(item.section)) unpick(pageById(item.section), [item]);
  if (item) openIds.add(item.id);
  renderSections();
  window.scrollTo(0, 0);
  if (item) $(`item-${item.id}`)?.scrollIntoView({ block: "center" });
}

function sectionFact(section, items) {
  if (section.id === "workshop") {
    const next = nextClass();
    return `${items.filter((i) => i.data.status === "Completed").length} of ${items.length} completed` + (next?.data.number ? `, class ${next.data.number} is next` : "");
  }
  if (section.id === "papers") return `${items.filter((i) => i.data.status === "Read").length} of ${items.length} read`;
  return items.length ? `${items.length} saved` : "Empty so far";
}

function renderHome() {
  return el("section", { className: "guide" }, ...SECTIONS.map((section) => el("a", { href: "#" + section.id },
    Voxels.emblem(section.name),
    el("div", {}, el("h2", { textContent: section.name }), el("p", { textContent: section.about })),
    el("span", { textContent: sectionFact(section, state.items.filter((i) => i.section === section.id)) }))));
}

function placePicker(places, place) {
  const pick = el("select", { onchange: () => { location.hash = pick.value; } },
    ...places.map((p) => el("option", { value: p.hash, textContent: `${p.name} (${p.items.length})`, selected: p === place })));
  return el("label", { className: "place" }, "Country", pick);
}

// Pages that can be narrowed down with two lists, which work alone or together. The second list follows the first.
const PICKERS = {
  professors: [["country", "Country", "All countries"], ["host", "University", "All universities"]],
  opportunities: [["host", "University", "All universities"], ["group", "Program", "All programs"]],
};
const picked = { professors: {}, opportunities: {} };
const pickedFrom = (section, items) => items.filter((i) => Object.entries(picked[section.id] || {}).every(([key, value]) => !value || i.data[key] === value));
// Clears the choices when they would hide everything in items.
const unpick = (section, items) => {
  if (section.id === "papers" && !items.some(paperFinder(items))) paperFind = "";
  if (PICKERS[section.id] && !pickedFrom(section, items).length) picked[section.id] = {};
};
function pickerRow(section, all) {
  const only = picked[section.id], [first, second] = PICKERS[section.id];
  const picker = ([key, label, every], items) => {
    const names = [...new Set(items.map((i) => i.data[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const pick = el("select", { id: "only-" + key }, el("option", { value: "", textContent: `${every} (${items.length})` }),
      ...names.map((name) => el("option", { value: name, textContent: `${name} (${items.filter((i) => i.data[key] === name).length})` })));
    pick.value = only[key] || "";
    pick.onchange = () => {
      only[key] = pick.value;
      if (!pickedFrom(section, all).length) only[second[0]] = ""; // the second choice does not exist for the new first one
      renderSections();
      $(pick.id).focus();
    };
    return el("label", { className: "place" }, label, pick);
  };
  return el("div", { className: "pickers" }, picker(first, all), picker(second, all.filter((i) => !only[first[0]] || i.data[first[0]] === only[first[0]])));
}

// Literature review has its own search: words look everywhere in a paper, and #hashtag looks only at its hashtags.
let paperFind = "";
const tagsOf = (item) => splitTags(item.data.tags).map((t) => t.replace(/^#/, "").toLowerCase());
const askedTags = () => paperFind.toLowerCase().split("#").slice(1).map((t) => t.trim()).filter(Boolean);
function paperFinder(papers) {
  const words = paperFind.toLowerCase().split("#")[0].split(/\s+/).filter(Boolean), known = new Set(papers.flatMap(tagsOf));
  const has = (tags, asked) => (known.has(asked) ? tags.includes(asked) : tags.some((t) => t.includes(asked))); // a half-typed hashtag already finds something
  return (item) => {
    const { related, star, ...data } = item.data, text = `${Object.values(data).join(" ")} ${item.pdf || ""}`.toLowerCase();
    return words.every((w) => text.includes(w)) && askedTags().every((t) => has(tagsOf(item), t));
  };
}

// The search box, the hashtags and the list below them. Only the list is drawn again while typing.
let allTags = false;
function paperSearch(papers, drawList) {
  const input = el("input", { id: "find-papers", type: "search", value: paperFind, placeholder: "Search papers or #hashtag", ariaLabel: "Search papers or a hashtag", autocomplete: "off" });
  const counts = new Map(), chips = el("div", { className: "chips" }), results = el("div", { className: "found" });
  for (const tag of papers.flatMap((p) => [...new Set(tagsOf(p))])) counts.set(tag, (counts.get(tag) || 0) + 1);
  const tags = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const find = (text) => { paperFind = input.value = text; draw(); };
  function draw() {
    const asked = askedTags(), few = allTags ? tags : tags.filter(([t], i) => i < 12 || asked.includes(t));
    chips.replaceChildren(...few.map(([tag, count]) => {
      const on = asked.includes(tag);
      return el("button", { className: on ? "chip on" : "chip", ariaPressed: on, textContent: `#${tag} (${count})`, onclick: () => find(on ? "" : "#" + tag) });
    }), tags.length > 12 ? el("button", { className: "plain", textContent: allTags ? "Show fewer" : `All ${tags.length} hashtags`, onclick: () => { allTags = !allTags; draw(); } }) : "");
    const found = papers.filter(paperFinder(papers));
    results.replaceChildren(paperFind.trim() ? el("p", { className: "meta", role: "status" }, `${found.length} of ${papers.length} papers match. `,
      el("button", { className: "plain", textContent: "Show all", onclick: () => find("") })) : "", ...drawList(found));
  }
  input.oninput = () => { paperFind = input.value; draw(); };
  draw();
  return [el("div", { className: "find" }, input, chips), results];
}

function renderSection(section, shown, searching, places = [], place = null) {
  // On its own page the heading sits on the artwork; everything else goes on a solid sheet.
  const head = el("div", { className: "section-head" },
    el(searching ? "h2" : "h1", { textContent: place ? `${section.name}: ${place.name}` : section.name }),
    searching || !section.about ? null : el("p", { textContent: section.about }),
    place ? placePicker(places, place) : null,
    PICKERS[section.id] && !searching && shown.length ? pickerRow(section, shown) : null,
    el("div", { className: "head-actions" },
      section.id === "gallery" ? el("button", { className: "camera", textContent: "Take photo", onclick: () => pickPhotos(true) }) : null,
      section.id === "papers" && !searching ? el("button", { textContent: "Import Excel", onclick: pickSheet }) : null,
      el("button", { textContent: `Add ${section.id === "gallery" ? "photos" : section.one}`, onclick: () => openEditor(section) })));
  const node = el("div", { className: "sheet" }, searching ? head : null);
  if (!searching) shown = pickedFrom(section, shown);
  if (!shown.length) node.append(el("p", { className: "empty", textContent: `Nothing here yet. Add your first ${section.one}.` }));
  if (section.id === "workshop" && !searching) node.append(renderWorkshop());
  const drawList = (items) => groupedList(section, items);
  node.append(...(section.id === "papers" && !searching && shown.length ? paperSearch(shown, drawList) : drawList(shown)));
  return el("section", { id: section.id, className: `${section.id} ${section.layout || ""}` }, searching ? null : head, node);
}

function groupedList(section, shown) {
  const grouped = section.fields.some((f) => f.key === "group") && ({ papers: "No topic", workshop: "Other classes" }[section.id] || "Other");
  const groups = new Map(), nodes = [];
  for (const item of shown) {
    const key = section.id === "gallery" ? photoMonth(item) : starrable(section) && item.data.star ? STARRED : grouped ? item.data.group || grouped : "";
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  for (const [name, items] of section.id === "workshop" || section.id === "gallery" ? groups : [...groups].sort((a, b) => (b[0] === STARRED) - (a[0] === STARRED) || a[0].localeCompare(b[0], undefined, { numeric: true }))) {
    const list = el("div", { className: "items" }, ...items.map((i) => renderItem(section, i)));
    nodes.push(name ? el("div", { className: "topic" }, el("h3", { textContent: name }), list) : list);
  }
  return nodes;
}

// A short fade when another page opens, and a slower one when the site opens or is refreshed. It does not run while typing in the search box or after saving.
let shownPage = "";
function fadeIn(first = false) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const node of [$("sections"), $("top")]) {
    node.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: first ? 700 : 380, easing: "ease-out" });
  }
  if (first) $("menu").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: "ease-out" });
}

// Draws the menu and the current page, or results from every page while searching.
function renderSections() {
  const words = $("search").value.toLowerCase().split(/\s+/).map((w) => w.replace(/^#/, "")).filter(Boolean);
  const searching = words.length > 0;
  const page = searching ? "search" : currentPage();
  const matches = (item) => {
    const { related, star, ...words_in } = item.data;
    const text = (Object.values(words_in).join(" ") + " " + (item.pdf || "")).toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const menuLink = (id, name, count) => {
    const link = el("a", { href: "#" + id }, name, count === undefined ? null : el("span", { textContent: count }));
    if (id === page) link.setAttribute("aria-current", "page");
    return link;
  };
  const menu = [menuLink("home", "Home")], nodes = [];
  let view = page;
  for (const section of SECTIONS) {
    const all = state.items.filter((i) => i.section === section.id);
    const shown = sortItems(section, all.filter(matches));
    // A choice that no longer fits anyone, for example after an edit, is cleared.
    unpick(section, all);
    const places = !searching && page === section.id ? placesOf(section) : [], place = places.length ? currentPlace(places) : null;
    menu.push(menuLink(section.id, section.name, section.id === "workshop" && !searching
      ? `${all.filter((i) => i.data.status === "Completed").length}/${all.length}` : shown.length));
    if (place) view = place.hash;
    if (searching ? shown.length : page === section.id) nodes.push(renderSection(section, place ? shown.filter((i) => place.items.includes(i)) : shown, searching, places, place));
  }
  if (page === "home") nodes.push(renderWeek(), renderHome());
  if (page === "customize") nodes.push(renderCustomize());
  if (!nodes.length) nodes.push(el("p", { className: "empty", textContent: "No matches. Try a different word." }));
  $("nav").replaceChildren(...menu);
  $("sections").replaceChildren(...nodes);
  if (shownPage && shownPage !== view && !searching && shownPage !== "search") fadeIn();
  shownPage = view;
  $("top").hidden = page !== "home";
  document.body.classList.toggle("inner", page !== "home");
  const current = SECTIONS.find((s) => s.id === page);
  const name = page === "customize" ? "Customize" : current?.name;
  document.title = name ? `${name} | ${state.title}` : state.title;
}

function render() {
  for (const node of document.querySelectorAll(".page-name")) node.textContent = state.title;
  renderHeadline(state.headline);
  $("eyebrow").textContent = state.eyebrow;
  $("intro").textContent = state.intro;
  const target = { 1: pageById(state.button1_page), 2: pageById(state.button2_page), menu: pageById(state.menu_page) };
  $("button1").hidden = !target[1] || !state.button1_label;
  $("button1").textContent = state.button1_label;
  $("button1").href = "#" + state.button1_page;
  $("button2").hidden = !target[2] || !state.button2_label;
  $("button2").textContent = state.button2_label;
  $("button2").onclick = () => openEditor(target[2]);
  $("menu-add").hidden = !target.menu;
  $("menu-add").textContent = `Add ${target.menu?.one}`;
  $("menu-add").onclick = () => openEditor(target.menu);
  const papers = state.items.filter((i) => i.section === "papers" && pageById("papers"));
  const count = (s) => papers.filter((p) => p.data.status === s).length;
  const stack = papers.length ? el("div", { className: "stack" }) : "";
  const order = ["Read", "Reading"];
  const rank = (p) => (order.indexOf(p.data.status) + 1) || 3;
  for (const paper of [...papers].sort((a, b) => rank(a) - rank(b)).slice(0, 60)) {
    const link = el("a", { href: `#item-${paper.id}`, title: `${paper.data.title} (${paper.data.status || "To read"})` },
      Voxels.block(paperColor(paper.data.status), 12));
    link.setAttribute("aria-label", paper.data.title);
    stack.append(link);
  }
  const lines = papers.length ? [`${count("Read")} of ${papers.length} papers read` + (count("Reading") ? `, ${count("Reading")} in progress` : "")] : [];
  $("progress").replaceChildren(stack, ...lines.map((text) => el("p", { textContent: text })));
  $("progress").hidden = !papers.length;
  renderSections();
}

// Words between *asterisks* in the headline are shown in blue.
function renderHeadline(text) {
  $("headline").replaceChildren(...text.split(/\*([^*]+)\*/).map((part, i) => (i % 2 ? el("em", { textContent: part }) : part)));
}

async function load() {
  try {
    state = await api("GET", "/api/items");
    readPages(state.pages);
    const firstView = $("app").hidden;
    if (firstView && nextClass()) openIds.add(nextClass().id); // show what to prepare
    $("login").hidden = true;
    $("app").hidden = false;
    render();
    if (firstView) { showPage(); fadeIn(true); }
  } catch (error) {
    $("app").hidden = true;
    document.body.classList.remove("inner");
    $("login").hidden = false;
    $("login").querySelector(".error").textContent = error.status === 401 ? "" : error.message;
    $("email").focus();
  }
}

function toast(message, action, run) {
  const box = $("toast");
  box.replaceChildren(message);
  if (action) box.append(el("button", { textContent: action, onclick: () => { box.hidden = true; run(); } }));
  box.append(el("button", { className: "cross", ariaLabel: "Dismiss", textContent: "✕", onclick: () => { box.hidden = true; } }));
  box.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { box.hidden = true; }, action ? 10000 : 5000);
}

// ---------- photos ----------

// Shrinks a photo on this device and re-saves it as JPEG, which also drops its location data.
async function shrinkPhoto(file, shape = null, size = 2000) { // shape: width divided by height, to crop to
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(`"${file.name}" can't be opened here. Save it as a JPEG or PNG and try again.`);
  }
  const width = shape ? Math.min(bitmap.width, bitmap.height * shape) : bitmap.width;
  const height = shape ? width / shape : bitmap.height;
  const scale = Math.min(1, size / Math.max(width, height));
  const canvas = el("canvas", { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // behind transparent images
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, (bitmap.width - width) / 2, (bitmap.height - height) / 2, width, height, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error(`"${file.name}" could not be prepared. Try another photo.`);
  return { blob, canvas };
}

// On the phone website a photo comes from the private repository, so it has no address of its own.
function photoInto(image, id, preview = false) {
  if (window.phoneApi) phonePhoto(image, id, preview);
  else image.src = `/photo/${id}${preview ? "/preview" : ""}`;
  return image;
}

function downloadPhoto(id, name) {
  return el("a", { className: "button", href: `/photo/${id}`, download: `${name}.jpg`, textContent: "Download", onclick: (event) => {
    event.stopPropagation(); // a click anywhere else closes the photo
    if (window.phoneApi) { event.preventDefault(); phoneDownload("photo", id, `${name}.jpg`); }
  } });
}

function photoStrip(item) {
  return el("div", { className: "photos" }, ...item.photos.map((id, i) => {
    const image = photoInto(el("img", { alt: `Photo ${i + 1} of ${item.data.title}`, loading: "lazy" }), id);
    return el("button", { onclick: () => {
      const full = $("viewer").querySelector("img");
      $("viewer-info").replaceChildren(el("span"), downloadPhoto(id, `${item.data.title} ${i + 1}`));
      photoInto(full, id);
      full.alt = image.alt;
      $("viewer").showModal();
    } }, image);
  }));
}

// The photo part of the form: saved photos can be removed, new ones wait for Save.
function photoField(item) {
  const list = el("div", { className: "photos" });
  const note = el("small");
  const draw = () => {
    list.replaceChildren();
    for (const id of item?.photos || []) {
      const gone = editing.removed.has(id);
      list.append(el("div", { className: gone ? "gone" : "" }, photoInto(el("img", { alt: "Saved photo" }), id),
        el("button", { type: "button", className: "plain", textContent: gone ? "Keep" : "Remove", onclick: () => {
          editing.removed[gone ? "delete" : "add"](id);
          editing.dirty = true;
          draw();
        } })));
    }
    for (const photo of editing.photos) {
      list.append(el("div", {}, photo.canvas, el("button", { type: "button", className: "plain", textContent: "Remove", onclick: () => {
        editing.photos.splice(editing.photos.indexOf(photo), 1);
        draw();
      } })));
    }
  };
  const input = el("input", { id: "f-photos", type: "file", accept: "image/*", multiple: true });
  input.onchange = async () => {
    const target = editing, files = [...input.files];
    input.value = "";
    editorError("");
    $("save").disabled = true;
    for (const [i, file] of files.entries()) {
      note.textContent = `Preparing photo ${i + 1} of ${files.length}…`;
      try { target.photos.push(await shrinkPhoto(file)); } catch (error) { editorError(error.message); }
    }
    $("save").disabled = false;
    note.textContent = "";
    if (editing === target) draw();
  };
  draw();
  return el("div", { className: "field" }, el("label", { htmlFor: "f-photos", textContent: "Photos" }), input, note, list);
}

// ---------- editor ----------

const editorError = (text) => { $("editor").querySelector(".error").textContent = text; };

function buildField(field, value) {
  const id = "f-" + field.key;
  if (field.type === "refs") return el("div", { className: "field" }, el("label", { htmlFor: id, textContent: field.label }), refsInput(field, id, value));
  let input;
  if (field.options) {
    const options = field.options.map((o) => (Array.isArray(o) ? o : [o, o]));
    if (value && !options.some(([v]) => v === value)) options.push([value, value]); // a choice that was renamed or removed
    input = el("select", { id }, el("option", { value: "", textContent: field.empty || "Not set" }),
      ...options.map(([v, text]) => el("option", { value: v, textContent: text })));
  } else if (field.type === "textarea" || field.type === "links") {
    input = el("textarea", { id, className: field.big ? "long" : "", placeholder: field.hint || "" });
  } else {
    input = el("input", { id, type: field.type || "text", placeholder: field.hint || "" });
  }
  input.value = value || "";
  input.dataset.key = field.key;
  const label = el("label", { htmlFor: id, textContent: field.label });
  return el("div", { className: field.half ? "field half" : "field" }, label, input);
}

function openEditor(section, item = null) {
  if (section.id === "gallery" && !item) return pickPhotos();
  const pageChoices = SECTIONS.map((s) => [s.id, s.name]);
  const settings = ["settings", "notices", "topics"].includes(section);
  const fields = section === "topics" ? [{ ...long("topics", "One category per line, then a colon and the words to look for", "LLM: language model, transformer"), big: true }] : section === "notices" ? [{ ...long("workshop_notice", "Notices", "- one notice per line"), big: true }] : settings ? [title("Page name"),
    { key: "eyebrow", label: "Small line above the headline" },
    { key: "headline", label: "Headline", hint: "Put *asterisks* around the words to show in blue" },
    { key: "intro", label: "Introduction" },
    { ...half("button1_label", "Blue button text") }, { ...half("button1_page", "Opens this page"), options: pageChoices, empty: "Hide button" },
    { ...half("button2_label", "Second button text") }, { ...half("button2_page", "Adds an entry to"), options: pageChoices, empty: "Hide button" },
    { key: "menu_page", label: "Add button in the menu adds an entry to", options: pageChoices, empty: "Hide button" }] : section.fields;
  const values = settings ? state : item ? item.data : section.layout === "posts" ? { date: today() } : section.defaults || {};
  editing = { section, item, settings, dirty: false, photos: [], removed: new Set() };
  $("editor-title").textContent = section === "topics" ? "Paper categories" : section === "notices" ? "Edit notice board" : settings ? "Edit home page" : `${item ? "Edit" : "Add"} ${section.one}`;
  $("fields").replaceChildren(...fields.map((f) => buildField(f, values[f.key])));
  if (section.id === "gallery" && item.photos[0]) $("fields").prepend(photoInto(el("img", { className: "editing-photo", alt: "" }), item.photos[0], true));
  if (section.pdf) {
    $("fields").append(el("div", { className: "field" },
      el("label", { htmlFor: "f-pdf", textContent: item?.pdf ? "Replace PDF" : "PDF" }),
      el("input", { id: "f-pdf", type: "file", accept: "application/pdf,.pdf" }),
      item?.pdf ? el("small", { textContent: `Current file: ${item.pdf}` }) : null,
      item?.pdf ? el("label", { className: "tick" }, el("input", { id: "f-drop-pdf", type: "checkbox" }), "Remove this PDF") : null));
  }
  if (section.photos) $("fields").append(photoField(item));
  editorError("");
  $("delete").hidden = !item;
  $("editor").showModal();
  $("fields").querySelector("input, textarea").focus();
}

async function save(event) {
  event.preventDefault();
  if (editing.submit) return editing.submit();
  const { section, settings } = editing;
  // Start from what is stored, so text from boxes that were removed from the form is not lost.
  const data = settings ? {} : { ...editing.item?.data };
  for (const input of $("fields").querySelectorAll("[data-key]")) data[input.dataset.key] = input.value.trim();
  for (const field of settings ? [] : section.fields) {
    if (field.type === "url" && data[field.key] && !/^https?:\/\//i.test(data[field.key])) data[field.key] = "https://" + data[field.key];
  }
  if (section.id === "papers") completePaper(data, !editing.item);
  const file = $("f-pdf")?.files[0];
  if (file && file.size > 95 * 1024 * 1024) return editorError("That PDF is over 95 MB. Choose a smaller file.");
  $("save").disabled = true;
  $("save").textContent = "Saving…";
  editorError("");
  try {
    if (settings) {
      const { items, pages, emails, backup, publish, phone, online, ...current } = state;
      await api("PUT", "/api/settings", { ...current, ...data });
    }
    else {
      // Keep the created entry, so a retry after a failed upload updates it instead of adding a copy.
      editing.item = editing.item
        ? await api("PUT", `/api/items/${editing.item.id}`, { data })
        : await api("POST", "/api/items", { section: section.id, data });
      if (!file && $("f-drop-pdf")?.checked) await api("DELETE", `/api/items/${editing.item.id}/pdf`);
      if (file) await api("PUT", `/api/items/${editing.item.id}/pdf`, file, { "X-Filename": encodeURIComponent(file.name) });
      for (const id of [...editing.removed]) {
        await api("DELETE", `/api/photos/${id}`).catch((error) => { if (error.status !== 404) throw error; });
        editing.removed.delete(id);
      }
      for (let n = 1, total = editing.photos.length; editing.photos.length; n++) {
        $("save").textContent = `Uploading photo ${n} of ${total}…`;
        await api("POST", `/api/items/${editing.item.id}/photos`, editing.photos[0].blob);
        editing.photos.shift(); // a retry only sends what is left
      }
    }
    $("editor").close();
    unpick(section, [{ data }]);
    await load();
    if (!settings && !$("search").value) { // show where it went
      const places = placesOf(section), mine = places.find((p) => p.name === countryOf({ data }));
      if (currentPage() !== section.id) location.hash = mine?.hash || section.id;
      else if (mine && !currentPlace(places).items.some((i) => i.data.title === data.title)) location.hash = mine.hash;
    }
    toast("Saved.");
  } catch (error) {
    editorError(error.status === 401 ? "You were signed out. Sign in from another tab, then save again here." : error.message);
  } finally {
    $("save").disabled = false;
    $("save").textContent = "Save";
  }
}

async function remove() {
  const { item } = editing;
  try {
    await api("DELETE", `/api/items/${item.id}`);
    $("editor").close();
    await load();
    toast(`Deleted "${itemName(item)}".`, "Undo", async () => {
      try { await api("POST", `/api/items/${item.id}/restore`); await load(); } catch (error) { toast(error.message); }
    });
  } catch (error) { editorError(error.message); }
}

function closeEditor() {
  if (editing.dirty && !confirm("Discard your changes?")) return;
  $("editor").close();
  load(); // a failed upload may already have saved the entry
}

// ---------- events ----------

$("login").querySelector("form").onsubmit = async (event) => {
  event.preventDefault();
  const button = $("login").querySelector("button");
  button.disabled = true;
  try {
    await api("POST", "/api/login", { email: $("email").value, password: $("password").value });
    $("password").value = "";
    await load();
  } catch (error) {
    $("login").querySelector(".error").textContent = error.message;
  } finally { button.disabled = false; }
};
$("logout").onclick = async () => {
  try { await api("POST", "/api/logout"); location.reload(); } catch (error) { toast(error.message); }
};
$("search").oninput = renderSections;
$("editor").querySelector("form").onsubmit = save;
$("editor").oninput = () => { editing.dirty = true; };
$("editor").addEventListener("cancel", (event) => {
  if (event.target !== $("editor")) return; // the file picker also fires "cancel"
  event.preventDefault();
  closeEditor();
});
$("editor").addEventListener("close", () => { $("save").textContent = "Save"; $("save").disabled = false; });
$("viewer").onclick = () => $("viewer").close();
$("cancel").onclick = $("close-editor").onclick = closeEditor;
$("delete").onclick = remove;

// The left menu: remembered on wide screens, an overlay on narrow ones.
const narrow = matchMedia("(max-width: 900px)");
function setMenu(open, remember = false) {
  document.body.classList.toggle("menu-open", open);
  if (remember && !narrow.matches) localStorage.setItem("menu", open ? "open" : "hidden");
}
const resetMenu = () => setMenu(!narrow.matches && localStorage.getItem("menu") !== "hidden");
narrow.onchange = resetMenu;
resetMenu();
$("show-menu").onclick = () => { setMenu(true, true); $("hide-menu").focus(); };
$("hide-menu").onclick = () => { setMenu(false, true); $("show-menu").focus(); };
$("shade").onclick = () => setMenu(false);
$("nav").onclick = (event) => { if (narrow.matches && event.target.closest("a")) setMenu(false); };
$("search").onkeydown = (event) => { if (event.key === "Enter" && narrow.matches) setMenu(false); };
addEventListener("hashchange", () => {
  if ($("app").hidden) return;
  $("search").value = "";
  if (narrow.matches) setMenu(false);
  showPage();
});
addEventListener("keydown", (event) => {
  if (event.key === "/" && !$("app").hidden && !$("editor").open && !$("viewer").open && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
    event.preventDefault();
    setMenu(true);
    $("search").focus();
  }
});
addEventListener("DOMContentLoaded", load);
