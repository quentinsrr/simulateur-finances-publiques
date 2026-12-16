// Droits de succession, barème en vigueur (CGI art. 777, 779, 796-0 bis, 990 I ; inchangé depuis 2012).
// Calcul par héritier : abattement selon le lien, rappel des donations des 15 dernières années,
// barème progressif ; assurance-vie (primes versées avant 70 ans) taxée à part.
(() => {
  const LIENS = {
    conjoint: { lib: "Conjoint marié ou partenaire de PACS", abattement: Infinity, bareme: [] },
    enfant: { lib: "Enfant (ou parent, ligne directe)", abattement: 100000,
      bareme: [[8072, 0.05], [12109, 0.1], [15932, 0.15], [552324, 0.2], [902838, 0.3], [1805677, 0.4], [Infinity, 0.45]] },
    frere: { lib: "Frère ou sœur", abattement: 15932, bareme: [[24430, 0.35], [Infinity, 0.45]] },
    neveu: { lib: "Neveu ou nièce", abattement: 7967, bareme: [[Infinity, 0.55]] },
    parent4: { lib: "Autre parent jusqu'au 4e degré (oncle, cousin germain…)", abattement: 1594, bareme: [[Infinity, 0.55]] },
    tiers: { lib: "Sans lien de parenté (ou au-delà du 4e degré)", abattement: 1594, bareme: [[Infinity, 0.6]] },
  };
  const ABATTEMENT_HANDICAP = 159325;
  const AV_ABATTEMENT = 152500, AV_SEUIL = 700000; // art. 990 I : 20 % puis 31,25 %

  function bareme(base, tranches) {
    let d = 0, bas = 0;
    for (const [haut, taux] of tranches) { d += Math.max(0, Math.min(base, haut) - bas) * taux; bas = haut; }
    return d;
  }

  /** Un héritier : { lien, part (€), donations (€ reçus du défunt depuis 15 ans), handicap, assuranceVie (€) } */
  function heritier({ lien, part = 0, donations = 0, handicap = false, assuranceVie = 0 }) {
    const L = LIENS[lien] ?? LIENS.tiers;
    const exonere = L.abattement === Infinity;
    const abattement = exonere ? Infinity : L.abattement + (handicap ? ABATTEMENT_HANDICAP : 0);
    // Rappel fiscal : les donations consomment d'abord l'abattement, puis les premières tranches
    const dejaTaxe = exonere ? 0 : Math.max(0, donations - abattement);
    const abattementRestant = exonere ? Infinity : Math.max(0, abattement - donations);
    const taxable = exonere ? 0 : Math.max(0, part - abattementRestant);
    const droits = exonere ? 0 : bareme(dejaTaxe + taxable, L.bareme) - bareme(dejaTaxe, L.bareme);
    const avTaxable = exonere ? 0 : Math.max(0, assuranceVie - AV_ABATTEMENT);
    const droitsAV = Math.min(avTaxable, AV_SEUIL) * 0.2 + Math.max(0, avTaxable - AV_SEUIL) * 0.3125;
    const recu = part + assuranceVie;
    return { lien, part, taxable, droits, droitsAV, total: droits + droitsAV, recu, net: recu - droits - droitsAV,
      tauxEffectif: recu ? (droits + droitsAV) / recu : 0, abattement: exonere ? null : abattement };
  }

  /** Actif net taxable : patrimoine − dettes − forfait funéraire 1 500 €, résidence principale −20 % si occupée par le conjoint ou un enfant. */
  function actifNet({ patrimoine = 0, residence = 0, abattementRP = false, dettes = 0 }) {
    const rp = Math.min(residence, patrimoine);
    return Math.max(0, patrimoine - (abattementRP ? 0.2 * rp : 0) - dettes - 1500);
  }

  globalThis.FinsimSuccession = { LIENS, heritier, actifNet, bareme, ABATTEMENT_HANDICAP, AV_ABATTEMENT };
})();
