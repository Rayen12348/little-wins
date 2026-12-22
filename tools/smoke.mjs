// Opens a built app with an empty diary, keeps one win in it, and checks that the win is on the page and on the disk.
import { spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const [exe, shot = "smoke.png"] = process.argv.slice(2), dir = fs.mkdtempSync(path.join(os.tmpdir(), "wins-")), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const app = spawn(exe, ["--remote-debugging-port=9555", ...(process.platform === "linux" ? ["--no-sandbox"] : [])], { env: { ...process.env, LITTLE_WINS_DIR: path.join(dir, "diary"), LITTLE_WINS_PROFILE: path.join(dir, "profile") }, stdio: "inherit" });
const end = (code, say) => { console.log(say); app.kill(); setTimeout(() => process.exit(code), 500); };
setTimeout(() => end(1, "FAILED: nothing after 60 seconds"), 60000).unref();
let page; while (!page) { await wait(500); page = await fetch("http://127.0.0.1:9555/json").then((r) => r.json()).then((l) => l.find((t) => t.url.startsWith("wins://")), () => null); }
const ws = new WebSocket(page.webSocketDebuggerUrl), open = new Map(); let n = 0; await new Promise((r) => (ws.onopen = r));
ws.onmessage = (m) => { const d = JSON.parse(m.data); open.get(d.id)?.(d.result); };
const send = (method, params = {}) => new Promise((r) => { open.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async (js) => { const r = await send("Runtime.evaluate", { expression: `(async()=>{${js}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
try {
  while (!(await run("return !!window.__lwa"))) await wait(300);
  await run("await desktop.add({ text: 'it opens here too' })"); await wait(6000);
  const seen = await run("return (await desktop.list()).filter((w) => w.text === 'it opens here too').length"), files = fs.readdirSync(path.join(dir, "diary"), { recursive: true }).filter((f) => f.endsWith(".json")), look = await run("return document.body.className + ' | ' + document.title");
  const pic = await send("Page.captureScreenshot"); if (pic?.data) fs.writeFileSync(shot, Buffer.from(pic.data, "base64"));
  end(seen === 1 && files.length ? 0 : 1, `${seen === 1 && files.length ? "OK" : "FAILED"}: ${seen} win of ours, files ${files}, ${look}`);
} catch (e) { end(1, "FAILED: " + e.message); }
