import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/baremes-calc.js";

const { impot, tauxMarginal } = globalThis.FinsimBaremes;
const B2025 = [[0, 0], [11600, 11], [29579, 30], [84577, 41], [181917, 45]];

test("impôt par part, barème des revenus 2025", () => {
  assert.equal(impot(B2025, 10000), 0);
  assert.ok(Math.abs(impot(B2025, 30000) - ((29579 - 11600) * 0.11 + 421 * 0.3)) < 1e-9);
  assert.equal(tauxMarginal(B2025, 30000), 30);
  assert.equal(tauxMarginal(B2025, 5000), 0);
});
