import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/dette-sim.js";
import "../js/eventail.js";

const { scenario, eventail, NOMMES } = globalThis.FinsimEventail;
const depart = { annee: 2026, dette: 119, pib: 3020, tauxApparent: 2.2, deficitPrimaire: 2.8 };

test("bandes ordonnées et entonnoir qui s'ouvre", () => {
  const e = eventail({ depart, soldes: { strict: -60, annonce: 140 } });
  e.annees.forEach((_, i) => assert.ok(e.p10[i] <= e.p25[i] && e.p25[i] <= e.p50[i] && e.p50[i] <= e.p75[i] && e.p75[i] <= e.p90[i]));
  assert.ok(e.p90.at(-1) - e.p10.at(-1) > e.p90[0] - e.p10[0]);
  assert.equal(e.n, 135);
});

test("plus d'économies réalisées : moins de dette", () => {
  const p = { depart, soldes: { strict: 0, annonce: 150 } };
  const a = scenario(p, { ...NOMMES.central, realisation: 0 }).at(-1).dette;
  const b = scenario(p, { ...NOMMES.central, realisation: 1 }).at(-1).dette;
  assert.ok(b < a - 10);
});

test("programme qui creuse le déficit : déficit primaire plus haut", () => {
  const l = scenario({ depart, soldes: { strict: -90, annonce: -90 } }, NOMMES.central);
  assert.ok(l.at(-1).deficitPrimaire > depart.deficitPrimaire + 2.5);
});

test("avec un centre, la réalisation 0,5 donne le centre", () => {
  const { scenario, NOMMES } = globalThis.FinsimEventail;
  const depart = { annee: 2026, dette: 116, deficit: 5.4, interets: 1.9, pib: 3000 };
  const avec = scenario({ depart, soldes: { strict: -100, centre: -90, annonce: 50 } }, NOMMES.central);
  const fixe = scenario({ depart, soldes: { strict: -90, annonce: -90 } }, NOMMES.central);
  assert.deepEqual(avec, fixe);
});
