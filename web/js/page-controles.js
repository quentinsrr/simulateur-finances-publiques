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

  Promise.all([getJSON("data/apu.json"), opt(getJSON("data/protection_sociale.json")), opt(getJSON("data/sante.json")), opt(getJSON("data/budget_etat.json"))])
    .then(([apu, ps, sa, be]) => {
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
      if (be) {
        const plf = {};
        for (const [loi, rows] of Object.entries(be.lois)) plf[loi] = rows.filter((r) => r[0] === "BG" && r[1] !== "RD").reduce((t, r) => t + r[6], 0) / 1e6;
        ajout("Budget de l'État", "PLF, budget général hors remboursements et dégrèvements", plf,
          "Eurostat, dépenses de l'État et des opérateurs (S1311 TE)", sol("S1311", "TE"),
          "Le PLF est une prévision budgétaire ; Eurostat mesure l'exécution en comptabilité nationale et inclut les opérateurs (universités, agences…), les transferts aux autres administrations et les dépenses financées par prélèvements sur recettes (UE, collectivités).");
      }

      document.getElementById("table").innerHTML =
        "<thead><tr><th>Grandeur</th><th>Année</th><th>Source A</th><th>Source B</th><th>Écart B − A</th><th>Explication</th></tr></thead><tbody>" +
        C.map(([nom, an, la, a, lb, b, ex]) => `<tr><th scope="row">${nom}</th><td>${an}</td>` +
          `<td>${md(a)}<br><small>${la}</small></td><td>${md(b)}<br><small>${lb}</small></td>` +
          `<td>${md(b - a)}<br><small>${a ? `${nf(((b - a) / Math.abs(a)) * 100, 1)} %` : ""}</small></td><td><small>${ex}</small></td></tr>`).join("") +
        "</tbody>";
    }).catch(erreur);
})();
