// Images d'aperçu pour les réseaux sociaux : capture 1200×630 du haut de chaque page, en thème
// clair, enregistrée dans web/og/<page>.jpg. Lancé pendant le déploiement (pages.yml).
//
//   python -m http.server 8765 --directory web &   puis
//   CHROME=/chemin/vers/chrome BASE=http://127.0.0.1:8765 node tools/og.mjs
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME ?? "google-chrome";
const BASE = process.env.BASE ?? "http://127.0.0.1:8765";
const PORT = 9556;
const pages = readdirSync("web").filter((f) => f.endsWith(".html") && f !== "mentions.html");
mkdirSync("web/og", { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, "--no-sandbox", "--hide-scrollbars",
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "og-"))}`, "about:blank"], { stdio: "ignore" });
let cibles;
for (let i = 0; i < 150 && !cibles; i++) {
  await sleep(200);
  cibles = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => null);
}
const ws = new WebSocket(cibles.find((p) => p.type === "page").webSocketDebuggerUrl);
let id = 0;
const wait = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); } };
await new Promise((r) => (ws.onopen = r));
const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await cmd("Page.enable");
await cmd("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
await cmd("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });

for (const p of pages) {
  await cmd("Page.navigate", { url: `${BASE}/${p}` });
  await sleep(2500);
  const shot = await cmd("Page.captureScreenshot", { format: "jpeg", quality: 82 });
  writeFileSync(`web/og/${p.replace(/\.html$/, ".jpg")}`, Buffer.from(shot.data, "base64"));
  console.log(`og/${p.replace(/\.html$/, ".jpg")}`);
}
ws.close();
chrome.kill();
process.exit(0);
