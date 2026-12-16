import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/succession.js";

const { heritier, actifNet } = globalThis.FinsimSuccession;

test("Enfant : 100 000 € exonérés, exemple de tranche officiel", () => {
  assert.equal(heritier({ lien: "enfant", part: 100000 }).droits, 0);
  // 115 932 € : 8 072×5 % + 4 037×10 % + 3 823×15 % (573 €, exemple impots.gouv.fr)
  const d = heritier({ lien: "enfant", part: 115932 }).droits;
  assert.ok(Math.abs(d - (8072 * 0.05 + 4037 * 0.1 + 3823 * 0.15)) < 0.01, String(d));
});

test("Frère : exemple officiel, 9 068 € taxés à 35 %", () => {
  const r = heritier({ lien: "frere", part: 25000 });
  assert.equal(r.taxable, 9068);
  assert.ok(Math.abs(r.droits - 9068 * 0.35) < 0.01);
});

test("Conjoint exonéré, donations rappelées, assurance-vie", () => {
  assert.equal(heritier({ lien: "conjoint", part: 1e6, assuranceVie: 1e6 }).total, 0);
  const sans = heritier({ lien: "enfant", part: 200000 }).droits, avec = heritier({ lien: "enfant", part: 200000, donations: 100000 }).droits;
  assert.ok(Math.abs(avec - 200000 * 0.2 + (8072 * 0.15 + 4037 * 0.1 + 3823 * 0.05)) < 1, `${avec}`);
  assert.ok(avec > sans);
  assert.ok(Math.abs(heritier({ lien: "enfant", assuranceVie: 252500 }).droitsAV - 20000) < 0.01);
});

test("Actif net : forfait funéraire et résidence principale", () => {
  assert.equal(actifNet({ patrimoine: 400000, residence: 250000, abattementRP: true }), 400000 - 50000 - 1500);
});
