// Habits: a month across both pages, one line a habit, days 1 to 12 on the left and the rest on the right.
import { plan, live, act, make, button, redraw, gotoSection, showDay, fresh, takeHabit, putAway } from "./sections.js";
import { MONTHS, DAYS, today, streak, best, date, weekly, bestWeekday, moodWith } from "./days.js";
import { face, tickMark, MOODS } from "./today.js";

let month = null, edit = null;           // month: "YYYY-MM", null is this one. edit: a habit's id, or "away" for the ones put away
export const initHabits = () => {};
const step = (m, n) => { const [y, mo] = m.split("-").map(Number), d = new Date(y, mo - 1 + n, 15); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export function drawHabits(L, R) {
  const now = today(), m = month || now.slice(0, 7), [y, mo] = m.split("-").map(Number), last = new Date(y, mo, 0).getDate(), hs = live();
  const dayOf = (d) => `${m}-${String(d).padStart(2, "0")}`;
  const head = make("div", "sHead");
  head.append(make("div", "month", MONTHS[mo - 1]), button("arrow", "\u2190", () => { month = step(m, -1); redraw(); }, "the month before"),
    make("span", "sDate", y), button("arrow", "\u2192", () => { month = step(m, 1); redraw(); }, "the month after"));
  head.lastChild.disabled = m >= now.slice(0, 7);

  const grids = [[1, 12], [13, 31]].map(([a, b], side) => {
    const g = make("div", "hGrid " + (side ? "gr" : "gl"));
    if (!side) g.append(make("span"));
    for (let d = a; d <= b; d++) {
      if (d > last) { g.append(make("span")); continue; }
      const c = button("dayNum" + (dayOf(d) === now ? " now" : "") + ([0, 6].includes(date(dayOf(d)).getDay()) ? " rest" : ""), String(d),
        () => { showDay(dayOf(d)); gotoSection("today"); }, `${DAYS[date(dayOf(d)).getDay()]} ${d}: open this day`);
      c.disabled = dayOf(d) > now; g.append(c);
    }
    if (side) g.append(make("span", "dayNum", "run"));
    if (!side) g.append(make("span", "rowName mood", "mood"));
    for (let d = a; d <= b; d++) {
      const v = d <= last && plan.moods[dayOf(d)], c = make("span", "cell mood");
      if (v) { c.append(face(v)); c.title = `${d} ${MONTHS[mo - 1]}: ${MOODS[v - 1]}`; }
      g.append(c);
    }
    if (side) g.append(make("span"));
    for (const h of hs) {
      if (!side) g.append(button("rowName", h.name, () => { edit = edit === h.id ? null : h.id; redraw(); }, `${h.name}: change it`));
      for (let d = a; d <= b; d++) {
        if (d > last) { g.append(make("span")); continue; }
        const k = dayOf(d), on = !!h.days[k];
        const c = button("cell" + (k === now ? " now" : ""), null, () => act("tick", h.id, k, !on), `${h.name}, ${d} ${MONTHS[mo - 1]}`);
        c.setAttribute("aria-pressed", on); c.disabled = k > now;
        if (on) c.append(tickMark(fresh.has(h.id + k)));
        g.append(c);
      }
      if (side) { const s = streak(h), r = make("span", "hRun", s.n ? `${s.n}${s.unit[0]}` : "\u2013"); r.title = `${s.n} ${s.unit}${s.n === 1 ? "" : "s"} in a row now, ${best(h)} days at best`; g.append(r); }
    }
    return g;
  });

  const add = make("input", "sField hNew"); add.type = "text"; add.maxLength = 40; add.placeholder = hs.length ? "+ another habit" : "+ a habit to keep, then enter"; add.dataset.keep = "habit-new"; add.setAttribute("aria-label", "New habit");
  add.onkeydown = async (e) => { if (e.key !== "Enter" || !add.value.trim()) return; const v = add.value; add.value = ""; if (!(await act("addHabit", v, 7))) document.querySelector('[data-keep="habit-new"]').value = v; };
  L.replaceChildren(head, grids[0]);
  if (!hs.length) {                                   // a first one is a click away
    const s = make("div", "starters");
    s.append(make("div", "sFaint", "or start with one of these:"), ...STARTERS.map((n) => button("link", "+ " + n, () => act("addHabit", n, 7))));
    L.append(s);
  }
  if (hs.length < 14) hs.length ? L.append(add) : grids[0].after(add);                  // fourteen lines fill the page

  const top = make("div", "sHead right"), past = Array.from({ length: last }, (_, i) => dayOf(i + 1)).filter((k) => k <= now);
  const ticks = hs.reduce((n, h) => n + past.filter((k) => h.days[k]).length, 0);
  top.append(make("span", "sFaint", ticks ? `${ticks} ${ticks === 1 ? "tick" : "ticks"} this month` : ""));
  const away = plan.habits.filter((h) => h.archived);
  if (away.length) top.append(button("link", `put away (${away.length})`, () => { edit = edit === "away" ? null : "away"; redraw(); }));
  R.replaceChildren(top, grids[1]);
  if (hs.length && hs.length <= 7 && hs.some((h) => Object.keys(h.days).length)) { L.append(weeksChart(hs)); R.append(sayings(hs)); }

  const h = hs.find((x) => x.id === edit);
  if (h) L.append(slip(h)); else if (edit === "away" && away.length) R.append(awaySlip(away)); else edit = null;
}
const STARTERS = ["drink water", "read a little", "move for 20 minutes", "in bed by eleven"];
const dm = (k) => `${+k.slice(8)} ${MONTHS[+k.slice(5, 7) - 1].slice(0, 3)}`, pct = (v) => Math.round(v * 100) + "%";
// Week by week: how much of what was planned got done. One bar a week, the open one lighter; pointing at a bar says it in words.
function weeksChart(hs) {
  const ws = weekly(hs), box = make("div", "weeks"), bars = make("div", "wBars"), foot = make("div", "wFoot sFaint");
  const first = ws.findIndex((w) => w.share !== null), rest = () => foot.replaceChildren(make("span", "", dm(ws[0].week)), make("span", "", "this week"));
  for (const w of ws) {
    const b = make("div", "wBar" + (w.now ? " now" : "")), says = w.share === null ? "not started yet" : `${w.got} of ${w.need} done, ${pct(w.share)}${w.now ? " so far" : ""}`;
    const f = make("i"); f.style.height = pct(w.share || 0); b.append(f);
    b.tabIndex = w.share === null ? -1 : 0; b.setAttribute("role", "img"); b.setAttribute("aria-label", `week of ${dm(w.week)}: ${says}`);
    b.onmouseenter = b.onfocus = () => foot.replaceChildren(make("span", "", `week of ${dm(w.week)}: ${says}`));
    b.onmouseleave = b.onblur = rest;
    bars.append(b);
  }
  rest();
  if (first < 0) return box;
  box.append(make("div", "sLabel", "kept, week by week"), bars, foot);
  return box;
}
function sayings(hs) {
  const box = make("div", "sayings"), ws = weekly(hs), w = ws.at(-1), say = (big, small) => { const r = make("div", "saying"); r.append(make("span", "big", big), make("span", "", small)); box.append(r); };
  say(`${w.got} of ${w.need}`, "done this week");
  const run = hs.map((h) => ({ h, s: streak(h) })).filter((x) => x.s.n > 1).sort((a, b) => b.s.n * (b.s.unit === "week" ? 7 : 1) - a.s.n * (a.s.unit === "week" ? 7 : 1))[0];
  if (run) say(`${run.s.n} ${run.s.unit}s`, `in a row: ${run.h.name}`);
  const d = bestWeekday(hs); if (d) say(DAYS[d.day], `is your strongest day, ${pct(d.share)}`);
  const m = moodWith(hs, plan.moods); if (m) say(`${m.on.toFixed(1)} against ${m.off.toFixed(1)}`, `mood out of 5 on days with ${m.habit.name}, and without`);
  return box;
}
const close = () => button("cross", "\u00d7", () => { edit = null; redraw(); }, "close");
function slip(h) {
  const s = make("div", "slip"), nm = make("input", "sField"); nm.type = "text"; nm.maxLength = 40; nm.value = h.name; nm.dataset.keep = "habit-name"; nm.setAttribute("aria-label", "Name");
  nm.onkeydown = (e) => { if (e.key === "Enter") nm.blur(); };
  nm.onchange = () => act("editHabit", h.id, { name: nm.value });
  const top = make("div", "slipRow"); top.append(nm, close());
  const g = make("div", "slipRow");
  g.append(make("span", "sLabel", "per week"));
  for (let i = 1; i <= 7; i++) { const b = button("lopt", String(i), () => act("editHabit", h.id, { goal: i }), i === 7 ? "every day" : `${i} times a week`); b.classList.toggle("on", h.goal === i); g.append(b); }
  const r = make("div", "slipRow");
  r.append(button("lopt", "up", () => act("editHabit", h.id, { move: -1 })), button("lopt", "down", () => act("editHabit", h.id, { move: 1 })),
    button("lopt", "put away", () => { edit = null; putAway(h); }, "stop showing it; its ticks are kept"));
  s.append(top, g, r);
  return s;
}
function awaySlip(hs) {
  const s = make("div", "slip"), top = make("div", "slipRow"); top.append(make("span", "sLabel", "put away"), close()); s.append(top);
  for (const h of hs) {
    const r = make("div", "slipRow"); r.append(make("span", "hName", h.name), button("lopt", "bring back", () => act("editHabit", h.id, { archived: false })));
    r.append(button("lopt", "remove", () => takeHabit(h), "and all its ticks"));
    s.append(r);
  }
  return s;
}
