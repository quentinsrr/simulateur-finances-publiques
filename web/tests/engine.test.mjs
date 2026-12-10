// Parité du moteur JS avec le moteur Python : node --test web/tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../js/engine.js"; // script classique : expose globalThis.FinsimEngine

const { projeter, comparer, hypotheses } = globalThis.FinsimEngine;

const golden = JSON.parse(
  readFileSync(new URL("../../tests/fixtures/golden.json", import.meta.url), "utf8"),
);

const proche = (a, b, msg) => {
  if (a === null || b === null) return assert.equal(a, b, msg);
  assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${msg}: ${a} != ${b}`);
};

for (const cas of golden.cas) {
  test(`parité Python/JS : ${cas.nom}`, () => {
    const r = projeter(golden.baseline, golden.annee_base, cas.hypotheses);
    const attendu = cas.resultat;
    assert.deepEqual(r.annees, attendu.annees);
    assert.deepEqual(r.nature, attendu.nature);
    assert.equal(r.dette_connue, attendu.dette_connue);
    for (const [k, serie] of Object.entries(attendu.totaux)) {
      serie.forEach((v, i) => proche(r.totaux[k][i], v, `${k}[${i}]`));
    }
    for (const [code, serie] of Object.entries(attendu.lignes)) {
      serie.forEach((v, i) => proche(r.lignes[code][i], v, `${code}[${i}]`));
    }
  });
}

test("sans levier, scénario = référence", () => {
  const c = comparer(golden.baseline, 2023, hypotheses());
  c.ecarts.solde.forEach((e) => assert.equal(e, 0));
});
