// Test de bout en bout du survol des graphiques, dans un vrai Chrome (protocole DevTools).
// Vérifie que l'infobulle apparaît, au premier plan (rattachée à <body>), dans la fenêtre, et
// qu'elle ne fait apparaître aucune barre de défilement (ce qui faisait sauter le graphique).
//
//   python -m http.server 8765 --directory web &   puis
//   CHROME=/chemin/vers/chrome BASE=http://127.0.0.1:8765 node web/tests/survol.e2e.mjs
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = process.env.CHROME ?? "google-chrome";
const BASE = process.env.BASE ?? "http://127.0.0.1:8765";
const PORT = 9555;
const CAS = [
  ["argent.html", "#sankey path.ribbon"],
  ["argent.html", "#carte-dep rect.tm-case"],
  ["fonction.html?f=GF07", "#sankey path.ribbon"],
  ["fonction.html?f=GF07", "#metiers-graphe rect.bar"],
  ["dette.html", "#chart-dette rect[fill=transparent]"],
  ["etranger.html", "#pays rect.bar"],
  ["ue.html", "#pays rect.bar"],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, "--no-sandbox",
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "survol-"))}`, "--window-size=1200,900", "about:blank"], { stdio: "ignore" });
let pages;
for (let i = 0; i < 150 && !pages; i++) {
  await sleep(200);
  pages = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => null);
}
const ws = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
let id = 0;
const wait = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); } };
await new Promise((r) => (ws.onopen = r));
const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await cmd("Runtime.evaluate", { expression, returnByValue: true })).result.value;
await cmd("Page.enable");
await cmd("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });

let echecs = 0;
for (const [page, cible] of CAS) {
  let sel = cible;
  await cmd("Page.navigate", { url: `${BASE}/${page}` });
  let pret = false;
  for (let i = 0; i < 40 && !pret; i++) { await sleep(250); pret = await ev(`!!document.querySelector(${JSON.stringify(sel)})`); }
  if (!pret) { console.log(`ÉCHEC ${page} ${sel} : élément introuvable`); echecs++; continue; }
  // cible : la plus grande marque correspondante (un ruban fin se raterait à la souris)
  await ev(`(() => { const t = [...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => [e, e.getBoundingClientRect()]).sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height)[0][0]; t.setAttribute("data-cible", "1"); })()`);
  sel = "[data-cible]";
  const avant = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: "center" }); return [document.scrollingElement.scrollWidth, e.closest(".chart-box").scrollWidth - e.closest(".chart-box").clientWidth]; })()`);
  await sleep(200);
  const [x, y] = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + Math.min(r.width / 2, 40), r.y + r.height / 2]; })()`);
  for (let k = 0; k < 4; k++) { await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + k * 2, y }); await sleep(80); }
  const etat = await ev(`(() => {
    const t = [...document.querySelectorAll(".tip")].find((n) => !n.hidden);
    const box = document.querySelector(${JSON.stringify(sel)}).closest(".chart-box");
    if (!t) return { erreur: "aucune infobulle visible" };
    const r = t.getBoundingClientRect();
    return { parent: t.parentElement.tagName, z: +getComputedStyle(t).zIndex, pos: getComputedStyle(t).position,
      dedans: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
      page: document.scrollingElement.scrollWidth, boite: box.scrollWidth - box.clientWidth };
  })()`);
  const pb = etat.erreur ? [etat.erreur] : [
    etat.parent !== "BODY" && `infobulle dans ${etat.parent}, pas au premier plan`,
    etat.pos !== "fixed" && `position ${etat.pos}`,
    !etat.dedans && "infobulle hors de la fenêtre",
    etat.page > avant[0] && "barre de défilement horizontale ajoutée à la page",
    etat.boite > avant[1] && "barre de défilement ajoutée au cadre du graphique",
  ].filter(Boolean);
  console.log(`${pb.length ? "ÉCHEC" : "ok   "} ${page} ${cible}${pb.length ? ` : ${pb.join(" ; ")}` : ""}`);
  echecs += pb.length ? 1 : 0;
}
ws.close();
chrome.kill();
process.exit(echecs ? 1 : 0);
