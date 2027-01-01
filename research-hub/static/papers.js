"use strict";
// Papers from an Excel sheet or BibTeX: read, sort into categories, check the list, then save.

// ---------- categories ----------

const topicRules = () => (state.topics || "").split("\n").map((line) => {
  const at = line.indexOf(":");
  return at < 1 ? null : { name: line.slice(0, at).trim(), words: line.slice(at + 1).toLowerCase().split(",").map((w) => w.trim()).filter(Boolean) };
}).filter(Boolean);

// Words match from their start, so "agent" also finds "agentic". Very short ones (LLM, RAG) must match whole.
function mentions(text, word) {
  const safe = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[\s-]+/g, "[\\s-]+");
  return new RegExp(`(^|[^a-z0-9])${safe}${word.length <= 4 ? "s?(?![a-z0-9])" : ""}`).test(text);
}

function suggestTopic(title, extra = "") {
  const main = title.toLowerCase(), more = extra.toLowerCase();
  let best = { name: "", score: 0 };
  for (const { name, words } of topicRules()) {
    const score = words.reduce((sum, w) => sum + (mentions(main, w) ? 3 : mentions(more, w) ? 1 : 0), 0);
    if (score > best.score) best = { name, score };
  }
  return best.name;
}

// ---------- BibTeX ----------

const ACCENTS = { '"': "\u0308", "'": "\u0301", "`": "\u0300", "^": "\u0302", "~": "\u0303", "=": "\u0304", ".": "\u0307",
  c: "\u0327", v: "\u030c", u: "\u0306", H: "\u030b" };
