// Days as "YYYY-MM-DD" in local time, and what a habit's ticks add up to. No page in here, so it can be tested on its own.
const pad = (n) => String(n).padStart(2, "0");
export const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
export const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
                       "september", "october", "november", "december"];
export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const date = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); };   // noon: clock changes cannot move it
export const shift = (k, n) => { const d = date(k); d.setDate(d.getDate() + n); return key(d); };
export const today = () => key(new Date());
export const monday = (k) => shift(k, -((date(k).getDay() + 6) % 7));
export const inWeek = (days, k) => { const m = monday(k); let n = 0; for (let i = 0; i < 7; i++) if (days[shift(m, i)]) n++; return n; };

// A daily habit counts days in a row; "3 times a week" counts weeks in a row that got there.
// Today, or this week, is not over yet: it adds to the run but never breaks it.
export function streak(h, now = today()) {
  let n = 0;
  if (h.goal >= 7) {
    let k = h.days[now] ? now : shift(now, -1);
    while (h.days[k]) { n++; k = shift(k, -1); }
    return { n, unit: "day" };
  }
  let w = monday(now);
  if (inWeek(h.days, w) >= h.goal) n++;
  for (w = shift(w, -7); inWeek(h.days, w) >= h.goal; w = shift(w, -7)) n++;
  return { n, unit: "week" };
}
export function best(h) {                            // the longest run of days there has been
  let top = 0;
  for (const k of Object.keys(h.days)) {
    if (h.days[shift(k, -1)]) continue;
    let n = 1; while (h.days[shift(k, n)]) n++;
    top = Math.max(top, n);
  }
  return top;
}

// ---------------------------------------------------------------- what the ticks say
export function started(h) {                         // the first day it counts: when it was made, or its first tick if that is earlier
  const made = key(new Date(h.createdAt)), first = Object.keys(h.days).sort()[0];
  return first && first < made ? first : made;
}
// The last n weeks, oldest first: how much of what was planned got done. More ticks than planned do not make up for another habit.
export function weekly(habits, n = 12, now = today()) {
  return Array.from({ length: n }, (_, i) => {
    const week = shift(monday(now), -7 * (n - 1 - i)), hs = habits.filter((h) => started(h) <= shift(week, 6));
    const need = hs.reduce((s, h) => s + h.goal, 0), got = hs.reduce((s, h) => s + Math.min(h.goal, inWeek(h.days, week)), 0);
    return { week, got, need, share: need ? got / need : null, now: i === n - 1 };
  });
}
// The weekday most gets done on, once there are three weeks to go by. null if none stands out.
export function bestWeekday(habits, now = today()) {
  const from = habits.map(started).sort()[0];
  if (!from || from > shift(now, -20)) return null;
  const sum = Array(7).fill(0), seen = Array(7).fill(0);
  for (let i = 1, k = shift(now, -1); i <= 84 && k >= from; i++, k = shift(k, -1)) {
    const d = date(k).getDay(), hs = habits.filter((h) => started(h) <= k);
    seen[d] += hs.length; sum[d] += hs.filter((h) => h.days[k]).length;
  }
  const rate = sum.map((s, d) => ({ d, r: seen[d] ? s / seen[d] : 0 })).sort((a, b) => b.r - a.r);
  return rate[0].r - rate[1].r >= 0.03 ? { day: rate[0].d, share: rate[0].r } : null;
}
// The habit whose days had the better mood, if the gap is a clear one and there are at least five days on either side.
export function moodWith(habits, moods) {
  let top = null;
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  for (const h of habits) {
    const from = started(h), on = [], off = [];
    for (const [k, v] of Object.entries(moods)) if (k >= from) (h.days[k] ? on : off).push(v);
    if (on.length < 5 || off.length < 5) continue;
    const gap = mean(on) - mean(off);
    if (gap >= 0.5 && (!top || gap > top.gap)) top = { habit: h, gap, on: mean(on), off: mean(off) };
  }
  return top;
}
