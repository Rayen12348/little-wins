// Today: how it was, what there is to do, the habits for the day and what went well. Earlier days can be looked at and filled in.
import { plan, live, act, make, button, redraw, gotoSection, fresh, takeTodo } from "./sections.js";
import { DAYS, MONTHS, date, key, shift, today, streak, inWeek } from "./days.js";

let api = null, day = null;                           // day: null is always the real today
export const initToday = (a) => { api = a; };
export function showDay(k) { day = k && k !== today() ? k : null; }

export const MOODS = ["rough", "low", "okay", "good", "great"];
const MOUTH = ["M7 17.2 Q12 11.5 17 17.2", "M8 16.6 Q12 13.8 16 16.6", "M8 15.6 L16 15.6", "M8 14.6 Q12 18 16 14.6", "M7 13.6 Q12 20.5 17 13.6 Z"];
const NS = "http://www.w3.org/2000/svg";
const svg = (paths) => {
  const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  for (const d of paths) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); s.append(p); }
  return s;
};
export const face = (n) => svg(["M12 2.6 C17.6 2.4 21.6 6.6 21.4 12.2 C21.2 17.8 17.2 21.6 11.8 21.4 C6.4 21.2 2.5 17.3 2.6 11.8 C2.7 6.6 6.6 2.8 12.6 2.7", "M8.6 8.6 L8.7 10.4", "M15.3 8.5 L15.2 10.4", MOUTH[n - 1]]);
export const tickMark = (now) => {                    // now: just ticked, so the pen is seen drawing it
  const s = svg(["M4.5 13 C6.5 14.6 8.2 16.8 9.6 19.4 C12 13 15.6 7.8 20.4 4"]);
  if (now) { s.firstChild.setAttribute("pathLength", 1); s.classList.add("drawn"); }
  return s;
};

export function drawToday(L, R) {
  const now = today(), k = day || now, d = date(k), isNow = k === now;
  // ---- left: the day, the mood, the list
  const head = make("div", "sHead");
  head.append(make("div", "month", DAYS[d.getDay()]),
    button("arrow", "\u2190", () => { showDay(shift(k, -1)); redraw(); }, "the day before"),
    make("span", "sDate", `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}${d.getFullYear() === new Date().getFullYear() ? "" : " " + d.getFullYear()}`));
  const next = button("arrow", "\u2192", () => { showDay(shift(k, 1)); redraw(); }, "the day after"); next.disabled = isNow;
  head.append(next);

  const mood = make("div", "moods");
  mood.append(make("span", "sLabel", isNow ? "how is it going?" : "how was it?"));
  const row = make("div", "faces");
  MOODS.forEach((name, i) => {
    const b = button("face", null, () => act("mood", k, plan.moods[k] === i + 1 ? 0 : i + 1), name);
    b.append(face(i + 1)); b.setAttribute("aria-pressed", plan.moods[k] === i + 1);
    if (plan.moods[k] === i + 1 && fresh.has("mood" + k)) b.classList.add("pop");
    row.append(b);
  });
  mood.append(row);

  const list = make("div", "todos"); list.dataset.scroll = "todos";
  const todos = isNow ? plan.todos.filter((t) => !t.doneOn || t.doneOn === now) : plan.todos.filter((t) => t.doneOn === k);
  todos.sort((a, b) => !!a.doneOn - !!b.doneOn);
  for (const t of todos) list.append(todoRow(t, now));
  if (isNow) {
    const add = make("div", "todo"), f = make("input", "sField");
    f.type = "text"; f.maxLength = 300; f.placeholder = todos.length ? "and\u2026" : "something to do"; f.dataset.keep = "todo-new"; f.setAttribute("aria-label", "New to-do");
    f.onkeydown = async (e) => { if (e.key !== "Enter" || !f.value.trim()) return; const text = f.value; f.value = ""; if (!(await act("addTodo", text))) document.querySelector('[data-keep="todo-new"]').value = text; };
    f.onblur = () => { if (f.isConnected && f.value.trim()) { const text = f.value; f.value = ""; act("addTodo", text); } };
    add.append(make("span", "box ghost"), f); list.append(add);
  } else if (!todos.length) list.append(make("div", "sFaint", "nothing was ticked off"));
  const label = make("div", "sLabel split"); label.append(make("span", "", isNow ? "to do" : "got done"));
  if (!isNow) label.append(button("link", "back to today", () => { showDay(null); redraw(); }));
  L.replaceChildren(head, mood, label, list);

  // ---- right: habits, and what went well
  const habits = make("div", "dayHabits"); habits.dataset.scroll = "dayHabits";
  const hs = live(), done = hs.filter((h) => h.days[k]).length;
  for (const h of hs) habits.append(habitRow(h, k));
  if (!hs.length) habits.append(make("div", "sFaint", "no habits yet."), button("link", "start one", () => gotoSection("habits")));
  const hHead = make("div", "sLabel", "habits");
  if (hs.length) hHead.append(make("span", "sCount", `${done} of ${hs.length}`));

  const wins = api.wins().filter((w) => key(new Date(w.createdAt)) === k), box = make("div", "dayWins");
  for (const w of wins.slice(-3)) box.append(button("winLine", (w.star ? "\u2605 " : "") + (w.text.split("\n")[0] || "a picture"), () => api.goTo(w), "turn to it"));
  if (wins.length > 3) box.append(make("div", "sFaint", `and ${wins.length - 3} more`));
  if (isNow) box.append(button("link", wins.length ? "write another" : "write a win", () => api.writeWin()));
  else if (!wins.length) box.append(make("div", "sFaint", "nothing written"));
  R.replaceChildren(hHead, habits, make("div", "sLabel", "went well"), box);
  if (hs.length && done === hs.length) R.append(make("div", "stamped" + (fresh.has("all") ? " slam" : ""), "all done"));
}

