// Logement et salaires : moyennes annuelles, capacité d'emprunt, position d'un salaire.
// Fonctions pures (sans DOM), testées par web/tests/menages.test.mjs.
(() => {
  /** Moyennes annuelles d'une série trimestrielle ("AAAA-Qn") ou mensuelle ("AAAA-MM"),
   * pour les seules années complètes ; une série déjà annuelle est rendue telle quelle. */
  function moyenneAnnuelle(serie) {
    const parAn = {};
    for (const [p, v] of Object.entries(serie)) (parAn[p.slice(0, 4)] ??= []).push(v);
    const n = Object.keys(serie)[0]?.length === 4 ? 1 : Object.keys(serie)[0]?.includes("Q") ? 4 : 12;
    const out = {};
    for (const [a, vs] of Object.entries(parAn)) if (vs.length === n) out[a] = vs.reduce((s, v) => s + v, 0) / n;
    return out;
  }

  /** Série rebasée à 100 l'année « base » ; null si la base manque. */
  function base100(serie, base) {
    const b = serie[base];
    if (b == null) return null;
    return Object.fromEntries(Object.entries(serie).map(([p, v]) => [p, (100 * v) / b]));
  }

  /** Capital empruntable pour une mensualité, un taux annuel (%) et une durée (ans). */
  function capital(mensualite, tauxAnnuel, annees) {
    const r = tauxAnnuel / 100 / 12, n = annees * 12;
    return r === 0 ? mensualite * n : (mensualite * (1 - (1 + r) ** -n)) / r;
  }

  /** Crédit maximal sous la règle du taux d'effort : mensualité totale (crédit + assurance)
   * au plus « effort » % des revenus nets ; assurance en % du capital emprunté par an. */
  function credit({ revenu, effort = 35, taux, annees, assurance = 0 }) {
    const plafond = (revenu * effort) / 100;
    // mensualité hors assurance M et capital C(M) ; l'assurance vaut C * a / 12
    const k = capital(1, taux, annees), a = assurance / 100 / 12;
    const mensualite = plafond / (1 + k * a), c = mensualite * k;
    return { capital: c, mensualite, assurance: c * a, total: plafond, interets: mensualite * annees * 12 - c };
  }

  /** Part des salariés qui gagnent moins que « v », par interpolation linéaire entre des
   * quantiles connus [[centile, valeur], ...] triés ; null hors de la plage couverte. */
  function centile(v, points) {
    if (!points.length || v < points[0][1] || v > points.at(-1)[1]) return null;
    for (let i = 1; i < points.length; i++) {
      const [p0, v0] = points[i - 1], [p1, v1] = points[i];
      if (v <= v1) return p0 + ((p1 - p0) * (v - v0)) / (v1 - v0);
    }
    return points.at(-1)[0];
  }

  /** Valeur exprimée en euros d'une autre période, selon un indice des prix {periode: indice}. */
  function euros(v, indice, de, vers) {
    const a = indice[de], b = indice[vers];
    return a == null || b == null ? null : (v * b) / a;
  }

  /** Seuils de classes de même effectif (quantiles) : n classes, n - 1 seuils. */
  function seuils(valeurs, n = 5) {
    const t = valeurs.filter((v) => v != null && Number.isFinite(v)).sort((a, b) => a - b);
    if (!t.length) return [];
    return Array.from({ length: n - 1 }, (_, i) => t[Math.min(t.length - 1, Math.floor(((i + 1) * t.length) / n))]);
  }

  /** Numéro de classe (0 à seuils.length) d'une valeur. */
  const classe = (v, s) => s.filter((x) => v >= x).length;

  globalThis.FinsimMenages = { moyenneAnnuelle, base100, capital, credit, centile, euros, seuils, classe };
})();
