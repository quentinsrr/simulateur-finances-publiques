import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/inflation-calc.js";

const { moisAvant, glissement, cumul, derniere, glissementTrim } = globalThis.FinsimInflation;

test("mois précédents, y compris en changeant d'année", () => {
  assert.equal(moisAvant("2026-03", 12), "2025-03");
  assert.equal(moisAvant("2026-01", 1), "2025-12");
  assert.equal(moisAvant("2026-12", 0), "2026-12");
});

test("glissement sur 12 mois", () => {
  const s = { "2025-03": 100, "2026-03": 102.5 };
  assert.ok(Math.abs(glissement(s, "2026-03") - 2.5) < 1e-9);
  assert.equal(glissement(s, "2026-04"), null);
});

test("hausse cumulée et dernière période", () => {
  const s = { 2019: 80, 2025: 100 };
  assert.equal(cumul(s, 2019, 2025), 25);
  assert.equal(cumul(s, 2018, 2025), null);
  assert.equal(derniere({ "2026-Q1": 1, "2025-Q4": 1 }), "2026-Q1");
});

test("glissement trimestriel (indice de référence des loyers)", () => {
  assert.ok(Math.abs(glissementTrim({ "2025-Q3": 100, "2026-Q3": 103.5 }, "2026-Q3") - 3.5) < 1e-9);
});
