// Page « Fraude sociale et fiscale » : chiffres officiels saisis à la main (pas d'API).
// À mettre à jour à chaque nouveau rapport ; chaque valeur porte sa source.
(() => {
  const { nf } = globalThis.FinsimCommun;
  const { barChart, graphique } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const md = (v) => `${nf(v, v < 1 ? 2 : 1)} Md€`;

  const SOURCES = {
    hcfips: ["HCFiPS, rapport de sept. 2024 (compte rendu de Public Sénat)", "https://www.publicsenat.fr/actualites/economie/une-corruption-lente-et-insidieuse-un-rapport-evalue-la-fraude-sociale-a-13-milliards-deuros-par-an"],
    hcfips26: ["HCFiPS, note de janvier 2026 (résumé publié sur Miroir social)", "https://www.miroirsocial.com/participatif/fraude-sociale-14-milliards-estimes-680-millions-recouvres-un-paradoxe-politique"],
    dgfip: ["DGFiP, bilan du contrôle fiscal 2024", "https://www.economie.gouv.fr/actualites/video-lutte-contre-les-fraudes-20-milliards-deuros-detectes-en-2024"],
    tva: ["Commission européenne, écarts fiscaux, fiche France (2026)", "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=SWD%3A2026%3A1210%3AFIN"],
  };

  $("kpis").innerHTML = [
    ["Fraude sociale estimée · 2024", md(14), "HCFiPS ; 13 Md€ en 2023 (1,9 % des prestations)"],
    ["Fraude sociale recouvrée · 2024", md(0.68), "0,55 Md€ de prestations, 0,13 Md€ de cotisations"],
    ["Contrôle fiscal · 2024", `${md(16.7)} notifiés`, "11,4 Md€ encaissés dans l'année (DGFiP)"],
    ["Écart de TVA · 2023", "≈ 12 Md€", "≈ 6 % de la TVA due ; seule fraude fiscale chiffrée officiellement"],
  ].map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");

  barChart($("entonnoir"), {
    libelles: ["Sociale : estimée (2024)", "Sociale : constatée ou évitée (2023)", "Sociale : recouvrée (2024)",
      "Fiscale : écart de TVA estimé (2023)", "Fiscale : notifiée après contrôle (2024)", "Fiscale : encaissée (2024)"],
    fmt: md, marge: 320,
    couleurs: (i) => (i < 3 ? "var(--c1)" : "var(--c2)"),
    series: [{ nom: "Montant", cls: "c1", valeurs: [14, 2.1, 0.68, 12, 16.7, 11.4] }],
  });

  graphique($("sociale"), {
    libelles: ["Cotisations non payées (travail dissimulé…)", "CAF : RSA", "CAF : prime d'activité", "CAF : aides au logement", "CAF : autres prestations", "Assurance maladie", "Retraite (Cnav)"],
    total: 12.98, fmt: md,
    series: [{ nom: "2023", cls: "c1", valeurs: [7.25, 1.54, 1.05, 0.74, 3.9 - 1.54 - 1.05 - 0.74, 1.7, 0.04] }],
  });

  graphique($("fiscal"), {
    libelles: ["Impôt sur les sociétés", "Droits d'enregistrement (successions, ventes…)", "TVA", "Impôt sur le revenu", "Autres impôts et pénalités"],
    total: 16.7, fmt: md,
    series: [{ nom: "2024", cls: "c2", valeurs: [4.1, 3.6, 2.4, 1.9, 16.7 - 4.1 - 3.6 - 2.4 - 1.9] }],
  });

  $("sources-fraude").innerHTML = "Sources : " + Object.values(SOURCES).map(([l, u]) => `<a href="${u}">${l}</a>`).join(" · ");
})();
