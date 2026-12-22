// What `little-wins ...` on the command line means. Also used when a second launch talks to the running app.
"use strict";
const path = require("node:path");

const HELP = `little-wins                 open the diary (or bring it to the front)
little-wins --quick         one box for anything: a to-do, a win, a note, a habit to tick
little-wins --write         write a win
little-wins --clip          keep the picture or text on the clipboard
little-wins --snap          select part of the screen and keep it
little-wins --add "text"    keep a line of text without opening anything
little-wins --todo "text"   put something on today's list
little-wins --note "text"   keep a note
little-wins --tick "habit"  tick a habit for today
little-wins --today         open at today (also --notes, --habits)
little-wins --music         play or lift the record that is on
little-wins --find          search the diary
little-wins --random        show a win from the past
little-wins --toggle        show or hide the window
little-wins --hidden        start in the tray
little-wins picture.png ... keep these pictures`;

function parse(argv, cwd) {
  const out = { cmd: "open", files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (["--add", "--todo", "--note", "--tick"].includes(a)) { out.cmd = a.slice(2); out.text = argv[++i] ?? ""; }
    else if (["--write", "--clip", "--snap", "--find", "--quick", "--music", "--random", "--today", "--notes", "--habits", "--toggle", "--hidden", "--quit", "--help"].includes(a)) out.cmd = a.slice(2);
    else if (!a.startsWith("-") && /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(a)) out.files.push(path.resolve(cwd, a));
  }
  if (out.files.length) out.cmd = "files";
  return out;
}
module.exports = { parse, HELP };
