import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/menages-calc.js";

const { moyenneAnnuelle, base100, capital, credit, centile, euros, seuils, classe } = globalThis.FinsimMenages;
const proche = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test("moyennes annuelles des seules années complètes", () => {
  assert.deepEqual(moyenneAnnuelle({ "2025-Q1": 1, "2025-Q2": 2, "2025-Q3": 3, "2025-Q4": 6, "2026-Q1": 9 }), { 2025: 3 });
  const m = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2024-${String(i + 1).padStart(2, "0")}`, i + 1]));
  assert.deepEqual(moyenneAnnuelle({ ...m, "2025-01": 1 }), { 2024: 6.5 });
  assert.deepEqual(moyenneAnnuelle({ 2024: 5, 2025: 7 }), { 2024: 5, 2025: 7 });
});

test("rebasage à 100", () => {
  assert.deepEqual(base100({ 2000: 50, 2010: 75 }, "2000"), { 2000: 100, 2010: 150 });
  assert.equal(base100({ 2000: 50 }, "1999"), null);
});

test("capital empruntable : formule d'annuité, taux nul", () => {
  // 1 000 € par mois, 3 %, 20 ans : 180 310 € (table d'amortissement classique)
  proche(capital(1000, 3, 20), 180310.0, 1);
  assert.equal(capital(1000, 0, 20), 240000);
});

test("crédit au taux d'effort de 35 %, assurance comprise", () => {
  const c = credit({ revenu: 3000, taux: 3, annees: 25, assurance: 0.3 });
  proche(c.total, 1050);
  proche(c.mensualite + c.assurance, 1050);
  proche(c.assurance, (c.capital * 0.003) / 12);
  proche(c.capital, capital(c.mensualite, 3, 25));
  assert.ok(c.interets > 0);
  proche(credit({ revenu: 3000, taux: 3, annees: 25 }).capital, capital(1050, 3, 25));
});

test("position dans la distribution des salaires", () => {
  const pts = [[10, 1000], [50, 2000], [90, 4000]];
  assert.equal(centile(1000, pts), 10);
  assert.equal(centile(1500, pts), 30);
  assert.equal(centile(3000, pts), 70);
  assert.equal(centile(999, pts), null);
  assert.equal(centile(4001, pts), null);
});

test("conversion en euros d'une autre année", () => {
  assert.equal(euros(100, { 2000: 50, 2025: 100 }, "2025", "2000"), 50);
  assert.equal(euros(100, { 2025: 100 }, "2025", "1990"), null);
});

test("classes de même effectif pour la carte", () => {
  const s = seuils([10, 1, 9, 2, 8, 3, 7, 4, 6, 5, null], 5);
  assert.deepEqual(s, [3, 5, 7, 9]);
  assert.equal(classe(1, s), 0);
  assert.equal(classe(5, s), 2);
  assert.equal(classe(10, s), 4);
  assert.deepEqual(seuils([], 5), []);
});
