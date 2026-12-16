// Trajectoire de la dette publique : fonctions pures (sans DOM), testées par web/tests/dette.test.mjs.
(() => {
  /**
   * Projette la dette au sens de Maastricht, année par année, en % du PIB.
   * Le taux apparent converge vers le taux de marché au rythme du renouvellement de la dette
   * (1 / maturité moyenne par an) : une hausse des taux ne joue pas d'un coup sur tout le stock.
   * @param {object} p
   *  depart: {annee, dette (% PIB), pib (Md€), tauxApparent (%), deficitPrimaire (% PIB)}
   *  croissance, inflation, productivite, tauxMarche (%/an), maturite (ans),
   *  effort (point de PIB par an), plancher (déficit primaire minimal, % PIB, négatif = excédent),
   *  choc (% PIB, année 1), fraude (Md€/an), multiplicateur (effet de l'effort sur la croissance), horizon,
   *  derive: {part (% PIB), acceleration (%/an)} : une dépense qui croît plus vite que le PIB
   *  ajoute part × ((1 + x)^k − 1) au déficit primaire de l'année k
   */
  function trajectoire(p) {
    const d = p.depart;
    let b = d.dette, pib = d.pib, r = d.tauxApparent, dp = d.deficitPrimaire, effortCumule = 0;
    const lignes = [];
    for (let k = 1; k <= p.horizon; k++) {
      // effort négatif (programme qui creuse le déficit) : même logique, jusqu'au plancher par le haut
      const effortAn = p.effort >= 0 ? Math.max(0, Math.min(p.effort, dp - p.plancher))
        : Math.min(0, Math.max(p.effort, dp - p.plancher));
      dp -= effortAn;
      effortCumule += effortAn;
      // l'effort de l'année freine la croissance de l'année (multiplicateur budgétaire)
      const gReel = p.croissance - p.multiplicateur * effortAn;
      const g = ((1 + gReel / 100) * (1 + p.inflation / 100) * (1 + p.productivite / 100) - 1) * 100;
      r += (p.tauxMarche - r) / Math.max(p.maturite, 1);
      pib *= 1 + g / 100;
      const interets = (r / 100) * b / (1 + g / 100); // % du PIB de l'année
      const fraude = (p.fraude / pib) * 100;
      const derive = p.derive ? p.derive.part * ((1 + p.derive.acceleration / 100) ** k - 1) : 0;
      const primaire = dp + (k === 1 ? p.choc : 0) - fraude + derive;
      b = b / (1 + g / 100) + interets + primaire;
      lignes.push({
        annee: d.annee + k, croissanceNominale: g, croissanceReelle: gReel, tauxApparent: r,
        ecartRG: r - g, interets, deficitPrimaire: primaire, deficit: interets + primaire,
        dette: b, detteMd: (b / 100) * pib, interetsMd: (interets / 100) * pib, pib, effortCumule, derive,
        // déficit primaire qui stabiliserait le ratio cette année-là
        primaireStabilisant: (b * (g - r)) / (100 + g),
      });
    }
    const fin = lignes[lignes.length - 1];
    const prec = lignes[lignes.length - 2] ?? { dette: d.dette };
    return { lignes, stabilisee: fin.dette <= prec.dette + 0.05, variation: fin.dette - d.dette };
  }

  globalThis.FinsimDette = { trajectoire };
})();
