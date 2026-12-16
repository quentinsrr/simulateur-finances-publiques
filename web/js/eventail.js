// Éventail de trajectoires de dette pour un programme : fonctions pures (sans DOM), sur le moteur
// FinsimDette.trajectoire. Testées par web/tests/eventail.test.mjs.
(() => {
  // Incertitudes croisées : part réalisée des économies annoncées, multiplicateur budgétaire,
  // croissance réelle, taux de marché à 10 ans. 5 × 3 × 3 × 3 = 135 scénarios par programme.
  const GRILLE = {
    realisation: [0, 0.25, 0.5, 0.75, 1],
    multiplicateur: [0.3, 0.6, 1.0],
    croissance: [0.5, 1.0, 1.6],
    tauxMarche: [3.5, 4.5, 5.5],
  };
  const NOMMES = {
    favorable: { realisation: 1, multiplicateur: 0.3, croissance: 1.6, tauxMarche: 3.5 },
    central: { realisation: 0.5, multiplicateur: 0.6, croissance: 1.0, tauxMarche: 4.5 },
    defavorable: { realisation: 0, multiplicateur: 1.0, croissance: 0.5, tauxMarche: 5.5 },
  };

  /**
   * Une trajectoire. soldes : {strict, annonce} en Md€ par an en 2032 (positif : déficit réduit) ;
   * depart : {annee, dette, pib, tauxApparent, deficitPrimaire} ; montee : années pour atteindre le solde.
   */
  function scenario({ depart, soldes, montee = 6, horizon = 11, inflation = 1.5, maturite = 8.5 }, h) {
    // Avec un centre (notre chiffrage) : bas -> centre pour une réalisation de 0 à 0,5, puis centre -> haut
    const r = h.realisation, ctr = soldes?.centre;
    const s = !soldes ? 0 : ctr == null ? soldes.strict + r * (soldes.annonce - soldes.strict)
      : r <= 0.5 ? soldes.strict + 2 * r * (ctr - soldes.strict) : ctr + (2 * r - 1) * (soldes.annonce - ctr);
    const points = (s / depart.pib) * 100; // correction totale du solde, en points de PIB
    return globalThis.FinsimDette.trajectoire({
      depart, croissance: h.croissance, inflation, productivite: 0, tauxMarche: h.tauxMarche, maturite,
      effort: points / montee, plancher: depart.deficitPrimaire - points,
      choc: 0, fraude: 0, multiplicateur: h.multiplicateur, horizon,
    }).lignes;
  }

  const quantile = (xs, q) => { const t = [...xs].sort((a, b) => a - b); const i = (t.length - 1) * q, lo = Math.floor(i); return t[lo] + (t[Math.ceil(i)] - t[lo]) * (i - lo); };

  /** Bandes 10-25-50-75-90 % par année, pour la variable cle ("dette" ou "deficit"). */
  function eventail(params, cle = "dette") {
    const runs = [];
    const reals = params.soldes ? GRILLE.realisation : [0];
    for (const realisation of reals) for (const multiplicateur of GRILLE.multiplicateur)
      for (const croissance of GRILLE.croissance) for (const tauxMarche of GRILLE.tauxMarche)
        runs.push(scenario(params, { realisation, multiplicateur, croissance, tauxMarche }));
    const annees = runs[0].map((l) => l.annee);
    const q = (p) => annees.map((_, i) => quantile(runs.map((r) => r[i][cle]), p));
    return { annees, n: runs.length, p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9) };
  }

  globalThis.FinsimEventail = { GRILLE, NOMMES, scenario, eventail };
})();
