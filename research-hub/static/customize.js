"use strict";
// The Customize page: change the home text, background, pages and form boxes, and bring back deleted things.

const BOX_TYPES = [["text", "Short text"], ["textarea", "Long text"], ["options", "Choices"], ["date", "Date"],
  ["number", "Number"], ["url", "Link"], ["links", "Several links"], ["tags", "Tags"], ["group", "Heading that groups entries"]];
const FIXED_LOOK = ["workshop", "universities", "papers", "gallery"]; // these pages have their own layout
const STATUS_NOTE = { workshop: "Completed", papers: "Read and Reading" };
const newKey = (start) => start + Math.random().toString(36).slice(2, 10);
const small = (text, label, onclick, disabled = false) => {
  const button = el("button", { type: "button", className: "plain", textContent: text, onclick, disabled });
  button.setAttribute("aria-label", label);
  return button;
};

// Runs a change, reloads the page data and reports problems in a toast.
async function change(work, message, undo) {
  try {
    await work();
    await load();
    if (message) toast(message, undo && "Undo", undo);
  } catch (error) { toast(error.message); }
}

// Removed boxes are stored as hidden ones, so they can come back with what was written in them.
const savePages = (pages) => api("PUT", "/api/pages", {
  pages: pages.map(({ removed = [], ...p }) => ({ ...p, fields: [...p.fields, ...removed.map((f) => ({ ...f, hidden: true }))] })),
});
const patchPage = (id, patch) => savePages(ALL_PAGES.map((p) => (p.id === id ? { ...p, ...patch } : p)));

function movePage(id, step) {
  const pages = [...SECTIONS], from = pages.findIndex((p) => p.id === id);
  pages.splice(from + step, 0, pages.splice(from, 1)[0]);
  return savePages([...pages, ...ALL_PAGES.filter((p) => p.deleted)]);
}

function panel(name, text, button, ...content) {
  return el("div", { className: "panel" },
    el("div", { className: "panel-head" }, el("div", {}, el("h2", { textContent: name }), el("p", { textContent: text })), button), ...content);
}

const line = (name, text, ...buttons) => el("li", {},
  el("div", {}, el("strong", { textContent: name }), text ? el("p", { textContent: text }) : null), el("div", { className: "line-actions" }, ...buttons));

function backgroundPanel() {
  const input = el("input", { id: "background", type: "file", accept: "image/*" });
  input.onchange = () => {
    const file = input.files[0];
    input.value = "";
    if (file) change(async () => {
      toast("Preparing your picture…");
      await api("PUT", "/api/background", (await shrinkPhoto(file, 1672 / 829)).blob);
      location.reload(); // fetch the new picture
    });
  };
  return panel("Background picture", "A wide picture works best, with empty space on the left for the headline.",
    state.own_background ? el("button", { textContent: "Use the original", onclick: () => change(async () => {
      await api("DELETE", "/api/background");
      location.reload();
    }) }) : null,
    el("label", { htmlFor: "background", textContent: "Choose a picture" }), input);
}

function emailPanel() {
  const input = el("textarea", { id: "emails", value: state.emails.join("\n") });
  return panel("Who can sign in", "One email per line. They all use the same password.",
    el("button", { textContent: "Save emails", onclick: () => change(() => api("PUT", "/api/emails", { emails: input.value }),
      "Emails saved. Other devices have been signed out.") }),
    el("label", { htmlFor: "emails", textContent: "Email addresses" }), input);
}

function backupPanel() {
  const { last, folder } = state.backup;
  return panel("Backup", `A copy is saved every week in ${folder}. The last 8 are kept.`, null,
    el("p", { textContent: last ? `Last backup: ${showDate(last)}.` : "No backup yet. The first one is made within an hour." }),
    el("p", { className: "meta", textContent: "It is on the same disk as the hub, so also copy that folder to a USB drive or private cloud folder sometimes." }));
}

function publishPanel() {
  const { possible, on, last, problem } = state.publish;
  if (!possible) return "";
  return panel("Automatic GitHub update", on ? "On. Changes are sent a few minutes after you save them." : "Off. Nothing is sent to GitHub.",
    el("button", { textContent: on ? "Turn off" : "Turn on", onclick: () => change(() => api("PUT", "/api/publish", { on: !on }), on ? "Automatic update is off." : "Automatic update is on.") }),
    el("p", { textContent: "Sent, and visible to everyone: class progress, and the names, links and basic facts of papers, labs and universities." }),
    el("p", { textContent: "Never in the public project: photos, PDFs, notes, thoughts, professors, opportunities, application status, stars, priorities and your emails. Add the tag private to keep a paper or lab out." }),
    last ? el("p", { className: "meta", textContent: `Last sent: ${new Date(last * 1000).toLocaleString()}.` }) : null,
    problem ? el("p", { className: "error", textContent: problem }) : null);
}

