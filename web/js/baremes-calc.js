// Calcul de l'impôt d'un barème progressif par tranches : [[seuil, taux en %], …] triés.
(() => {
  function impot(bareme, revenu) {
    let total = 0;
    bareme.forEach(([seuil, taux], i) => {
      const haut = i + 1 < bareme.length ? bareme[i + 1][0] : Infinity;
      if (revenu > seuil) total += ((Math.min(revenu, haut) - seuil) * taux) / 100;
    });
    return total;
  }
  const tauxMarginal = (bareme, revenu) => bareme.filter(([s]) => revenu > s).at(-1)?.[1] ?? 0;
  globalThis.FinsimBaremes = { impot, tauxMarginal };
})();
