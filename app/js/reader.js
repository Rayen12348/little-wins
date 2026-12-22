// Reading a book from the shelf. It opens on a page of your own (what you made of it, where you are), and then the text,
// laid out in pages that turn. A chapter is one long strip of columns; each of the four leaves shows one column of it.
import { $, ui, prefs, clamp, wait } from "./util.js";

const root = $("reader"), stage = $("rdBook"), bar = $("rdBar"), toc = $("rdToc"), measureBox = $("rdMeasure");
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const press = (text, fn, cls = "") => { const b = make("button", cls, text); b.type = "button"; b.onclick = (e) => { e.stopPropagation(); fn(b); }; return b; };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let api = null, book = null, text = null, parts = new Map(), at = { part: -1, n: 0 }, turning = null, next = 0, size = null, saver = 0, spot = null, open = false, busy = false, run = 0;

// ---------------------------------------------------------------- somebody else's page, made safe and plain: only words, their shape and pictures
const BLOCK = /^(P|H[1-6]|BLOCKQUOTE|UL|OL|LI|PRE|HR|TABLE|TR|DL|DT|DD|FIGURE|DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|ASIDE|NAV|CENTER)$/i, KEEP = /^(EM|I|B|STRONG|SUP|SUB|SMALL|CITE|S|U|BR|TD|TH|CODE)$/i, DROP = /^(SCRIPT|STYLE|HEAD|SVG|IFRAME|OBJECT|EMBED|FORM|INPUT|BUTTON|TEMPLATE|NOSCRIPT|AUDIO|VIDEO|MATH|LINK|META|TITLE)$/i;
function clean(html, name, id) {
  const doc = new DOMParser().parseFromString(html, "text/html"), out = make("div"); let mark = "";
  doc.querySelectorAll("#pg-header, .pgheader, #pg-machine-header, .pagenum, .pageno").forEach((e) => e.remove());
  const shape = (e) => { const c = `${e.className} ${e.getAttribute("style") || ""} ${e.getAttribute("align") || ""}`.toLowerCase(); return [/\b(center|ctr|cen)\b|text-align:\s*center/.test(c) || e.nodeName === "CENTER" ? "mid" : "", /\b(right|signature|author)\b|text-align:\s*right/.test(c) ? "end" : "", /\b(poem|poetry|verse|stanza)\b/.test(c) ? "verse" : ""].filter(Boolean).join(" "); };
  const url = (src) => { let p = []; try { p = [...name.split("/").slice(0, -1), ...decodeURIComponent(src.split("#")[0]).split("/")]; } catch { return ""; } const q = []; for (const x of p) if (x === "..") q.pop(); else if (x && x !== ".") q.push(encodeURIComponent(x)); return `leaf/${id}/${q.join("/")}`; };
  let line = null;                                     // loose words between blocks get a paragraph of their own
  const block = (to, e) => { line = null; if (mark && !e.dataset.mark) { e.dataset.mark = mark; mark = ""; } to.append(e); return e; };
  const words = (to, n, inline) => { if (inline) return to.append(n); if (!line || line.parentNode !== to) { const p = make("p"); block(to, p); line = p; } line.append(n); };
  function walk(from, to, inline) {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { if (inline || n.data.trim()) words(to, document.createTextNode(n.data), inline); continue; }
      if (n.nodeType !== 1 || DROP.test(n.nodeName)) continue;
      const tag = n.nodeName.toUpperCase(), id2 = n.id || (tag === "A" && n.getAttribute("name")) || "";
      if (id2) mark = mark ? mark + " " + id2 : id2;
      if (tag === "IMG" || tag === "IMAGE") { const alt = n.getAttribute("alt") || "", src = n.getAttribute("src") || ""; if (/^\s*[A-Z"\u201c]{1,3}\s*$/.test(alt)) words(to, document.createTextNode(alt.trim()), inline); else if (src && !/^[a-z]+:/i.test(src)) { const im = make("img"); im.alt = alt; im.src = url(src); im.onerror = () => im.remove(); words(to, im, inline); } continue; }
      if (inline || !BLOCK.test(tag)) {
        const hasBlock = !inline && [...n.children].some((c) => BLOCK.test(c.nodeName)); if (hasBlock) { walk(n, to, false); continue; }
        const e = KEEP.test(tag) ? make(tag) : tag === "A" && /^[^:]*#?[^:]*$/.test(n.getAttribute("href") || ":") ? Object.assign(make("a"), { tabIndex: -1 }) : make("span"); if (e.nodeName === "A") e.dataset.to = n.getAttribute("href");
        walk(n, e, true); words(to, e, inline); if (id2 && !e.dataset.mark) { e.dataset.mark = id2; mark = ""; } continue;
      }
      if (/^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|ASIDE|NAV|CENTER|FIGURE)$/.test(tag)) {
        const s = shape(n), deep = [...n.children].some((c) => BLOCK.test(c.nodeName));
        if (deep && !s) { walk(n, to, false); line = null; continue; }
        const e = block(to, make(deep ? "div" : "p", s)); walk(n, e, !deep); line = null; continue;
      }
      const e = block(to, make(tag, shape(n))); if (tag !== "HR") walk(n, e, !/^(BLOCKQUOTE|UL|OL|TABLE|TR|DL)$/.test(tag)); line = null;
    }
  }
  walk(doc.body, out, false);
  out.querySelectorAll("p, div, h1, h2, h3, h4, h5, h6").forEach((p) => { if (!p.textContent.trim() && !p.querySelector("img")) { const nx = p.nextElementSibling; if (p.dataset.mark && nx) nx.dataset.mark = [p.dataset.mark, nx.dataset.mark].filter(Boolean).join(" "); p.remove(); } });
  return out;
}
const fromText = (t) => { const out = make("div"); for (const p of t.split(/\n\s*\n/)) if (p.trim()) out.append(make("p", "", p.replace(/\s*\n\s*/g, " ").trim())); return out; };

// ---------------------------------------------------------------- pages
function measure() {
  const one = innerWidth < 760, high = Math.min(innerHeight - 64, 900), wide = one ? innerWidth - 20 : (innerWidth - 90) / 2, h = Math.round(Math.min(high, one ? wide * 1.6 : wide / 0.7)), w = Math.round(one ? Math.min(wide, h * 0.75) : h * 0.7);
  const px = Math.round(clamp(w / 27, 13.5, 21) * prefs.get("reader.size", 1) * 2) / 2, pad = Math.round(w * 0.105), top = Math.round(h * 0.085), lh = Math.round(px * 1.46);
  return { one, w, h, px, lh, pad, top, cw: w - pad * 2, ch: Math.floor((h - top - h * 0.095) / lh) * lh, gap: 60 };
}
function dress() {
  size = measure(); parts.clear();
  for (const [k, v] of Object.entries({ w: size.w, h: size.h, px: size.px, lh: size.lh, pad: size.pad, top: size.top, cw: size.cw, ch: size.ch, gap: size.gap })) root.style.setProperty("--" + k, v + "px");
  root.classList.toggle("one", size.one); faces.forEach((f) => { f.key = ""; });
}
// One part of the book, cut into strips short enough to lay out in a blink, each counted in pages.
function load(p) {
  if (parts.has(p)) return parts.get(p);
  const job = (async () => {
    const id = book.id, raw = await api.desktop.bookPart(id, p), body = raw.text != null ? fromText(raw.text) : clean(raw.html, raw.name, id), strips = [], empty = !body.textContent.trim() && !body.querySelector("img"); let cur = make("div"), n = 0;
    for (const e of [...body.childNodes]) { cur.append(e); n += e.textContent.length; if (n > 45000) { strips.push({ tpl: cur }); cur = make("div"); n = 0; } } if (cur.childNodes.length) strips.push({ tpl: cur });
    let count = 0;
    for (const s of strips) { const c = s.tpl.cloneNode(true); c.className = "rdFlow"; measureBox.replaceChildren(c); if (c.querySelector("img")) await Promise.race([Promise.all([...c.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))), wait(2500)]); s.from = count; s.count = Math.max(1, Math.round((c.scrollWidth + size.gap) / (size.cw + size.gap))); count += s.count;
      s.marks = new Map(); const x0 = c.getBoundingClientRect().left; for (const m of c.querySelectorAll("[data-mark]")) { const n2 = Math.floor((m.getBoundingClientRect().left - x0 + 2) / (size.cw + size.gap)); for (const k of m.dataset.mark.split(" ")) s.marks.set(k, s.from + n2); } }
    measureBox.replaceChildren();
    if (empty) count = 0;
    for (const c of text?.toc || []) if (c.part === p) c.n = (c.mark && strips.map((s) => s.marks.get(c.mark)).find((v) => v != null)) || 0;
    return { strips, count };
  })();
  job.catch(() => parts.delete(p)); parts.set(p, job); return job;
}
const last = () => text.sizes.length - 1, same = (a, b) => a && b && a.part === b.part && a.n === b.n;
// The page so many pages from here; null past either end. Part -1 is the page of your own: two pages, before everything.
async function step(pos, by) {
  let { part, n } = pos; n += by;
  while (true) {
    if (part < 0) { if (n < 0) return null; if (n < 2) return { part, n }; if (!text) return null; part = 0; n -= 2; }
    const c = (await load(part)).count;
    if (n < 0) { part--; n += part < 0 ? 2 : (await load(part)).count; if (part >= 0 && n < 0) continue; if (part < 0 && n < 0) return null; return { part, n }; }
    if (n < c) return { part, n };
    if (part >= last()) return null; n -= c; part++;
  }
}
const faces = Array.from({ length: 4 }, () => {
  const e = make("div", "rdFace"), clip = make("div", "rdClip"), flow = make("div", "rdFlow"), own = make("div", "rdOwn"), head = make("div", "rdHead"), foot = make("div", "rdFoot"), shade = make("div", "rdShade"); clip.append(flow); e.append(clip, own, head, foot, shade); stage.append(e); return { e, clip, flow, own, head, foot, shade, key: "", pos: null };
});
let [L, R, A, B] = faces;
const chapter = (pos) => { let t = ""; for (const c of text?.toc || []) { if (c.part > pos.part || (c.part === pos.part && (c.n ?? 0) > pos.n)) break; t = c.title; } return t; };
const doneAt = (pos, count) => { const all = text.sizes.reduce((a, b) => a + b, 0) || 1; let s = 0; for (let i = 0; i < pos.part; i++) s += text.sizes[i]; return clamp((s + text.sizes[pos.part] * ((pos.n + 1) / Math.max(1, count))) / all); };
async function show(f, pos, side) {
  f.pos = pos; f.e.className = "rdFace " + side + (pos ? pos.part < 0 ? " own" : "" : " blank"); if (!pos) { f.key = ""; f.own.replaceChildren(); return; }
  if (pos.part < 0) { f.key = ""; f.own.replaceChildren(pos.n ? mine() : plate()); f.head.textContent = f.foot.textContent = ""; return; }
  const p = await load(pos.part); if (f.pos !== pos) return; const s = p.strips.find((x) => pos.n < x.from + x.count) || p.strips.at(-1), key = `${pos.part}/${s.from}`; if (f.own.firstChild) f.own.replaceChildren();
  if (f.key !== key) { f.flow.replaceChildren(...s.tpl.cloneNode(true).childNodes); f.key = key; }
  f.flow.style.transform = `translateX(${-(pos.n - s.from) * (size.cw + size.gap)}px)`;
  f.head.textContent = side === "left" && !size.one ? book.title : chapter(pos); const more = Math.min(p.count, ...text.toc.filter((c) => c.part === pos.part && c.n > pos.n).map((c) => c.n)) - pos.n - 1; f.foot.textContent = side === "left" && !size.one ? `${Math.round(doneAt(pos, p.count) * 100)}%` : more > 0 ? `${more} more in this chapter` : "";
}
// The two leaves that a turn onwards will need are made ready while the reader reads.
const spare = async () => { const id = ++next; await wait(120); if (id !== next || turning || !open) return; const a = await step(L.pos || at, size.one ? 1 : 2); if (id !== next || turning) return; if (!same(A.pos, a) || !a) await show(A, a, size.one ? "right" : "left"); if (size.one) return; const b = a && (await step(a, 1)); if (id !== next || turning) return; if (!same(B.pos, b)) await show(B, b, "right"); };
function settle() { for (const f of faces) { f.e.getAnimations().forEach((x) => x.cancel()); f.shade.getAnimations().forEach((x) => x.cancel()); f.e.style.zIndex = ""; } L.e.classList.add("on"); R.e.classList.toggle("on", !size.one); A.e.classList.remove("on"); B.e.classList.remove("on"); }
async function lay(pos) {                              // show this place, without a turn
  if (!size.one && pos.n % 2 && pos.part < 0) pos = { ...pos, n: 0 };
  at = pos; next++; await show(L, pos, size.one ? "right" : "left"); if (!size.one) await show(R, await step(pos, 1), "right"); else R.e.classList.remove("on"); settle(); kept(); spare();
}
const EASE = "cubic-bezier(.42,.04,.3,1)";
const swing = (e, from, to, ms) => e.animate([{ transform: `rotateY(${from}deg)` }, { transform: `rotateY(${to}deg)` }], { duration: ms, easing: EASE, fill: "both" });
const dim = (e, a, b, ms) => e.animate([{ opacity: a }, { opacity: b }], { duration: ms, easing: EASE, fill: "both" });
let waiting = 0;
async function turn(dir) {
  if (!open || busy) return;
  if (turning) { waiting = dir; turning.forEach((x) => { x.playbackRate = 2.6; }); return; }        // a quick reader: hurry this one along
  turning = []; next++;
  try {
    const n = size.one ? 1 : 2, a = await step(L.pos, dir * n); if (dir < 0 && L.pos?.part === 0 && L.pos.n === 0) { await flipTo({ part: -1, n: 0 }, -1); return; }
    if (!a) { if (dir > 0 && text) await finished(); return; }
    await flipTo(a, dir);
  } catch (e) { api.say(e.message); } finally { turning = null; const w = waiting; waiting = 0; if (w) turn(w); else spare(); }
}
async function flipTo(pos, dir) {
  at = pos; const ms = calm.matches ? 1 : size.one ? 260 : 680;
  if (size.one) { await show(A, pos, "right"); A.e.classList.add("on"); A.e.style.zIndex = 3; const an = A.e.animate([{ transform: `translateX(${dir * 26}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: ms, easing: EASE, fill: "both" }); turning.push(an); await an.finished; [L, A] = [A, L]; settle(); kept(); return; }
  const r = await step(pos, 1);
  if (!same(A.pos, pos) || !A.e.classList.contains("left")) await show(A, pos, "left"); if (!r || !same(B.pos, r)) await show(B, r, "right");
  const front = dir > 0 ? R : L, back = dir > 0 ? A : B, under = dir > 0 ? B : A, k = dir > 0 ? 1 : -1;
  for (const f of [front, back, under]) f.e.classList.add("on"); front.e.style.zIndex = back.e.style.zIndex = 3; under.e.style.zIndex = 1; (dir > 0 ? L : R).e.style.zIndex = 1;
  // back stays out of sight until it has come round, front goes out of sight when it has
  turning.push(swing(front.e, 0, -180 * k, ms), swing(back.e, 180 * k, 0, ms), dim(front.shade, 0, 0.5, ms), dim(back.shade, 0.5, 0, ms), dim(under.shade, 0.42, 0, ms)); if (waiting) turning.forEach((x) => { x.playbackRate = 2.6; });
  await Promise.all(turning.map((x) => x.finished)); [L, R, A, B] = [A, B, L, R]; settle(); kept();
}
async function goTo(pos) { toc.hidden = true; if (same(pos, L.pos)) return; if (turning) await Promise.all(turning.map((x) => x.finished)); turning = []; try { await flipTo(pos, pos.part > at.part || (pos.part === at.part && pos.n >= at.n) ? 1 : -1); } finally { turning = null; spare(); } }

function kept() {                                      // remember the place, a moment after the page has settled
  root.style.setProperty("--read", at.part < 0 ? 0 : clamp(at.part / Math.max(1, last() + 1)).toFixed(3)); bar.querySelector("#rdGo").hidden = !text || at.part < 0; bar.classList.toggle("text", at.part >= 0);
  if (at.part < 0 || !text) return; spot = at; clearTimeout(saver); saver = setTimeout(save, 500);
}
async function save() { clearTimeout(saver); saver = 0; if (!book || !text || !spot) return; const pos = spot, p = await load(pos.part); await tell({ place: { part: pos.part, at: pos.n / Math.max(1, p.count), done: doneAt(pos, p.count) }, ...(book.state !== "reading" && book.state !== "finished" ? { state: "reading" } : {}) }); }
async function tell(patch) { try { const b = await api.desktop.updateBook(book.id, patch); Object.assign(book, b, { place: b.place, finishedAt: b.finishedAt }); api.changed?.(book); } catch (e) { api.say("could not keep that: " + e.message); } }
async function finished() { clearTimeout(saver); saver = 0; spot = null; await tell({ state: "finished", place: { part: 0, at: 0, done: 1 } }); await flipTo({ part: -1, n: 0 }, 1); }

// ---------------------------------------------------------------- the page of your own
function plate() {
  const e = make("div", "rdPlate"), pic = make("div", "rdPic"); if (book.face) { const c = make("canvas"); c.width = book.face.width; c.height = book.face.height; c.getContext("2d").drawImage(book.face, 0, 0); pic.append(c); }
  e.append(pic, make("div", "rdFrom", book.gutenberg ? "text from Project Gutenberg, free for everyone" : book.format ? "your own copy" : "")); return e;
}
function mine() {
  const e = make("div", "rdMine"), states = make("div", "rdStates"), stars = make("div", "rdStars"), b = book, again = () => { for (const f of [L, R]) if (f.pos?.part === -1 && f.pos.n === 1) f.own.replaceChildren(mine()); };
  if (size.one && b.face) { const c = make("canvas", "rdSmall"); c.width = b.face.width; c.height = b.face.height; c.getContext("2d").drawImage(b.face, 0, 0); e.append(c); }
  e.append(make("h2", "", b.title), make("div", "rdBy", [b.author, b.year].filter(Boolean).join(", ")));
  const go = make("div", "rdStart"); const begin = async (btn) => { btn.disabled = true; btn.textContent = b.here ? "opening\u2026" : "fetching it\u2026"; try { await begins(); } catch (x) { api.say(x.message); } again(); };
  if (b.format === "pdf") go.append(press("open it (PDF)", async () => { try { await api.desktop.openBook(b.id); tell({ state: b.state === "finished" ? "finished" : "reading" }).then(again); } catch (x) { api.say(x.message); } }, "big"));
  else if (b.format) go.append(press(b.place?.done === 1 ? "read it again" : b.place ? `go on reading, ${Math.round(b.place.done * 100)}%` : "start reading", begin, "big"));
  else go.append(press("add its text\u2026", async () => { try { const r = await api.desktop.giveBookFile(b.id); if (r) { Object.assign(b, r); again(); } } catch (x) { api.say(x.message); } }, "big quiet"), make("small", "", "an EPUB, PDF or text file you have, to read it here"));
  e.append(go);
  for (const [k, t] of [["want", "to read"], ["reading", "reading"], ["finished", "finished"]]) states.append(press(t, () => tell({ state: k }).then(again), b.state === k ? "on" : "")); e.append(states);
  for (let i = 1; i <= 5; i++) { const s = press(i <= (b.rating || 0) ? "\u2605" : "\u2606", () => tell({ rating: b.rating === i ? 0 : i }).then(again)); s.setAttribute("aria-label", `${i} of 5`); stars.append(s); } e.append(stars);
  if (!b.format || b.format === "pdf") {
    const row = make("div", "rdPages"), num = (v, k, l) => { const i = make("input"); i.inputMode = "numeric"; i.value = v || ""; i.maxLength = 5; i.setAttribute("aria-label", l); i.onchange = () => tell({ [k]: parseInt(i.value, 10) || 0 }); return i; };
    row.append("on page ", num(b.page, "page", "page you are on"), " of ", num(b.pages, "pages", "pages in all")); e.append(row);
  }
  const t = make("textarea"); t.placeholder = "what you made of it"; t.value = b.thoughts || ""; t.spellcheck = false; t.setAttribute("aria-label", "your thoughts"); let w = 0; t.oninput = () => { b.thoughts = t.value; clearTimeout(w); w = setTimeout(() => tell({ thoughts: t.value }), 500); }; t.onblur = () => { clearTimeout(w); tell({ thoughts: t.value }); }; e.append(t);
  const tools = make("div", "rdTools"); if (b.state === "finished") tools.append(press("keep it as a win", (x) => { x.textContent = "kept"; x.disabled = true; api.win(`finished ${b.title}${b.author ? ", " + b.author : ""}${b.rating ? " " + "\u2605".repeat(b.rating) : ""}`); }));
  let sure = 0; tools.append(press("take it off the shelf", async (x) => { if (Date.now() - sure > 3500) { sure = Date.now(); x.textContent = b.kind === "classic" ? "really? you can find it again" : "really? it goes to the trash"; return; } try { await api.desktop.removeBook(b.id); const id = b.id; book.gone = true; await close(); api.removed?.(id); } catch (y) { api.say(y.message); } })); e.append(tools);
  return e;
}
async function begins() {                              // from your page into the text
  if (!text) await fetchText(); if (!open) return;
  const pl = book.place, p = clamp(pl?.part || 0, 0, last()), c = (await load(p)).count; let pos = { part: p, n: Math.min(Math.max(0, c - 1), Math.round((pl?.at || 0) * c)) }; if (!c) pos = await step({ part: p, n: 0 }, 0); if (pos) await goTo(pos);
}
async function fetchText() { const id = book.id, t = await api.desktop.openBook(id); if (book?.id !== id) return; Object.assign(book, { here: t.here, format: t.format, cover: t.cover }); text = t; }

// ---------------------------------------------------------------- opening and closing
export const reading = () => open || busy;
export const coverPx = () => (size || (size = measure())).h;
export function sizeUp() { size = measure(); const k = size.one ? 0 : 1; return { px: size.h + 14, w: size.w + 7, dx: 3.5 * k, dy: -7 }; }      // where its shut cover lies: the one from the shelf arrives exactly there
export async function openReader(b, face) {
  book = { ...b, face }; text = null; spot = null; at = { part: -1, n: 0 }; busy = true; ui.modal++; dress(); root.hidden = false; toc.hidden = true; const id = ++run;
  const jk = $("rdJacket"), c = jk.querySelector("canvas"); if (face) { c.width = face.width; c.height = face.height; c.getContext("2d").drawImage(face, 0, 0); }
  if (book.here && book.format !== "pdf") fetchText().then(() => { if (id === run && text && book.place) load(clamp(book.place.part, 0, last())).catch(() => {}); if (id === run) kept(); }).catch(() => {});
  if (size.one) at.n = 1; await lay(at);
  if (!size.one) { const ms = calm.matches ? 1 : 900, l = L.e, x = [stage.animate([{ transform: `translateX(${-size.w / 2}px)` }, { transform: "none" }], { duration: ms, easing: EASE, fill: "both" }), swing(jk, 0, -180, ms), swing(l, 180, 0, ms), swing($("rdBoardL"), 180, 0, ms), dim(L.shade, 0.5, 0, ms), dim(R.shade, 0.6, 0, ms)]; root.classList.add("opening"); l.style.zIndex = 4; $("rdBoardL").style.zIndex = 3; await wait(30); api.up?.(); await Promise.all(x.map((y) => y.finished)); x.forEach((y) => y.cancel()); $("rdBoardL").style.zIndex = ""; root.classList.remove("opening"); settle(); } else { api.up?.(); root.animate([{ opacity: 0 }, { opacity: 1 }], 200); }
  open = true; busy = false; root.classList.add("ready"); spare();
}
export async function close() {
  if (!open || busy) return; document.activeElement?.blur?.(); if (turning?.length) await Promise.all(turning.map((x) => x.finished)).catch(() => {}); if (!book.gone && saver) await save();
  busy = true; open = false; next++; toc.hidden = true; root.classList.remove("ready");
  if (!size.one) { const jk = $("rdJacket"), ms = calm.matches ? 1 : 620; root.classList.add("opening"); L.e.style.zIndex = 4; $("rdBoardL").style.zIndex = 3; const x = [stage.animate([{ transform: "none" }, { transform: `translateX(${-size.w / 2}px)` }], { duration: ms, easing: EASE, fill: "both" }), swing(jk, -180, 0, ms), swing(L.e, 0, 180, ms), swing($("rdBoardL"), 0, 180, ms), dim(R.shade, 0, 0.6, ms)]; await Promise.all(x.map((y) => y.finished)); const b = book; await api.down?.(b); x.forEach((y) => y.cancel()); $("rdBoardL").style.zIndex = ""; root.classList.remove("opening"); }
  root.hidden = true; settle(); faces.forEach((f) => { f.flow.replaceChildren(); f.own.replaceChildren(); f.key = ""; f.pos = null; }); parts.clear(); text = null; ui.modal--; const b = book; book = null; busy = false; run++; await api.closed?.(b, size.one);
}
export const flushReader = () => (book && (saver || document.activeElement?.closest?.("#reader")) ? (document.activeElement?.blur?.(), save()) : Promise.resolve());

async function contents() {
  if (!text) return; if (!toc.hidden) { toc.hidden = true; return; }
  const list = text.toc.length ? text.toc : text.sizes.map((_, i) => ({ title: `part ${i + 1}`, part: i, mark: "" })), here = chapter(at);
  toc.replaceChildren(make("div", "rdTocHead", "contents"), press("your page", () => goTo({ part: -1, n: size.one ? 1 : 0 })), ...list.map((c) => press(c.title, async () => { try { await load(c.part); const pos = await step({ part: c.part, n: 0 }, c.n || 0); if (pos) await goTo(pos); } catch (e) { api.say(e.message); } }, c.title === here ? "on" : "")));
  toc.hidden = false; toc.querySelector(".on")?.scrollIntoView({ block: "center" });
}
async function resize(by) {
  if (by) prefs.set("reader.size", clamp(+(prefs.get("reader.size", 1) + by).toFixed(2), 0.7, 1.7)); if (!open || turning) return; const pos = at, share = pos.part < 0 ? 0 : pos.n / Math.max(1, (await load(pos.part)).count);
  dress(); if (pos.part < 0) return lay({ part: -1, n: size.one ? 1 : 0 }); const c = (await load(pos.part)).count; await lay({ part: pos.part, n: Math.min(Math.max(0, c - 1), Math.round(share * c)) });
}
export function initReader(a) {
  api = a;
  bar.append(Object.assign(press("contents", contents), { id: "rdGo", title: "C" }), Object.assign(press("a\u2212", () => resize(-0.08), "size"), { title: "smaller letters" }), Object.assign(press("a+", () => resize(0.08), "size"), { title: "larger letters" }), Object.assign(press("shelf", close), { title: "esc: put it back" }));
  let down = null; root.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
  root.addEventListener("click", async (e) => {
    if (!open || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || String(getSelection()).trim() || e.target.closest("button, input, textarea, #rdToc, #rdBar")) return;
    if (!toc.hidden) { toc.hidden = true; return; }
    const a2 = e.target.closest("a[data-to]"); if (a2 && text) { const [f, m] = a2.dataset.to.split("#"), here = text.names?.[L.pos.part] || "", p = f ? text.names?.findIndex((n) => n.split("/").at(-1) === f.split("/").at(-1)) : (a2.closest(".rdFace") === R.e ? R : L).pos.part; if (p >= 0) { const q = await load(p); return goTo({ part: p, n: (m && q.strips.map((s) => s.marks.get(m)).find((v) => v != null)) || 0 }); } }
    const f = e.target.closest(".rdFace"); if (!f) return e.target === root || e.target.id === "rdBook" ? close() : undefined; if (f.classList.contains("own") && e.target.closest(".rdMine")) return;
    const r = f.getBoundingClientRect(); turn(size.one ? (e.clientX > r.x + r.width * 0.35 ? 1 : -1) : f.classList.contains("right") ? 1 : -1);
  });
  let roll = 0, rolled = 0; root.addEventListener("wheel", (e) => { if (e.target.closest("#rdToc, textarea")) return; const now = performance.now(); if (now - rolled > 260) roll = 0; roll += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(roll) > 70 && now - rolled > 240) { rolled = now; turn(Math.sign(roll)); roll = 0; } }, { passive: true });
  addEventListener("keydown", (e) => {
    if (root.hidden) return; const typing = e.target.closest?.("input, textarea"), k = e.key; if (typing && k !== "Escape") return e.stopImmediatePropagation(); if (e.ctrlKey && !/^[=+-]$/.test(k)) return; if (/^(F11|Tab)$/.test(k)) return; const act = { ArrowRight: () => turn(1), PageDown: () => turn(1), " ": () => turn(e.shiftKey ? -1 : 1), ArrowDown: () => turn(1), ArrowLeft: () => turn(-1), PageUp: () => turn(-1), ArrowUp: () => turn(-1), Home: () => goTo({ part: -1, n: size.one ? 1 : 0 }), c: contents, "+": () => resize(0.08), "=": () => resize(0.08), "-": () => resize(-0.08), Escape: () => (typing ? e.target.blur() : !toc.hidden ? (toc.hidden = true) : close()) }[k]; if (/^(Enter| )$/.test(k) && e.target.closest?.("button")) return e.stopPropagation();
    e.stopImmediatePropagation(); if (act) { e.preventDefault(); act(); }
  }, true);
  let r = 0; addEventListener("resize", () => { if (!open) return; clearTimeout(r); r = setTimeout(() => resize(0), 160); });
  // paper: a little grain, drawn once
  const c = make("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); for (let i = 0; i < 5200; i++) { g.fillStyle = Math.random() < 0.55 ? `rgba(96,62,20,${Math.random() * 0.06})` : `rgba(255,246,220,${Math.random() * 0.09})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1); } root.style.setProperty("--grain", `url(${c.toDataURL()})`);
}
export const readerDebug = { get at() { return at; }, get book() { return book; }, get text() { return text; }, get turning() { return !!turning; }, turn, goTo, faces: () => ({ L, R, A, B }), get size() { return size; } };
