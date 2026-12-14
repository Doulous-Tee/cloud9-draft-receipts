// Minimal Chrome DevTools Protocol driver for screenshots / smoke tests (no dependencies).
// Usage: node scripts/cdp-shot.mjs <url> <out.png> [js-to-run-before-shot] [width] [height]
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
const [url, out, js = "", w = "1400", h = "900"] = process.argv.slice(2);
const port = 9333 + Math.floor(Math.random() * 500);
const chrome = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--window-size=" + w + "," + h, "--user-data-dir=/tmp/c9chrome-" + port, "--disable-application-cache", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50; i++) {
  try { const list = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); const page = list.find((t) => t.type === "page"); if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; } } catch {}
  await sleep(200);
}
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === "Runtime.consoleAPICalled") console.log("[console]", msg.params.args.map((a) => a.value ?? a.description).join(" "));
  if (msg.method === "Log.entryAdded") console.log("[log]", msg.params.entry.level, msg.params.entry.text, msg.params.entry.url || "");
  if (msg.method === "Runtime.exceptionThrown") console.log("[exception]", msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Runtime.enable");
await send("Log.enable");
await send("Emulation.setDeviceMetricsOverride", { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url });
await sleep(Number(process.env.WAIT_MS || 4000));
if (js) { const r = await send("Runtime.evaluate", { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.result?.value !== undefined) console.log("[eval]", JSON.stringify(r.result.result.value)); if (r.result?.exceptionDetails) console.log("[eval-error]", r.result.exceptionDetails.exception?.description); await sleep(700); }
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(out, Buffer.from(shot.result.data, "base64"));
ws.close(); chrome.kill();
process.exit(0);
