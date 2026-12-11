// Page « Méthode et sources » : un jeu par ligne, avec sa source exacte et les années couvertes.
(() => {
  const { getJSON, erreur } = globalThis.FinsimCommun;
  // [fichier, utilisé par, producteur et accès, fréquence, années (fonction du contenu)]
  const JEUX = [
    ["apu.json", "Où va l'argent, Qui dépense, Impôts, Dette", "Eurostat, API JSON-stat", "annuelle (avril et octobre)", (d) => d.annees],
    ["europe.json", "Comparaison européenne, Retraites, Simuler la dette", "Eurostat, API JSON-stat", "annuelle ; taux à 10 ans mensuel", (d) => Object.keys(d.valeurs.TE?.FR ?? {})],
    ["protection_sociale.json", "Retraites et prestations sociales", "DREES, API Opendatasoft", "annuelle (fin d'année)", (d) => Object.keys(d.totaux?.["E11-0"] ?? {})],
    ["sante.json", "Santé : qui paie ?", "DREES, API Opendatasoft", "annuelle (septembre)", (d) => Object.keys(d.valeurs)],
    ["budget_etat.json", "Budget de l'État", "data.economie.gouv.fr, API Opendatasoft (PLF)", "annuelle (octobre)", (d) => Object.keys(d.lois)],
    ["execution_etat.json", "Budget de l'État, Contrôles croisés", "DGFiP, data.economie.gouv.fr", "mensuelle", (d) => [...new Set(Object.keys(d.mois).map((m) => m.slice(0, 4)))]],
    ["departements.json", "Carte des départements", "OFGL, API Opendatasoft", "annuelle", (d) => Object.keys(Object.values(d.valeurs)[0] ?? {})],
    ["macro.json", "Séries longues en euros constants", "Insee, BDM (SDMX)", "trimestrielle et annuelle", (d) => Object.keys(d.pib ?? {})],
    ["carte_departements.json", "Fond de carte", "Etalab, contours administratifs", "annuelle", () => []],
  ];
  const plage = (a) => (a.length ? `${a.map(String).sort()[0]}–${a.map(String).sort().pop()}` : "–");
  Promise.all([getJSON("data/index.json"), ...JEUX.map(([f]) => getJSON(`data/${f}`).catch(() => null))]).then(([idx, ...ds]) => {
    const g = new Date(idx.genere_le);
    document.getElementById("genere").textContent = `Données rechargées le ${g.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`;
    document.getElementById("table").innerHTML = "<thead><tr><th>Jeu</th><th>Source exacte</th><th>Accès</th><th>Mise à jour</th><th>Années</th><th>Pages</th></tr></thead><tbody>" +
      JEUX.map(([f, pages, acces, freq, ans], i) => {
        const d = ds[i];
        let a = [];
        try { a = d ? ans(d) : []; } catch { /* structure inattendue : années inconnues */ }
        return `<tr><th scope="row"><code>${f}</code></th><td>${d?.source ?? "indisponible"}</td><td>${acces}</td><td>${freq}</td><td>${plage(a)}</td><td>${pages}</td></tr>`;
      }).join("") + "</tbody>";
  }).catch(erreur);
})();