function todoRow(t, now) {
  const r = make("div", "todo" + (t.doneOn ? " done" : "")), box = button("box", null, () => act("editTodo", t.id, { doneOn: t.doneOn ? null : now }), t.doneOn ? "not done after all" : "done");
  box.setAttribute("aria-pressed", !!t.doneOn);
  if (t.doneOn) box.append(tickMark(fresh.has(t.id)));
  const f = make("input", "sField"); f.type = "text"; f.maxLength = 300; f.value = f.title = t.text; f.dataset.keep = "todo-" + t.id; f.setAttribute("aria-label", "To-do");
  f.onkeydown = (e) => { if (e.key === "Enter") f.blur(); };
  f.onchange = () => (f.value.trim() ? act("editTodo", t.id, { text: f.value }) : takeTodo(t));
  r.append(box, f);
  const made = key(new Date(t.createdAt));
  if (t.doneOn) r.append(button("link", "keep as a win", () => api.keepText(t.text), "write this in the wins"));
  else if (made < now) r.append(make("span", "since", `since ${DAYS[date(made).getDay()].slice(0, 3)} ${+made.slice(8)}`));
  r.append(button("cross", "\u00d7", () => takeTodo(t), "take it off the list"));
  return r;
}
function habitRow(h, k) {
  const on = !!h.days[k], r = button("dayHabit", null, () => act("tick", h.id, k, !on)), s = streak(h), week = make("span", "dots");
  r.setAttribute("aria-pressed", on);
  const box = make("span", "box"); if (on) box.append(tickMark(fresh.has(h.id + k)));
  for (let i = 6; i >= 0; i--) week.append(make("span", h.days[shift(k, -i)] ? "dot on" : "dot"));
  week.title = "the last seven days";
  r.append(box, make("span", "hName", h.name), make("span", "sRun", h.goal < 7 ? `${inWeek(h.days, k)} of ${h.goal} that week`.replace("that", k >= shift(today(), -((date(today()).getDay() + 6) % 7)) ? "this" : "that") : s.n > 1 ? `${s.n} days` : ""), week);
  return r;
}
