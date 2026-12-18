import { test } from "node:test";
import assert from "node:assert/strict";
import "../js/epargne-calc.js";

const { tauxA, tauxMoyen, simuler } = globalThis.FinsimEpargne;
const LA = [{ depuis: "2023-02-01", taux: 3 }, { depuis: "2025-02-01", taux: 2.4 }, { depuis: "2025-08-01", taux: 1.7 }];
const PS = [{ depuis: "2018-01-01", taux: 17.2 }, { depuis: "2026-01-01", taux: 18.6 }];

test("taux en vigueur à une date", () => {
  assert.equal(tauxA(LA, "2022-12-31"), null);
  assert.equal(tauxA(LA, "2025-01-31"), 3);
  assert.equal(tauxA(LA, "2025-02-01"), 2.4);
});

test("taux moyen d'une année : pondéré par les mois", () => {
  // 2025 : 1 mois à 3 %, 6 mois à 2,4 %, 5 mois à 1,7 %
  assert.ok(Math.abs(tauxMoyen(LA, 2025) - (3 + 6 * 2.4 + 5 * 1.7) / 12) < 1e-9);
  assert.equal(tauxMoyen(LA, 2022), null);
});

test("livret : intérêts exonérés, capitalisés chaque année", () => {
  const l = simuler({ produit: { type: "livret", serie: LA }, montant: 1000, debut: 2024, fin: 2024,
    fiscal: { ps: PS, ir: 12.8 }, inflation: { 2024: 2 } });
  assert.ok(Math.abs(l[0].nominal - 1030) < 1e-9);
  assert.equal(l[0].impot, 0);
  assert.ok(Math.abs(l[0].reel - 1030 / 1.02) < 1e-9);
});

test("PEL ouvert depuis 2018 : flat tax sur les intérêts de l'année", () => {
  const l = simuler({ produit: { type: "pel", taux: 2 }, montant: 1000, debut: 2026, fin: 2026,
    fiscal: { ps: PS, ir: 12.8 }, inflation: {} });
  assert.ok(Math.abs(l[0].impot - 20 * 0.314) < 1e-9);
  assert.ok(Math.abs(l[0].nominal - (1000 + 20 * (1 - 0.314))) < 1e-9);
  assert.equal(l[0].hypothese, true);
});

test("PEL ouvert avant 2018 : prélèvements sociaux seuls avant 12 ans", () => {
  const l = simuler({ produit: { type: "pel", taux: 2.5 }, montant: 1000, debut: 2010, fin: 2022,
    fiscal: { ps: PS, ir: 12.8 }, inflation: {} });
  const a2018 = l.find((x) => x.annee === 2018), a2022 = l.find((x) => x.annee === 2022);
  assert.ok(Math.abs(a2018.impot / a2018.brut - 0.172) < 1e-9);
  assert.ok(Math.abs(a2022.impot / a2022.brut - 0.3) < 1e-9);
});