function phonePanel() {
  if (state.online) return panel("This device", "You stay signed in here for 90 days.",
    el("button", { textContent: "Forget this device", onclick: () => { forgetDevice(); location.reload(); } }),
    el("p", { textContent: "This removes the access key from this device. To use a new password, forget the device and sign in again with the key." }));
  const { repo, on, last, problem } = state.phone;
  const repoBox = el("input", { id: "phone-repo", value: repo, placeholder: "name/repository", autocomplete: "off" });
  const keyBox = el("input", { id: "phone-key", type: "password", autocomplete: "off" });
  return panel("Phone website", on ? "On. The same entries open on your phone, also when this computer is off." : "Off. Connect a private GitHub repository to use the hub on your phone.",
    on ? el("button", { textContent: "Turn off", onclick: () => change(() => api("DELETE", "/api/phone"), "Phone website is off. What is already on GitHub stays there.") })
      : el("button", { textContent: "Connect", onclick: () => change(() => api("PUT", "/api/phone", { repo: repoBox.value, key: keyBox.value }), "Connected. Your entries are on GitHub now.") }),
    el("p", { textContent: "Sent to your private repository, which only you can open: your entries, pages, photos and PDFs. Emails and passwords stay on this computer." }),
    on ? el("p", { className: "meta", textContent: `Repository: ${repo}.` + (last ? ` Last matched: ${new Date(last * 1000).toLocaleString()}.` : "") })
      : el("div", {}, el("label", { htmlFor: "phone-repo", textContent: "Private repository" }), repoBox, el("label", { htmlFor: "phone-key", textContent: "GitHub access key" }), keyBox),
    problem ? el("p", { className: "error", textContent: problem }) : null);
}

function renderCustomize() {
  const pages = el("ul", { className: "lines" }, ...SECTIONS.map((p, i) => line(p.name, p.about,
    small("Up", `Move ${p.name} up`, () => change(() => movePage(p.id, -1)), i === 0),
    small("Down", `Move ${p.name} down`, () => change(() => movePage(p.id, 1)), i === SECTIONS.length - 1),
    small("Edit", `Edit ${p.name}`, () => openPageEditor(p)),
    small("Delete", `Delete ${p.name}`, () => change(() => patchPage(p.id, { deleted: true }),
      `Deleted the page "${p.name}". Everything in it is kept.`, () => change(() => patchPage(p.id, { deleted: false })))))));

  const bin = el("ul", { className: "lines" });
  const binPanel = panel("Deleted", "Bring back anything you deleted.", null, bin);
  api("GET", "/api/deleted").then(({ items }) => {
    for (const p of ALL_PAGES.filter((x) => x.deleted)) {
      bin.append(line(p.name, "Page", small("Restore", `Restore ${p.name}`, () => change(() => patchPage(p.id, { deleted: false }), "Page restored."))));
    }
    for (const item of items) {
      const from = ALL_PAGES.find((p) => p.id === item.section)?.name || "Deleted page";
      bin.append(line(itemName(item), from, small("Restore", `Restore ${itemName(item)}`,
        () => change(() => api("POST", `/api/items/${item.id}/restore`), "Entry restored."))));
    }
    if (!bin.children.length) bin.replaceWith(el("p", { className: "empty", textContent: "Nothing has been deleted." }));
  }).catch((error) => bin.replaceWith(el("p", { className: "error", textContent: error.message })));

  return el("section", { id: "customize", className: "customize" },
    el("div", { className: "section-head" }, el("h1", { textContent: "Customize" }),
      el("p", { textContent: "Change pages, forms, words and the picture. Everything saves straight to your hub." })),
    el("div", { className: "sheet" },
      panel("Pages", "Add, rename, reorder or delete pages, and choose the boxes in each form.",
        el("button", { className: "primary", textContent: "Add page", onclick: () => openPageEditor(null) }), pages),
      panel("Home page", "The name, headline, introduction and buttons.",
        el("button", { textContent: "Edit home page", onclick: () => openEditor("settings") })),
      panel("Paper categories", "The words that decide which category a new or imported paper gets. Papers you already have stay where they are.",
        el("button", { textContent: "Edit categories", onclick: () => openEditor("topics") })),
      ...(state.online ? [phonePanel()] : [backgroundPanel(), emailPanel(), phonePanel(), backupPanel(), publishPanel()]), binPanel));
}

// ---------- page editor ----------

const boxType = (f) => (f.options ? "options" : f.key === "tags" || f.key === "group" ? f.key : f.type || "text");

