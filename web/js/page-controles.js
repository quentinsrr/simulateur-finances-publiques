// Page « Contrôles croisés » : mêmes grandeurs, sources indépendantes, écarts expliqués.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const md = (v) => (v === null || v === undefined || Number.isNaN(v) ? "–" : `${nf(v / 1000, 1)} Md€`);
  const derniere = (...series) => {
    const communes = Object.keys(series[0] ?? {}).filter((a) => series.every((s) => s?.[a] !== undefined && s?.[a] !== null));
    return communes.sort().pop() ?? null;
  };
  const somme = (...s) => {
    const out = {};
    for (const a of Object.keys(s[0] ?? {})) if (s.every((x) => x?.[a] != null)) out[a] = s.reduce((t, x) => t + x[a], 0);
    return out;
  };
  const opt = (p) => p.catch(() => null);

  Promise.all([getJSON("data/apu.json"), opt(getJSON("data/protection_sociale.json")), opt(getJSON("data/sante.json")), opt(getJSON("data/budget_etat.json")), opt(getJSON("data/execution_etat.json"))])
    .then(([apu, ps, sa, be, ex]) => {
      const dep = (s, f) => apu.depenses[s]?.MIO_EUR?.[f] ?? {};
      const sol = (s, p) => apu.soldes[s]?.[p] ?? {};
      const det = (s) => apu.dette[s]?.MIO_EUR ?? {};
      const C = [];
      const ajout = (nom, la, a, lb, b, expl) => {
        const an = derniere(a, b);
        if (an) C.push([nom, an, la, a[an], lb, b[an], expl]);
      };
      if (ps) {
        ajout("Retraites et réversions", "Eurostat, vieillesse + survivants (GF1002+GF1003)", somme(dep("S13", "GF1002"), dep("S13", "GF1003")),
          "DREES, risque vieillesse-survie (E11-2)", ps.totaux["E11-2"],
          "La DREES ajoute les retraites supplémentaires privées et la dépendance ; Eurostat range une partie de l'invalidité des plus de 60 ans ailleurs.");
        ajout("Protection sociale", "Eurostat, protection sociale (GF10)", dep("S13", "GF10"),
          "DREES, ensemble des prestations (E11-0)", ps.totaux["E11-0"],
          "La DREES compte les soins remboursés (classés en santé GF07 chez Eurostat) et les prestations privées.");
      }
      if (sa) {
        const an = (hf) => Object.fromEntries(Object.entries(sa.valeurs).map(([a, v]) => [a, v?.[hf]?.HC_0 ?? null]));
        ajout("Santé, financement public", "Eurostat, santé (GF07)", dep("S13", "GF07"),
          "DREES SHA, financeurs publics (HF_1)", an("HF_1"),
          "Le SHA inclut les soins de longue durée (Ehpad) et les indemnités de gestion, rangés en protection sociale chez Eurostat.");
        ajout("Santé, dépense totale", "Eurostat, santé publique (GF07)", dep("S13", "GF07"),
          "DREES SHA, tous financeurs (HF_0)", an("HF_0"),
          "Écart attendu : complémentaires et reste à charge des ménages ne sont pas de la dépense publique.");
      }
      ajout("Dette publique", "Eurostat, dette consolidée des APU (S13)", det("S13"),
        "Somme des sous-secteurs (État + locales + sécurité sociale)", somme(det("S1311"), det("S1313"), det("S1314")),
        "La somme dépasse le total : les titres d'État détenus par la sécurité sociale (Cades, FRR…) s'annulent à la consolidation.");
      ajout("Déficit public", "Eurostat, solde des APU (S13 B9)", sol("S13", "B9"),
        "Somme des soldes des sous-secteurs", somme(sol("S1311", "B9"), sol("S1313", "B9"), sol("S1314", "B9")),
        "Les transferts entre administrations s'annulent : l'écart doit être quasi nul.");
      // Exécution budgétaire (DGFiP) : valeur au 31 décembre de chaque année, en M€
      const fin = (lib) => {
        if (!ex) return {};
        const i = ex.lignes.findIndex((l) => l[2] === lib);
        return Object.fromEntries(Object.entries(ex.mois).filter(([d]) => d.endsWith("-12-31")).map(([d, v]) => [d.slice(0, 4), v[i] / 1e6]));
      };
      if (be) {
        const plf = {};
        for (const [loi, rows] of Object.entries(be.lois)) plf[loi] = rows.filter((r) => r[0] === "BG" && r[1] !== "RD").reduce((t, r) => t + r[6], 0) / 1e6;
        ajout("Budget de l'État : voté et exécuté", "PLF, budget général hors remboursements et dégrèvements", plf,
          "DGFiP, dépenses nettes exécutées du budget général", fin("Total dépenses nettes du budget général"),
          "Écart entre la prévision et l'exécution : lois de finances rectificatives, annulations et reports de crédits.");
      }
      if (ex) {
        ajout("Solde de l'État", "DGFiP, solde budgétaire (comptabilité budgétaire)", fin("Solde budgétaire"),
          "Eurostat, solde de l'État et des opérateurs (S1311 B9)", sol("S1311", "B9"),
          "Comptabilité de caisse contre droits constatés ; Eurostat ajoute les opérateurs et retraite certaines opérations financières.");
        const recettesEtat = {};
        const I = apu.impots?.S1311 ?? {};
        // impôts seuls : total des prélèvements moins les cotisations sociales
        for (const [a, v] of Object.entries(I.D2_D5_D91_D61_M_D995 ?? {})) {
          recettesEtat[a] = v - ["D611", "D612", "D613"].reduce((t, c) => t + (I[c]?.[a] ?? 0), 0);
        }
        ajout("Impôts perçus par l'État", "DGFiP, recettes fiscales nettes du budget général", fin("Total recettes fiscales"),
          "Eurostat, impôts perçus par l'État et les opérateurs (hors cotisations)", recettesEtat,
          "La DGFiP déduit les remboursements et dégrèvements et les crédits d'impôt ; Eurostat enregistre une partie des crédits d'impôt en dépense et ajoute les impôts affectés aux opérateurs.");
      }

      document.getElementById("table").innerHTML =
        "<thead><tr><th>Grandeur</th><th>Année</th><th>Source A</th><th>Source B</th><th>Écart B − A</th><th>Explication</th></tr></thead><tbody>" +
        C.map(([nom, an, la, a, lb, b, ex]) => `<tr><th scope="row">${nom}</th><td>${an}</td>` +
          `<td>${md(a)}<br><small>${la}</small></td><td>${md(b)}<br><small>${lb}</small></td>` +
          `<td>${md(b - a)}<br><small>${a ? `${nf(((b - a) / Math.abs(a)) * 100, 1)} %` : ""}</small></td><td><small>${ex}</small></td></tr>`).join("") +
        "</tbody>";
    }).catch(erreur);
})();
