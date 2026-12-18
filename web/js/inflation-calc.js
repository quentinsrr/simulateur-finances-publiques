// Inflation : glissements et hausses cumulées à partir des séries de l'Insee.
// Fonctions pures (sans DOM), testées par web/tests/inflation.test.mjs.
(() => {
  /** Mois précédent de n mois : "2026-03", 12 -> "2025-03". */
  function moisAvant(p, n) {
    const [a, m] = p.split("-").map(Number), t = a * 12 + (m - 1) - n;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  }

  /** Glissement sur 12 mois (%) d'une série mensuelle {"AAAA-MM": v}, au mois p. */
  function glissement(serie, p) {
    const a = serie[p], b = serie[moisAvant(p, 12)];
    return a == null || b == null ? null : (a / b - 1) * 100;
  }

  /** Hausse cumulée (%) entre deux périodes d'une série {periode: v}. */
  function cumul(serie, de, a) {
    const x = serie[de], y = serie[a];
    return x == null || y == null ? null : (y / x - 1) * 100;
  }

  /** Dernière période renseignée d'une série. */
  const derniere = (serie) => Object.keys(serie).sort().at(-1);

  /** Glissement sur 4 trimestres d'une série trimestrielle {"AAAA-Qn": v}. */
  function glissementTrim(serie, p) {
    const [a, q] = p.split("-Q"), b = serie[`${+a - 1}-Q${q}`];
    return serie[p] == null || b == null ? null : (serie[p] / b - 1) * 100;
  }

  globalThis.FinsimInflation = { moisAvant, glissement, cumul, derniere, glissementTrim };
})();
