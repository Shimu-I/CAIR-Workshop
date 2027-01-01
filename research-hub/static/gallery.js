"use strict";
// The photo gallery: pick photos, they upload at once, and the date and time come from the photo itself.

const photoTime = (item) => itemDate(item) + "T" + (item.data.time || "00:00");
const sortPhotos = (items) => items.sort((a, b) => photoTime(b).localeCompare(photoTime(a)) || b.id - a.id);
const photoMonth = (item) => new Date(itemDate(item) + "T00:00").toLocaleDateString(undefined, { year: "numeric", month: "long" });

function photoWhen(item) {
  const day = showDate(itemDate(item));
  if (!item.data.time) return day;
  return `${day}, ${new Date(photoTime(item)).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

// The camera writes the time into the JPEG (EXIF). Returns "2027-01-02T15:45", or null when it is not there.
async function takenFromPhoto(file) {
  try {
    const view = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    if (view.getUint16(0) !== 0xffd8) return null;
    let at = 2;
    while (view.getUint16(at) !== 0xffe1 || view.getUint32(at + 4) !== 0x45786966) { // "Exif"
      if (view.getUint8(at) !== 0xff || view.getUint16(at) === 0xffda) return null;
      at += 2 + view.getUint16(at + 2);
    }
    const start = at + 10, little = view.getUint16(start) === 0x4949;
    const find = (table, tag) => {
      for (let i = 0, count = view.getUint16(table, little); i < count; i++) {
        const entry = table + 2 + i * 12;
        if (view.getUint16(entry, little) === tag) return start + view.getUint32(entry + 8, little);
      }
      return null;
    };
    const main = start + view.getUint32(start + 4, little), details = find(main, 0x8769);
    const where = (details && (find(details, 0x9003) || find(details, 0x9004))) || find(main, 0x0132);
    if (!where) return null;
    const text = String.fromCharCode(...new Uint8Array(view.buffer, where, 16));
    const parts = text.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)$/);
    if (!parts) return null;
    const taken = `${parts[1]}-${parts[2]}-${parts[3]}T${parts[4]}:${parts[5]}`;
    return parts[1] > "1900" && !isNaN(new Date(taken)) ? taken : null;
  } catch { return null; } // cut short or damaged
}

// Without a camera time (screenshots, photos from chat apps), use the file's own date.
function fileTime(file) {
  const date = new Date(file.lastModified || Date.now());
  return new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

let uploading = false;

function pickPhotos(camera = false) {
  if (uploading) return toast("Photos are still uploading. Wait until they are done.");
  const input = el("input", { type: "file", accept: "image/*", multiple: !camera });
  if (camera) input.setAttribute("capture", "environment");
  input.onchange = () => uploadPhotos([...input.files]);
  input.click();
}

async function uploadPhotos(files) {
  if (!files.length) return;
  uploading = true;
  const problems = [];
  let saved = 0;
  for (const [i, file] of files.entries()) {
    toast(`Uploading photo ${i + 1} of ${files.length}…`);
    clearTimeout(toast.timer); // stays until the next message
    try {
      const taken = (await takenFromPhoto(file)) || fileTime(file);
      const { blob, canvas } = await shrinkPhoto(file, null, 2560);
      const { photo } = await api("POST", "/api/gallery", blob, { "X-Taken": taken });
      saved++;
      const scale = Math.min(1, 480 / Math.min(canvas.width, canvas.height));
      const little = el("canvas", { width: Math.round(canvas.width * scale), height: Math.round(canvas.height * scale) });
      little.getContext("2d").drawImage(canvas, 0, 0, little.width, little.height);
      const preview = await new Promise((done) => little.toBlob(done, "image/jpeg", 0.8));
      await api("PUT", `/api/photos/${photo}/preview`, preview).catch(() => {}); // the full photo is shown instead
    } catch (error) {
      problems.push(error.message);
      if (error.status === 401) break;
    }
  }
  uploading = false;
  await load();
  const done = saved ? `${saved} photo${saved === 1 ? "" : "s"} saved.` : "";
  toast([done, problems.length ? `${files.length - saved} not saved: ${problems[0]}` : ""].filter(Boolean).join(" "));
}

addEventListener("beforeunload", (event) => { if (uploading) event.preventDefault(); });

function renderPhoto(section, item) {
  const image = photoInto(el("img", { alt: itemName(item), loading: "lazy" }), item.photos[0], true);
  const open = el("button", { className: "shot", onclick: () => showPhoto(section, item) }, image);
  const edit = el("button", { className: "plain", textContent: item.data.title ? "Edit" : "Add title", onclick: () => openEditor(section, item) });
  edit.setAttribute("aria-label", `${edit.textContent}: ${itemName(item)}`);
  return el("article", { className: "item", id: `item-${item.id}` }, open,
    item.data.title ? el("h3", { textContent: item.data.title }) : null,
    el("div", { className: "row" }, el("p", { className: "meta", textContent: photoWhen(item) }), edit));
}

// The large view, with the neighbouring photos one click or arrow key away.
function showPhoto(section, item) {
  const all = sortPhotos(state.items.filter((i) => i.section === "gallery")), at = all.indexOf(item);
  const go = (text, next) => el("button", { className: "plain", textContent: text, disabled: !next, onclick: (event) => {
    event.stopPropagation(); // a click anywhere else closes the photo
    showPhoto(section, next);
  } });
  const full = $("viewer").querySelector("img");
  photoInto(full, item.photos[0]);
  full.alt = itemName(item);
  const before = go("Previous", all[at - 1]), after = go("Next", all[at + 1]);
  $("viewer-info").replaceChildren(
    el("div", {}, item.data.title ? el("strong", { textContent: item.data.title }) : null, el("p", { textContent: photoWhen(item) }),
      item.data.notes ? el("p", { textContent: item.data.notes }) : null),
    el("div", { className: "line-actions" }, before, after, downloadPhoto(item.photos[0], item.data.title || photoTime(item).replace("T", " ").replace(":", "-")), el("button", { className: "plain", textContent: "Edit", onclick: () => openEditor(section, item) })));
  $("viewer").onkeydown = (event) => {
    if (event.key === "ArrowLeft" && $("viewer-info").firstChild) before.click();
    if (event.key === "ArrowRight" && $("viewer-info").firstChild) after.click();
  };
  if (!$("viewer").open) $("viewer").showModal();
}
