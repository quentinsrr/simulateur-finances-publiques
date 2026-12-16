// Prélèvements payés par un foyer de salariés du secteur privé, aux barèmes officiels 2026.
// Hypothèses : non-cadre, entreprise de 11 à 49 salariés, hors Alsace-Moselle ; ni AT/MP, ni
// versement mobilité, ni prévoyance ou mutuelle (propres à chaque entreprise) ; prime d'activité et
// autres prestations non déduites. Impôt sur le revenu : barème de la loi de finances 2026 (revenus
// 2025), frais professionnels au forfait de 10 %.
// Sources : Urssaf (taux secteur privé 2026, RGDU), impots.gouv.fr (brochure IR 2026), Insee.
(() => {
  const PASS = 48060; // plafond annuel de la Sécurité sociale 2026
  const SMIC_AN_RGDU = 1823.03 * 12; // SMIC au 1er janvier 2026, base de la RGDU

  const tranches = (b) => {
    const t1 = Math.min(b, PASS), t2 = Math.min(Math.max(b - PASS, 0), 7 * PASS);
    return { t1, t2 };
  };

  /** Un salaire brut annuel -> cotisations, CSG/CRDS, net, net imposable, coût employeur (euros/an). */
  function salarie(brut) {
    const b = Math.max(0, brut), { t1, t2 } = tranches(b), plaf4 = Math.min(b, 4 * PASS);
    const cet = b > PASS ? t1 + t2 : 0;
    const salariales = 0.069 * t1 + 0.004 * b // vieillesse plafonnée et déplafonnée
      + (0.0315 + 0.0086) * t1 + (0.0864 + 0.0108) * t2 + 0.0014 * cet; // Agirc-Arrco, CEG, CET
    const assietteCsg = 0.9825 * plaf4 + Math.max(0, b - 4 * PASS);
    const csgDed = 0.068 * assietteCsg, csgNonDed = 0.024 * assietteCsg, crds = 0.005 * assietteCsg;
    const patronalesBrutes = (0.13 + 0.0525 + 0.0211 + 0.003 + 0.00016 + 0.01 + 0.0068) * b // maladie, famille, vieillesse dépl., CSA, dialogue social, formation, apprentissage
      + 0.0855 * t1 + 0.001 * t1 // vieillesse plafonnée, FNAL
      + (0.04 + 0.0025) * plaf4 // chômage, AGS
      + (0.0472 + 0.0129) * t1 + (0.1295 + 0.0162) * t2 + 0.0021 * cet; // Agirc-Arrco, CEG, CET
    // Réduction générale dégressive unique (RGDU) : maximale au SMIC, nulle à 3 SMIC
    let coef = 0;
    if (b > 0 && b < 3 * SMIC_AN_RGDU) coef = Math.min(0.3981, 0.02 + 0.3781 * (0.5 * ((3 * SMIC_AN_RGDU) / b - 1)) ** 1.75);
    const rgdu = Math.min(coef * b, patronalesBrutes);
    const patronales = patronalesBrutes - rgdu;
    const net = b - salariales - csgDed - csgNonDed - crds;
    return { brut: b, salariales, csg: csgDed + csgNonDed, crds, patronales, rgdu, net,
      netImposable: net + csgNonDed + crds, cout: b + patronales };
  }

  /** Impôt sur le revenu 2026 (revenus 2025) d'un foyer. */
  function impot(netsImposables, { couple = false, enfants = 0 } = {}) {
    const revenu = netsImposables.reduce((t, n) => {
      const frais = Math.min(14555, Math.max(509, 0.1 * n));
      return t + Math.max(0, n - Math.min(frais, n));
    }, 0);
    const base = couple ? 2 : 1;
    const isole = !couple && enfants > 0; // parent isolé : demi-part supplémentaire (case T)
    const parts = base + Math.min(enfants, 2) * 0.5 + Math.max(0, enfants - 2) + (isole ? 0.5 : 0);
    const bareme = (r, p) => {
      const q = r / p, T = [[11600, 0], [29579, 0.11], [84577, 0.3], [181917, 0.41], [Infinity, 0.45]];
      let i = 0, bas = 0;
      for (const [haut, taux] of T) { i += Math.max(0, Math.min(q, haut) - bas) * taux; bas = haut; }
      return i * p;
    };
    const sansEnfant = bareme(revenu, base), avec = bareme(revenu, parts);
    const demi = (parts - base) * 2;
    const plafond = isole ? 4262 + Math.max(0, demi - 2) * 1807 : demi * 1807;
    let brut = Math.max(avec, sansEnfant - plafond);
    const [seuil, forfait] = couple ? [3277, 1483] : [1982, 897];
    if (brut < seuil) brut = Math.max(0, brut - Math.max(0, forfait - 0.4525 * brut));
    return { revenu, parts, impot: brut };
  }

  // Taxes sur la consommation : taux apparent 2025 = (TVA 208,8 + accises énergie, tabac, alcool
  // 60,8 Md€, Insee tableau 3.217) / dépense de consommation des ménages (1 545,9 Md€, Insee).
  // Majorant : une partie de la TVA est payée par d'autres que les ménages.
  const TAUX_CONSO = 0.174, TAUX_EPARGNE = 0.182; // Insee, taux d'épargne des ménages 2024

  /** Foyer : { salaires: [brut mensuel, ...], couple, enfants } -> total annuel par catégorie. */
  function foyer({ salaires, couple = false, enfants = 0 }) {
    const s = salaires.filter((x) => x > 0).map((m) => salarie(m * 12));
    const somme = (k) => s.reduce((t, x) => t + x[k], 0);
    const ir = impot(s.map((x) => x.netImposable), { couple, enfants });
    const net = somme("net"), conso = Math.max(0, net - ir.impot) * (1 - TAUX_EPARGNE);
    const r = {
      cotisationsSalariales: somme("salariales"), cotisationsPatronales: somme("patronales"),
      rgdu: somme("rgdu"), csgCrds: somme("csg") + somme("crds"), impotRevenu: ir.impot,
      consommation: conso * TAUX_CONSO, net, cout: somme("cout"), brut: somme("brut"), parts: ir.parts,
    };
    r.total = r.cotisationsSalariales + r.cotisationsPatronales + r.csgCrds + r.impotRevenu + r.consommation;
    r.tauxReel = r.cout ? r.total / r.cout : 0;
    return r;
  }

  globalThis.FinsimPrelevements = { salarie, impot, foyer, PASS, TAUX_CONSO, TAUX_EPARGNE };
})();
