// Épargne : taux en vigueur à une date, taux moyen d'une année, simulation d'un placement.
// Fonctions pures (sans DOM), testées par web/tests/epargne.test.mjs.
(() => {
  /** Taux en vigueur à une date "AAAA-MM-JJ" dans une liste [{depuis, taux}] triée. */
  function tauxA(serie, date) {
    let t = null;
    for (const x of serie) if (x.depuis <= date) t = x.taux;
    return t;
  }

  const mois = (an, m) => `${an}-${String(m).padStart(2, "0")}-01`;

  /** Taux moyen d'une année civile (moyenne des 12 taux en vigueur au 1er de chaque mois). */
  function tauxMoyen(serie, an) {
    const ts = Array.from({ length: 12 }, (_, i) => tauxA(serie, mois(an, i + 1)));
    return ts.some((t) => t === null) ? null : ts.reduce((a, b) => a + b, 0) / 12;
  }

  /**
   * Placement d'un montant au 1er janvier de `debut`, intérêts capitalisés chaque 31 décembre,
   * jusqu'au 31 décembre de `fin`. Calcul au mois (les livrets comptent par quinzaine : écart
   * négligeable). Renvoie une ligne par année : capital nominal, capital en euros de `debut`
   * (inflation déduite), intérêts bruts et impôts de l'année.
   *
   * produit : {type: "livret", serie} ou {type: "pel", taux} (taux fixé à l'ouverture).
   * fiscal : {ps: serie des prélèvements sociaux, ir: 12.8}. Les livrets sont exonérés.
   * inflation : {annee: %}. Une année sans donnée prend la dernière connue (hypothese: true).
   */
  function simuler({ produit, montant, debut, fin, fiscal, inflation }) {
    const connues = Object.keys(inflation).map(Number).sort((a, b) => a - b);
    const derniere = connues.length ? inflation[connues[connues.length - 1]] : 0;
    let capital = montant, indice = 1;
    const lignes = [];
    for (let an = debut; an <= fin; an++) {
      let brut = 0;
      for (let m = 1; m <= 12; m++) {
        const t = produit.type === "pel" ? produit.taux : tauxA(produit.serie, mois(an, m));
        brut += (capital * (t ?? 0)) / 100 / 12;
      }
      let impot = 0;
      if (produit.type === "pel") {
        const ps = tauxA(fiscal.ps, `${an}-12-31`) ?? 0;
        // ouvert depuis 2018 : flat tax chaque année ; avant : impôt sur le revenu après 12 ans
        const ir = debut >= 2018 || an >= debut + 12 ? fiscal.ir : 0;
        impot = (brut * (ps + ir)) / 100;
      }
      capital += brut - impot;
      const inf = inflation[an] ?? derniere;
      indice *= 1 + inf / 100;
      lignes.push({ annee: an, nominal: capital, reel: capital / indice, brut, impot,
        inflation: inf, hypothese: !(an in inflation) });
    }
    return lignes;
  }

  globalThis.FinsimEpargne = { tauxA, tauxMoyen, simuler };
})();
