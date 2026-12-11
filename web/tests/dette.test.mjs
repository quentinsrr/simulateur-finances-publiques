import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/dette-sim.js";

const { trajectoire } = globalThis.FinsimDette;
const base = {
  depart: { annee: 2025, dette: 100, pib: 3000, tauxApparent: 2, deficitPrimaire: 0 },
  croissance: 0, inflation: 0, productivite: 0, tauxMarche: 2, maturite: 8, effort: 0, plancher: -5,
  choc: 0, fraude: 0, multiplicateur: 0, horizon: 10,
};

test("r = g et solde primaire nul : le ratio ne bouge pas", () => {
  const t = trajectoire({ ...base, croissance: 2, depart: { ...base.depart } });
  for (const l of t.lignes) assert.ok(Math.abs(l.dette - 100) < 1e-9);
  assert.ok(t.stabilisee);
});

test("r > g sans excédent : la dette augmente de l'effet boule de neige", () => {
  const t = trajectoire(base);
  assert.ok(Math.abs(t.lignes[0].dette - 102) < 1e-9); // 100 × 1,02
});

test("l'effort s'arrête au plancher de déficit primaire", () => {
  const t = trajectoire({ ...base, depart: { ...base.depart, deficitPrimaire: 1 }, effort: 0.4, plancher: 0 });
  assert.deepEqual(t.lignes.map((l) => +l.deficitPrimaire.toFixed(2)).slice(0, 4), [0.6, 0.2, 0, 0]);
});

test("le taux apparent converge vers le taux de marché selon la maturité", () => {
  const t = trajectoire({ ...base, tauxMarche: 4, maturite: 4 });
  assert.ok(Math.abs(t.lignes[0].tauxApparent - 2.5) < 1e-9);
});

test("un choc ne joue que la première année", () => {
  const t = trajectoire({ ...base, choc: 3 });
  assert.equal(+t.lignes[0].deficitPrimaire.toFixed(6), 3);
  assert.equal(+t.lignes[1].deficitPrimaire.toFixed(6), 0);
});

test("une dépense qui accélère creuse le déficit primaire de façon composée", () => {
  const t = trajectoire({ ...base, derive: { part: 10, acceleration: 2 } });
  assert.ok(Math.abs(t.lignes[0].derive - 0.2) < 1e-9);
  assert.ok(Math.abs(t.lignes[1].derive - 10 * (1.02 ** 2 - 1)) < 1e-9);
  assert.ok(t.lignes[9].dette > trajectoire(base).lignes[9].dette);
});
