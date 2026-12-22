// Finding something to add: an album for the crate (YouTube Music, or a folder of music) or a book for the shelf (Open Library and Project Gutenberg, or a file).
import { $, ui } from "./util.js";
const card = $("albums"), field = $("aField"), list = $("aList"), foot = $("aFoot");
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let api = null, what = null, asked = 0, timer = 0, adding = false;

export function initAlbums(a) {
  api = a;
  card.addEventListener("pointerdown", (e) => { if (e.target === card) away(); });
  addEventListener("keydown", (e) => { if (!card.hidden && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); away(); } }, true);
  field.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(search, 550); });
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(timer); search(); } });
  $("aFolder").addEventListener("click", async () => {
    const k = what; foot.textContent = k.choosing;
    try { const r = await k.own(); if (r) { await k.added(r); foot.textContent = `${r.title} ${k.kept}`; } else hello(); } catch (e) { foot.textContent = e.message; }
  });
}
const KINDS = {
  albums: { ask: "an album, or who made it", file: "from a folder\u2026", choosing: "choosing a folder\u2026", kept: "is in the crate", there: "in the crate", none: "no album like that", tap: "click one to put it in your crate",
    hello: "albums come from YouTube Music. what you search for is sent there, nothing else", find: (q) => api.desktop.findAlbums(q), add: (a) => api.desktop.addAlbum(a), own: () => api.desktop.addAlbumFolder(), added: (r) => api.added(r),
    mine: () => { const m = new Set(api.list().map((a) => a.playlist).filter(Boolean)); return (a) => m.has(a.playlist); }, thumb: (a) => `thumb?u=${encodeURIComponent(a.thumb)}`, line: (a) => [a.artist, a.year, a.kind !== "Album" ? a.kind : ""], more: (r) => `: ${r.tracks.length} tracks`, sign: () => "add" },
  books: { ask: "a book, or who wrote it", file: "from a file\u2026", choosing: "choosing a file: EPUB, PDF or text\u2026", kept: "is on your shelf", there: "on the shelf", none: "no book like that", tap: "click one to put it on your shelf",
    hello: "any book there is, from Open Library and Project Gutenberg. what you search for is sent there, nothing else", find: (q) => api.desktop.findBooks(q), add: (b) => api.desktop.addBook(b), own: () => api.desktop.addBookFile(), added: (r) => api.shelved(r),
    mine: () => { const l = api.books(); return (b) => l.some((x) => (b.ol && x.ol === b.ol) || (b.gutenberg && x.gutenberg === b.gutenberg)); }, thumb: (b) => `jacket?u=${encodeURIComponent(b.thumb)}`, line: (b) => [b.author, b.year, b.gutenberg ? "free to read here" : ""], more: (r) => (r.format ? ", ready to read" : ". add its text on its first page to read it here"), sign: () => "add" },
};
const hello = () => { foot.textContent = what.hello; };
export function openFinder(kind) { if (ui.modal || !card.hidden) return; what = KINDS[kind]; ui.modal++; card.hidden = false; card.dataset.kind = kind; field.placeholder = what.ask; $("aFolder").textContent = what.file; field.value = ""; list.replaceChildren(); hello(); field.focus(); }
export const openAlbums = () => openFinder("albums");
function away() { if (card.hidden) return; card.hidden = true; ui.modal--; field.blur(); asked++; }
async function search() {
  const q = field.value.trim(), n = ++asked;
  if (q.length < 2) { list.replaceChildren(); return hello(); }
  foot.textContent = "looking\u2026";
  let found;
  try { found = await what.find(q); } catch (e) { if (n === asked) foot.textContent = e.message; return; }
  if (n !== asked) return;
  const mine = what.mine(), k = what;
  list.replaceChildren(...found.map((a) => {
    const b = make("button", "aRow"), im = make("img"), t = make("span", "aText"); b.type = "button"; im.alt = ""; im.loading = "lazy"; if (a.thumb) im.src = k.thumb(a);
    const st = make("span", "aState", mine(a) ? k.there : k.sign(a)); b.disabled = mine(a); if (a.gutenberg) b.classList.add("free");
    t.append(make("b", "", a.title), make("span", "", k.line(a).filter(Boolean).join(", "))); b.append(im, t, st);
    b.onclick = async () => {
      if (adding) return; adding = true; st.textContent = "fetching\u2026";
      try { const r = await k.add(a); await k.added(r); st.textContent = k.there; b.disabled = true; foot.textContent = `${r.title} ${k.kept}${k.more(r)}`; }
      catch (e) { st.textContent = "add"; foot.textContent = e.message; } finally { adding = false; }
    };
    return b;
  }));
  foot.textContent = found.length ? k.tap : k.none;
}
