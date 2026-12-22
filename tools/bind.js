// Binds the four notebooks in old leather: draws app/art/old/<colour>-{open,open-plain,cover}.webp.
// Run when the drawing in bind.html changes (with colours after it, only those):  electron43 --ozone-platform=headless tools/bind.js [red tan ...]
"use strict";
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs"), path = require("node:path");
const all = ["black", "navy", "red", "green", "tan"], asked = process.argv.filter((a) => all.includes(a));
const out = path.join(__dirname, "../app/art/old");
app.setPath("userData", path.join(app.getPath("temp"), "little-wins-bind-" + process.pid));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { webSecurity: false } });      // it only ever opens bind.html, which reads the leather textures beside it
  await w.loadFile(path.join(__dirname, "bind.html"));
  fs.mkdirSync(out, { recursive: true });
  for (const color of asked.length ? asked : all) for (const [name, url] of Object.entries(await w.webContents.executeJavaScript(`bind(${JSON.stringify(color)})`))) fs.writeFileSync(path.join(out, `${color}-${name}.webp`), Buffer.from(url.split(",")[1], "base64"));
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
