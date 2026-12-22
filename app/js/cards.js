// Two slips of paper over the diary: "find" (search as you type) and "year" (every day of a year, darker where more went well).
import { $, ui } from "./util.js";

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
                "september", "october", "november", "december"];
const LIMIT = 60;
let api = null, card = null;                          // card: the one that is open
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const words = (d) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const keyOf = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

function lay(el) {
  if (card || ui.modal) return false;
  api.closeLook();
  ui.modal++; card = el; el.hidden = false;
  return true;
}
function away() {
  if (!card) return;
  card.hidden = true; card = null; ui.modal--;
}
function pick(w) { away(); if (w.note) api.openNote(w.id); else api.goTo(w); }

export function initCards(a) {
  api = a;
  for (const el of [$("find"), $("year")]) el.addEventListener("pointerdown", (e) => { if (e.target === el) away(); });
  addEventListener("keydown", (e) => {                // before anything else hears it
    if (!card) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); away(); }
    else if (card.id === "find") findKeys(e);
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); turnYear(e.key === "ArrowLeft" ? -1 : 1); }
  }, true);
}

// ---------------------------------------------------------------- find
const field = $("fField"), list = $("fList"), only = $("fStar"), foot = $("fFoot");
let hits = [], at = 0;

export function openFind() {
  if (!lay($("find"))) return;
  field.value = ""; only.setAttribute("aria-pressed", "false");
  search();
  field.focus();
}
function search() {
  const terms = field.value.toLowerCase().split(/\s+/).filter(Boolean), starred = only.getAttribute("aria-pressed") === "true";
  const notes = api.notes().map((n) => ({ id: n.id, note: true, star: n.pinned, createdAt: n.updatedAt, text: [n.title, n.body].filter(Boolean).join("\n") }));
  hits = [...api.wins(), ...notes].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)).filter((w) => {
    if (starred && (w.note || !w.star)) return false;
    const hay = `${w.text} ${w.note ? "note" : ""} ${words(new Date(w.createdAt))}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  }).reverse();
  at = 0;
  list.replaceChildren(...hits.slice(0, LIMIT).map((w, i) => {
    const r = make("div", "fRow"); r.setAttribute("role", "option");
    const pic = make("div", "fPic");
    if (w.image) { const im = make("img"); im.alt = ""; im.loading = "lazy"; api.store().url(w).then((u) => { im.src = u; }); pic.append(im); }
    const t = make("div", "fText", w.text || "a picture");
    if (!w.text) t.classList.add("faint");
    if (w.note) pic.append(make("span", "fNote", "note"));
    r.append(pic, t, make("div", "fDate", (w.star && !w.note ? "\u2605 " : "") + words(new Date(w.createdAt)).replace(/^(\w{3})\w*/, "$1")));
    r.onclick = () => pick(w);
    r.onmousemove = () => mark(i);
    return r;
  }));
  list.scrollTop = 0;
  foot.textContent = !hits.length ? (api.wins().length || api.notes().length ? "nothing like that in here" : "the diary is empty")
    : hits.length > LIMIT ? `the latest ${LIMIT} of ${hits.length}` : plural(hits.length, notes.length ? "thing" : "win");
  mark(0);
}
function mark(i) {
  at = Math.max(0, Math.min(i, list.children.length - 1));
  [...list.children].forEach((r, n) => { r.classList.toggle("on", n === at); r.setAttribute("aria-selected", n === at); });
}
function findKeys(e) {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault(); mark(at + (e.key === "ArrowDown" ? 1 : -1));
    list.children[at]?.scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter" && e.target === field) { e.preventDefault(); if (hits[at]) pick(hits[at]); }
}
field.addEventListener("input", search);
only.addEventListener("click", () => { only.setAttribute("aria-pressed", only.getAttribute("aria-pressed") !== "true"); search(); field.focus(); });

// ---------------------------------------------------------------- year
let year = 0;
export function openYear() {
  if (!lay($("year"))) return;
  year = new Date().getFullYear();
  drawYear();
  $("year").firstElementChild.focus();
}
const span = () => {                                  // the years there is anything to see in
  const now = new Date().getFullYear(), ys = api.wins().map((w) => new Date(w.createdAt).getFullYear());
  return [Math.min(now, ...ys), Math.max(now, ...ys)];
};
function turnYear(d) {
  const [a, b] = span();
  if (year + d < a || year + d > b) return;
  year += d; drawYear();
}
$("yPrev").onclick = () => turnYear(-1);
$("yNext").onclick = () => turnYear(1);

// Days in a row with something in them, ending today (or yesterday: today is not over yet).
export function streak(byDay, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (!byDay.has(keyOf(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (byDay.has(keyOf(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function drawYear() {
  const byDay = new Map(), grid = $("yGrid"), tip = $("yFoot"), now = keyOf(new Date()), [a, b] = span();
  for (const w of api.wins()) { const k = keyOf(new Date(w.createdAt)); byDay.has(k) ? byDay.get(k).push(w) : byDay.set(k, [w]); }
  const total = [...byDay].filter(([k]) => Math.floor(k / 10000) === year).reduce((n, [, ws]) => n + ws.length, 0), run = streak(byDay);
  $("yTitle").textContent = year;
  $("yPrev").disabled = year <= a; $("yNext").disabled = year >= b;
  $("yStats").textContent = plural(total, "win") + (run > 1 && year === new Date().getFullYear() ? `, ${run} days in a row` : "");
  const rest = total ? "darker is more. click a day to turn to it" : "nothing in this year yet";
  tip.textContent = rest;
  grid.replaceChildren(make("span"), ...Array.from({ length: 31 }, (_, i) => make("span", "yNum", (i + 1) % 5 && i ? "" : i + 1)));
  for (let m = 0; m < 12; m++) {
    grid.append(make("span", "yMonth", MONTHS[m].slice(0, 3)));
    const last = new Date(year, m + 1, 0).getDate();
    for (let day = 1; day <= 31; day++) {
      if (day > last) { grid.append(make("span")); continue; }
      const d = new Date(year, m, day, 12), k = keyOf(d), ws = byDay.get(k);
      const c = make(ws ? "button" : "span", "yDay");
      if (k > now) c.classList.add("ahead");
      if (k === now) c.classList.add("today");
      const label = `${words(d).replace(/ \d{4}$/, "")}: ${ws ? plural(ws.length, "win") : "nothing written"}`;
      const said = ws?.find((w) => w.text)?.text.replace(/\s+/g, " ");
      const showTip = () => { tip.textContent = label + (said ? ` \u2013 ${said.length > 60 ? said.slice(0, 58) + "\u2026" : said}` : ""); };
      if (ws) {
        c.type = "button"; c.dataset.n = Math.min(3, ws.length); c.setAttribute("aria-label", label);
        c.onclick = () => pick(ws[0]);
        c.onfocus = showTip;
      }
      if (k <= now) { c.onmouseenter = showTip; c.onmouseleave = () => { tip.textContent = rest; }; }
      grid.append(c);
    }
  }
}