const LETTERS = { ss: "ß", o: "ø", O: "Ø", l: "ł", L: "Ł", ae: "æ", AE: "Æ", aa: "å", AA: "Å", i: "i" };
const plainTex = (text) => text
  .replace(/\\(["'`^~=.]|[cvuH](?![a-zA-Z]))\s*\{?\\?([a-zA-Z])\}?/g, (_, mark, letter) => letter + ACCENTS[mark])
  .replace(/\\(ss|ae|AE|aa|AA|o|O|l|L|i)(?![a-zA-Z])\s?/g, (_, name) => LETTERS[name])
  .replace(/\\([&%$#_])/g, "$1").replace(/[{}]/g, "").replace(/~/g, " ").replace(/--+/g, "–")
  .normalize("NFC").replace(/\s+/g, " ").trim();

// Reads the first entry: @type{key, name = {value}, name = "value", name = 2017}
function parseBibtex(source) {
  const start = (source || "").match(/@(?!comment|string|preamble)\w+\s*[{(]\s*[^,=\s]*\s*,/i);
  if (!start) return null;
  const fields = {};
  let at = start.index + start[0].length;
  for (;;) {
    const name = source.slice(at).match(/^[\s,]*([\w-]+)\s*=\s*/);
    if (!name) break;
    at += name[0].length;
    const from = at, open = source[at];
    if (open === "{" || open === '"') {
      let depth = 0;
      for (at++; at < source.length; at++) {
        const char = source[at];
        if (char === "\\") { at++; continue; }
        if (depth === 0 && char === (open === "{" ? "}" : '"')) break;
        depth += char === "{" ? 1 : char === "}" ? -1 : 0;
      }
      fields[name[1].toLowerCase()] = plainTex(source.slice(from + 1, at));
      at++;
    } else {
      const bare = source.slice(at).match(/^[^,}\s]*/)[0];
      fields[name[1].toLowerCase()] = bare;
      at += bare.length;
    }
  }
  return fields;
}

function shortAuthors(text) {
  const people = text.split(/\s+and\s+/i).map((p) => (p.includes(",") ? p.split(",")[0] : p.split(" ").pop()).trim()).filter(Boolean);
  if (people.length > 2 || people.at(-1)?.toLowerCase() === "others") return `${people[0]} et al.`;
  return people.join(" and ");
}

// A usable web address from a link, DOI or arXiv number, or "" when there is none.
function webAddress(text) {
  const value = (text || "").trim();
  if (/^https?:\/\/[^\s]+$/i.test(value)) return value;
  const doi = value.match(/^(?:doi:\s*)?(10\.\d{4,9}\/\S+)$/i), arxiv = value.match(/^(?:arxiv:\s*)?(\d{4}\.\d{4,5}(?:v\d+)?)$/i);
  if (doi) return "https://doi.org/" + doi[1];
  if (arxiv) return "https://arxiv.org/abs/" + arxiv[1];
  return /^(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?$/i.test(value) ? "https://" + value : "";
}

// Fills empty boxes from the BibTeX and, for a new paper without a topic, suggests one.
function completePaper(data, isNew) {
  const bib = parseBibtex(data.bibtex) || {};
  const found = { title: bib.title, authors: bib.author && shortAuthors(bib.author), year: bib.year || bib.date?.slice(0, 4),
    venue: bib.journal || bib.booktitle || bib.journaltitle || bib.publisher,
    url: webAddress(bib.url) || webAddress(bib.doi) || webAddress(bib.eprint) };
  for (const [key, value] of Object.entries(found)) if (!data[key] && value) data[key] = value;
  if (isNew && !data.group && data.title) data.group = suggestTopic(data.title, [bib.keywords, bib.abstract].join(" "));
  return data;
}

function bibtexBlock(text) {
  const copy = el("button", { className: "plain", textContent: "Copy", onclick: async () => {
    try { await navigator.clipboard.writeText(text); toast("BibTeX copied."); } catch { toast("Could not copy. Select the text instead."); }
  } });
  copy.setAttribute("aria-label", "Copy BibTeX");
  return el("div", { className: "bibtex" }, el("div", { className: "row" }, el("h4", { textContent: "BibTeX" }), copy), el("pre", {}, el("code", { textContent: text })));
}

// ---------- Excel ----------

const COLUMNS = {
  bibtex: /bib|citation|^cite$/, url: /link|url|doi|website/, authors: /author/, year: /^(year|date|published|publicationyear)$/,
  venue: /venue|journal|conference|publisher/, group: /category|topic|section|group|^field$|^area$/,
  tags: /^(tags?|keywords?)$/, notes: /^(notes?|comments?|remarks?)$/, title: /title|^name$|paper|article/,
};

// Finds the heading row. Without one, the columns are recognised by what is in them.
function findColumns(rows) {
  for (const [i, row] of rows.slice(0, 15).entries()) {
    const columns = {};
    row.forEach(([text], c) => {
      const word = text.toLowerCase().replace(/[^a-z]/g, "");
      if (!word || text.length > 40 || /^https?:|^@/i.test(text)) return;
      const key = Object.keys(COLUMNS).find((k) => COLUMNS[k].test(word));
      if (key && columns[key] === undefined) columns[key] = c;
    });
    const count = Object.keys(columns).length;
    if (count > 1 || (count === 1 && row.filter(([t]) => t).length === 1)) return { columns, first: i + 1 };
  }
  const columns = {}, width = Math.max(0, ...rows.map((r) => r.length));
  let longest = 0;
  for (let c = 0; c < width; c++) {
    const texts = rows.map((r) => r[c]?.[0] || "").filter(Boolean);
    const share = (test) => texts.length && texts.filter((t) => test.test(t)).length / texts.length > 0.5;
    const length = texts.reduce((sum, t) => sum + t.length, 0) / (texts.length || 1);
    if (share(/^\s*@\w+\s*\{/)) columns.bibtex ??= c;
    else if (share(/^(https?:\/\/|www\.|10\.\d{4})/i)) columns.url ??= c;
    else if (length > longest && length > 8) { columns.title = c; longest = length; }
  }
  return { columns, first: 0 };
}

const sameTitle = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function papersFromSheets(sheets) {
  const papers = [], known = new Set(), have = state.items.filter((i) => i.section === "papers");
  for (const item of have) known.add(sameTitle(item.data.title)).add(item.data.url || "-");
  let skipped = 0;
  for (const rows of sheets) {
    const { columns, first } = findColumns(rows);
    for (const row of rows.slice(first)) {
      if (!row.some(([text]) => text)) continue;
      const data = {}, cell = (key) => row[columns[key]] || ["", ""];
      for (const key of Object.keys(columns)) data[key] = key === "bibtex" ? cell(key)[0] : cell(key)[0].replace(/\s+/g, " ");
      const typed = data.url || "";
      data.url = webAddress(cell("url")[1]) || webAddress(typed) || webAddress(cell("title")[1]);
      if (data.year) data.year = (data.year.match(/\b(19|20)\d\d\b/) || [data.year.slice(0, 10)])[0];
      completePaper(data, true);
      if (!data.title) { skipped++; continue; }
      data.title = data.title.slice(0, 500);
      const repeat = known.has(sameTitle(data.title)) || (data.url && known.has(data.url));
      known.add(sameTitle(data.title)).add(data.url || "-");
      papers.push({ data: { ...data, status: "To read" }, repeat, badLink: typed && !data.url, keep: !repeat });
    }
  }
  return { papers, skipped };
}

function pickSheet() {
  const input = el("input", { type: "file", accept: ".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" });
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast("That file is over 10 MB. Split it into smaller ones.");
    toast("Reading your sheet…");
    try {
      const { papers, skipped } = papersFromSheets((await api("POST", "/api/papers/read", file)).sheets);
      if (!papers.length) return toast("No papers found. The sheet needs a column called Title, or a BibTeX column.");
      $("toast").hidden = true;
      reviewPapers(papers, skipped);
    } catch (error) { toast(error.message); }
  };
  input.click();
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Nothing is saved until this list is confirmed.
function reviewPapers(papers, skipped) {
  const names = new Set([...topicRules().map((r) => r.name), ...state.items.filter((i) => i.section === "papers").map((i) => i.data.group),
    ...papers.map((p) => p.data.group)].filter(Boolean));
  const list = el("ul", { className: "review" }), summary = el("p", { className: "meta" });
  const count = () => {
    const kept = papers.filter((p) => p.keep), open = kept.filter((p) => !p.data.group).length, repeats = papers.filter((p) => p.repeat).length;
    summary.textContent = [`${kept.length} of ${plural(papers.length, "paper")} selected`, open && `${open} without a category`,
      repeats && `${repeats} already in your list`, skipped && `${plural(skipped, "row")} without a title left out`].filter(Boolean).join(" · ");
    $("save").textContent = `Add ${plural(kept.length, "paper")}`;
    $("save").disabled = !kept.length;
  };
  const draw = () => {
    list.replaceChildren(...papers.map((paper) => {
      const { data } = paper;
      const tick = el("input", { type: "checkbox", checked: paper.keep, onchange: () => { paper.keep = tick.checked; count(); } });
      tick.setAttribute("aria-label", `Add ${data.title}`);
      const choose = el("select", { className: data.group ? "" : "missing" }, el("option", { value: "", textContent: "No category" }),
        ...[...names].map((n) => el("option", { value: n, textContent: n })), el("option", { value: "+", textContent: "New category…" }));
      choose.value = data.group || "";
      choose.setAttribute("aria-label", `Category of ${data.title}`);
      choose.onchange = () => {
        if (choose.value === "+") {
          const name = (prompt("Name of the new category") || "").trim();
          if (name) { names.add(name); data.group = name; }
          draw();
        } else {
          data.group = choose.value;
          choose.className = data.group ? "" : "missing";
        }
        count();
      };
      const notes = [data.authors, data.year, paper.repeat && "Already in your list", !data.url && (paper.badLink ? "Link not readable" : "No link"), data.bibtex && "BibTeX"];
      return el("li", {}, tick, el("div", {}, data.url ? external(data.url, data.title) : el("strong", { textContent: data.title }),
        el("small", { textContent: notes.filter(Boolean).join(" · ") })), choose);
    }));
  };
  papers.sort((a, b) => a.repeat - b.repeat || Boolean(a.data.group) - Boolean(b.data.group)); // what needs a look comes first
  editing = { dirty: true, photos: [], removed: new Set(), submit: async () => {
    editorError("");
    $("save").disabled = true;
    try {
      const { ids } = await api("POST", "/api/papers/import", { items: papers.filter((p) => p.keep).map((p) => p.data) });
      $("save").textContent = "Save";
      $("editor").close();
      await load();
      toast(`${plural(ids.length, "paper")} added.`, "Undo", async () => {
        try { for (const id of ids) await api("DELETE", `/api/items/${id}`); } catch (error) { toast(error.message); }
        await load();
      });
    } catch (error) {
      editorError(error.status === 401 ? "You were signed out. Sign in from another tab, then try again here." : error.message);
    } finally { $("save").disabled = false; }
  } };
  $("editor-title").textContent = "Check your papers";
  $("fields").replaceChildren(el("div", { className: "field" }, el("small", { textContent: "The categories are suggestions. Change any that are wrong, then add them." }), summary, list));
  editorError("");
  $("delete").hidden = true;
  draw();
  count();
  $("editor").showModal();
}
