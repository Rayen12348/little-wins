// Something taken out of a drawer to look at: a picture, a slip to write on, a tape to play, or a way to open the rest.
import { $, ui } from "./util.js";
import { urlOf } from "./room/drawers.js";
const card = $("thing"), name = $("tName"), show = $("tShow"), tools = $("tTools");
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let api = null, t = null, was = "", sure = 0;
const press = (text, fn, cls) => { const b = make("button", cls, text); b.type = "button"; b.onclick = fn; return b; };
const SORT = { link: "a link", music: "a recording", paper: "papers", box: "a file" };
const size = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export function initThing(a) {
  api = a;
  card.addEventListener("pointerdown", (e) => { if (e.target === card) away(); });
  addEventListener("keydown", (e) => { if (card.hidden) return; if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); away(); } else if (e.key === "Enter" && (e.ctrlKey || e.target === name)) { e.preventDefault(); e.target === name && t?.kind === "note" && !e.ctrlKey ? show.querySelector("textarea")?.focus() : away(); } }, true);
}
// What is hidden (x.nook) comes from memory and goes back sealed: nothing of it is written down, opened elsewhere or left on the clipboard.
export async function openThing(x, kept) {
  if (ui.modal || !card.hidden) return; let text = "";
  if (x.kind === "note" && x.id) try { text = await (x.nook ? api.desktop.nook("read", x.id) : api.desktop.readSlip(x.id)); } catch (e) { return api.say(e.message); }
  t = x; was = text; ui.modal++; card.hidden = false; card.dataset.kind = t.kind; name.value = t.title; name.placeholder = t.id ? "" : "a slip of paper"; name.hidden = !t.id; show.replaceChildren(); sure = 0;
  if (t.kind === "picture") { const im = make("img"); im.src = t.src || `${urlOf(t.id)}?${Math.round(t.time)}`; im.alt = t.title; im.draggable = false; show.append(im); }
  else if (t.kind === "note") { const f = make("textarea"); f.value = kept ?? text; f.placeholder = "write it down"; f.setAttribute("aria-label", "What is on it"); show.append(f); f.focus(); }
  else if (t.kind === "music" || t.kind === "video") { const s = make(t.kind === "video" ? "video" : "audio"); s.controls = true; s.disablePictureInPicture = true; s.setAttribute("controlslist", "nodownload"); s.src = t.src || urlOf(t.id); if (t.nook) s.onerror = () => { s.replaceWith(make("div", "tWhat", "this one cannot be played in here. take it out to open it")); }; show.append(s); s.play().catch(() => {}); }
  else show.append(make("div", "tWhat", t.url || [SORT[t.kind], t.ext && t.ext.toUpperCase(), !t.folder && size(t.size)].filter(Boolean).join(", ") + (t.nook ? ". take it out to open it" : "")));
  if (!t.nook && ["link", "paper", "box"].includes(t.kind)) show.append(press(t.kind === "link" ? "open it in the browser" : "open it", () => { const id = t.id; away(); api.desktop.openThing(id).catch((e) => api.say(e.message)); }, "big"));
  if (t.nook) return tools.replaceChildren(press("put it back", () => away()), ...(t.id ? [takeOut(), destroy()] : []));
  const bin = press("throw it away", async () => {
    if (Date.now() - sure > 3500) { sure = Date.now(); bin.textContent = "to the trash?"; setTimeout(() => { if (bin.isConnected) bin.textContent = "throw it away"; }, 3400); return; }
    const id = t.id; close(); try { await api.desktop.throwAway(id); await api.changed(); api.toast("in the trash"); } catch (e) { api.say(e.message); }
  });
  tools.replaceChildren(press(t.kind === "note" ? "put it back" : "back in the drawer", () => away()), ...(t.id ? [...api.drawers().filter((d) => d.n !== +t.id[0]).map((d) => press(`to ${d.name}`, () => away(d.n))), ...(t.kind === "picture" || t.kind === "music" ? [press("open it", () => api.desktop.openThing(t.id).catch((e) => api.say(e.message)))] : []), press("show the file", () => api.desktop.showThing(t.id).catch((e) => api.say(e.message))), bin] : []));
}
const takeOut = () => press("take it out\u2026", async () => { const x = t; await away(); if (t) return; try { const to = await api.desktop.nook("takeOut", x.id); if (to) { api.toast("it is a file again: " + to.split(/[\\/]/).pop()); await api.hidden(); } } catch (e) { api.toast(e.message, null, 8000); } });
const destroy = () => { const b = press("destroy it", async () => {
  if (Date.now() - sure > 3500) { sure = Date.now(); b.textContent = "for good? there is no way back"; setTimeout(() => { if (b.isConnected) b.textContent = "destroy it"; }, 3400); return; }
  const id = t.id; close(); try { await api.desktop.nook("remove", id); await api.hidden(); api.toast("gone"); } catch (e) { api.toast(e.message, null, 8000); }
}); return b; };
function close() { if (card.hidden) return; for (const s of show.querySelectorAll("audio, video")) { s.onerror = null; s.pause(); s.removeAttribute("src"); s.load(); } name.value = ""; show.replaceChildren(); card.hidden = true; ui.modal--; document.activeElement?.blur?.(); t = null; }
// Whatever was changed is kept, always.
async function away(to) {
  if (!t) return; const x = t, text = show.querySelector("textarea")?.value ?? "", title = name.value; close();
  if (x.nook) {
    const call = api.desktop.nook; let moved = false;
    try {
      if (x.kind === "note" && !x.id) { if (!text.trim()) return; await call("write", text); moved = true; } else if (x.kind === "note" && text !== was) { await call("rewrite", x.id, text); moved = true; }
      if (x.id && title.trim() && title !== x.title) { await call("rename", x.id, title); moved = true; }
    } catch (e) { api.toast(e.message, null, 8000); if (x.kind === "note") openThing({ ...x, title }, text); return; }       // it is still on the paper: nothing is lost
    if (moved) await api.hidden(); return;
  }
  try {
    let id = x.id, moved = false;
    if (x.kind === "note" && !id) { if (!text.trim()) return; await api.desktop.writeSlip(x.drawer, text, api.spot(x.drawer)); moved = true; }
    else {
      if (x.kind === "note" && text !== was) { await api.desktop.rewriteSlip(id, text); moved = true; }
      if (title.trim() && title !== x.title) { id = (await api.desktop.renameThing(id, title)).id; moved = true; }
      if (to) { await api.desktop.moveThing(id, to); moved = true; }
    }
    if (moved) await api.changed();
  } catch (e) { api.say(e.message, 8000); if (text && text !== was) navigator.clipboard?.writeText(text).catch(() => {}); }
}
export const flushThing = () => (t ? away() : Promise.resolve());