function openPageEditor(page) {
  const draft = page || {
    id: newKey("p_"), name: "", one: "", about: "", layout: "", pdf: false, photos: false,
    fields: [{ key: "title", label: "Title", required: true }, { key: "url", label: "Link", type: "url", hint: "https://…" },
      { key: "tags", label: "Tags" }, { key: "notes", label: "Notes", type: "textarea" }],
  };
  let fields = draft.fields.map((f) => ({ ...f }));
  let removed = (draft.removed || []).map(({ hidden, ...f }) => f);
  const tick = (id, text, checked) => el("label", { className: "tick", htmlFor: id }, el("input", { id, type: "checkbox", checked }), text);

  const boxes = el("ol", { className: "boxes" });
  const kind = el("select", { id: "new-box" });
  const drawBoxes = () => {
    kind.replaceChildren(...removed.map((f) => el("option", { value: "back:" + f.key, textContent: `Bring back "${f.label}"` })),
      ...BOX_TYPES.map(([value, text]) => el("option", { value, textContent: text })));
    kind.value = "text";
    boxes.replaceChildren(...fields.map(boxRow));
  };
  const boxRow = (field, i) => {
    const type = boxType(field);
    const name = el("input", { value: field.label, oninput: (e) => { field.label = e.target.value; } });
    name.setAttribute("aria-label", "Box name");
    const move = (step) => { fields.splice(i + step, 0, fields.splice(i, 1)[0]); editing.dirty = true; drawBoxes(); };
    let choices = null;
    if (type === "options") {
      const text = el("textarea", { value: field.options.join("\n"), placeholder: "One choice per line",
        oninput: (e) => { field.options = e.target.value.split("\n").map((o) => o.trim()).filter(Boolean); } });
      text.setAttribute("aria-label", `Choices for ${field.label}`);
      const needed = field.key === "status" && STATUS_NOTE[draft.id];
      choices = el("div", { className: "choices" }, text,
        el("small", { textContent: "One choice per line." + (needed ? ` Keep ${needed}: the progress blocks count them.` : "") }));
    }
    return el("li", {}, name, el("span", { textContent: type === "refs" ? "Links to other entries" : BOX_TYPES.find(([t]) => t === type)?.[1] || "Short text" }),
      el("div", { className: "line-actions" }, small("Up", `Move ${field.label} up`, () => move(-1), i === 0),
        small("Down", `Move ${field.label} down`, () => move(1), i === fields.length - 1),
        field.key === "title" ? el("small", { textContent: "Always needed" }) : small("Remove", `Remove ${field.label}`, () => {
          fields = fields.filter((f) => f !== field);
          removed.push(field);
          editing.dirty = true;
          drawBoxes();
        })), choices);
  };

  const add = el("button", { type: "button", textContent: "Add box", onclick: () => {
    const back = removed.find((f) => "back:" + f.key === kind.value);
    if (back) {
      removed = removed.filter((f) => f !== back);
      fields.push(back);
      editing.dirty = true;
      return drawBoxes();
    }
    const type = kind.value, has = (key) => [...fields, ...removed].some((f) => f.key === key);
    if ((type === "tags" || type === "group") && has(type)) return editorError("This form already has that box. If you removed it, choose Bring back.");
    editorError("");
    const field = { key: type === "tags" || type === "group" ? type : type === "url" && !has("url") ? "url" : newKey("x_"),
      label: { tags: "Tags", group: "Group", url: "Link" }[type] || "" };
    if (["textarea", "date", "number", "url", "links"].includes(type)) field.type = type;
    if (type === "options") field.options = [];
    fields.push(field);
    editing.dirty = true;
    drawBoxes();
    boxes.lastElementChild.querySelector("input").focus();
  } });

  editing = { dirty: false, submit: async () => {
    const value = (id) => $("f-" + id).value.trim();
    if (!value("name")) return editorError("Give the page a name.");
    removed = removed.filter((f) => f.label.trim());
    if (fields.some((f) => !f.label.trim())) return editorError("Give every box a name.");
    const next = { ...draft, name: value("name"), one: value("one") || "entry", about: value("about"),
      layout: $("f-layout")?.value ?? draft.layout, pdf: $("f-has-pdf").checked, photos: $("f-has-photos").checked, fields, removed };
    $("save").disabled = true;
    try {
      await savePages(page ? ALL_PAGES.map((p) => (p.id === page.id ? next : p)) : [...ALL_PAGES, next]);
      $("editor").close();
      await load();
      if (!page) location.hash = next.id;
      toast(page ? "Page saved." : "Page created.");
    } catch (error) { editorError(error.message); } finally { $("save").disabled = false; }
  } };

  $("editor-title").textContent = page ? `Edit the page "${page.name}"` : "Add page";
  $("fields").replaceChildren(
    buildField({ ...half("name", "Page name") }, draft.name),
    buildField({ ...half("one", "One entry is called", "book, idea, event") }, draft.one),
    buildField({ key: "about", label: "What this page is for" }, draft.about),
    FIXED_LOOK.includes(draft.id) ? "" : buildField({ ...half("layout", "Show entries as"), empty: "List", options: [["tiles", "Tiles"], ["posts", "Posts, newest first"]] }, draft.layout),
    el("div", { className: "field half ticks" }, tick("f-has-pdf", "Entries can have a PDF", draft.pdf), tick("f-has-photos", "Entries can have photos", draft.photos)),
    el("div", { className: "field" }, el("h3", { textContent: "Boxes in the form" }),
      el("small", { textContent: "Removing a box keeps what you wrote in it. Use the list below to bring it back." }), boxes,
      el("div", { className: "add-box" }, el("label", { htmlFor: "new-box", textContent: "New box" }), kind, add)));
  drawBoxes();
  editorError("");
  $("delete").hidden = true;
  $("editor").showModal();
  $("f-name").focus();
}
