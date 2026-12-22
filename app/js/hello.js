// First open: a slip of paper beside the shut book says hello, lets you name the notebook and pick its cover
// and writing, and says where wins are kept.
import { $, prefs } from "./util.js";
import { stamp } from "./book.js";
import { coverButtons, fontButtons, markLook } from "./look.js";

const el = $("hello"), name = $("hName"), main = $("hMain");
let api = null;

export const greeting = () => !el.hidden;

async function fill() {
  $("hCovers").replaceChildren(...(await coverButtons()));
  $("hFonts").replaceChildren(...fontButtons(fill));
  markLook();
}

function done() {
  if (el.hidden) return;
  prefs.set("welcomed", true);
  prefs.set("name", name.value.trim());
  el.hidden = true;
  document.body.classList.remove("greeting");
  api.done();
}

export async function hello(a) {
  api = a;
  if (prefs.get("welcomed", false)) return;
  name.value = prefs.get("name", "");
  el.hidden = false;
  document.body.classList.add("greeting");
  await fill();
}

name.addEventListener("input", () => { prefs.set("name", name.value.trim()); stamp(); });
name.addEventListener("keydown", (e) => { if (e.key === "Enter") main.click(); e.stopPropagation(); });
main.addEventListener("click", () => { done(); api.open(); });
