import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/prelevements.js";

const { salarie, impot, foyer } = globalThis.FinsimPrelevements;
const proche = (x, y, eps) => assert.ok(Math.abs(x - y) <= eps, `${x} ≠ ${y}`);

test("SMIC 2026 : net officiel 1 443,11 € par mois", () => {
  proche(salarie(1823.03 * 12).net / 12, 1443.11, 0.5);
});

test("RGDU : coefficient maximal au SMIC, nul à 3 SMIC", () => {
  const s = salarie(1823.03 * 12);
  proche(s.rgdu / s.brut, 0.3981, 1e-4);
  assert.equal(salarie(1823.03 * 36).rgdu, 0);
});

test("Barème IR 2026 : personne seule, 30 000 € imposables après frais", () => {
  const n = 30000 / 0.9; // le forfait de 10 % ramène à 30 000
  proche(impot([n]).impot, (29579 - 11600) * 0.11 + (30000 - 29579) * 0.3, 0.01);
});

test("Décote et quotient familial", () => {
  assert.equal(impot([12000]).impot, 0);
  const sans = impot([60000], { couple: true }).impot, deux = impot([60000], { couple: true, enfants: 2 }).impot;
  assert.ok(deux < sans && sans - deux <= 2 * 1807 + 0.01);
});

test("Taux réel croissant avec le salaire", () => {
  const t = [1897, 3000, 6000, 15000].map((m) => foyer({ salaires: [m] }).tauxReel);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1], t.join(" "));
});
