// Encart « Qui travaille dans ce secteur ? » de la page d'une politique publique (fonction.html?f=…).
// Source : Insee, base Tous salariés, fonction publique (fichier annuel, champ des trois versants).
// Pour chaque métier (nomenclature PCS) : effectifs en équivalent temps plein et salaire net moyen.
// Masse salariale nette = EQTP × salaire net mensuel × 12 : c'est ce que touchent les agents,
// pas le coût pour l'employeur (cotisations, dont retraite, en plus).
(() => {
  const { getJSON, apuHelpers, nf } = globalThis.FinsimCommun;
  const { barChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);

  // Métiers rattachables sans ambiguïté à une politique publique, regroupés par famille.
  const SECTEURS = {
    GF09: {
      nom: "l'enseignement",
      familles: [
        ["Enseignants", ["421B", "341A", "422A", "422B", "422C", "342B", "342C"]],
        ["Vie scolaire et orientation", ["422E", "422D", "343A"]],
        ["Direction et inspection", ["341B"]],
        ["Agents de service des écoles (ATSEM, entretien, cantine)", ["525A"]],
        ["Recherche publique (universités et organismes)", ["342F", "342G", "342H", "479A", "628F"]],
      ],
      notes: [
        "Les agents administratifs de l'État (catégories A, B, C) ne sont pas répartis par ministère dans cette source : ceux des rectorats, des universités et des établissements n'apparaissent donc pas ici.",
        "Les enseignants du privé sous contrat, payés par l'État, ne sont pas des agents de la fonction publique au sens de cette source.",
      ],
    },
    GF07: {
      nom: "la santé (hôpitaux publics surtout)",
      familles: [
        ["Médecins hospitaliers", ["344A"]],
        ["Infirmiers, sages-femmes et soignants paramédicaux", ["431F", "431A", "431B", "431C", "431D", "431E", "432B", "432D", "433A"]],
        ["Aides-soignants et auxiliaires", ["526A", "526C", "526D"]],
        ["Agents de service hospitaliers", ["525D"]],
        ["Administratifs des hôpitaux", ["523D", "451H"]],
      ],
      notes: [
        "Champ : salariés de la fonction publique. Les médecins libéraux, les cliniques privées et les hôpitaux privés à but non lucratif n'y sont pas, même s'ils sont financés par l'Assurance maladie.",
        "Les ingénieurs, techniciens et ouvriers des hôpitaux sont comptés avec ceux des collectivités dans cette source : ils n'apparaissent pas ici.",
      ],
    },
    GF03: {
      nom: "l'ordre et la sécurité publics",
      familles: [
        ["Police nationale", ["531A", "452A"]],
        ["Polices municipales", ["531B"]],
        ["Pompiers", ["533A"]],
        ["Administration pénitentiaire", ["531C"]],
        ["Magistrats", ["333A"]],
      ],
      notes: [
        "Les gendarmes sont des militaires : ils ne figurent pas dans cette source.",
        "Les greffiers et les personnels administratifs de la justice et de l'intérieur sont comptés avec les administratifs de l'État, sans distinction de ministère.",
      ],
    },
  };

  const div = new URLSearchParams(location.search).get("f");
  const S = SECTEURS[div];
  if (!S) return;

  Promise.all([getJSON("data/fonctionnaires.json"), getJSON("data/apu.json")]).then(([fp, apu]) => {
    const m = fp.metiers;
    if (!m?.pcs) return;
    const h = apuHelpers(apu);
    const an = String(m.annee);
    const lib = (c) => (m.libelles[c] ?? c).replace(/\s*\(.*?\)\s*$/, "");
    const masse = (x) => x.eqtp * x.salaire * 12; // € par an

    const familles = S.familles.map(([nom, codes]) => {
      const metiers = codes.map((c) => ({ c, ...m.pcs[`_T|${c}`] })).filter((x) => x.eqtp > 0 && x.salaire > 0)
        .sort((a, b) => b.eqtp - a.eqtp);
      const eqtp = metiers.reduce((t, x) => t + x.eqtp, 0);
      const mn = metiers.reduce((t, x) => t + masse(x), 0);
      return { nom, metiers, eqtp, masse: mn, salaire: eqtp ? mn / eqtp / 12 : 0 };
    }).filter((f) => f.eqtp > 0);
    if (!familles.length) return;

    const totE = familles.reduce((t, f) => t + f.eqtp, 0), totM = familles.reduce((t, f) => t + f.masse, 0);
    const depense = apu.annees.map(String).includes(an) ? h.dep("S13", div, an) * 1e6 : null;
    const md = (v) => `${nf(v / 1e9, 1)} Md€`;
    const k = (v) => (v >= 1e4 ? `${nf(v / 1e3, 0)} k` : nf(v, 0));

    $("metiers").hidden = false;
    $("titre-metiers").textContent = `Qui travaille dans ${S.nom} ? (fonction publique, ${an})`;
    $("intro-metiers").innerHTML = `Métiers rattachables à ce secteur : <b>${k(totE)} équivalents temps plein</b>, ` +
      `<b>${md(totM)} de salaires nets</b> par an${depense ? `, soit l'équivalent de ${nf((totM / depense) * 100, 0)} % de la dépense publique du poste en ${an}` : ""}. ` +
      "Masse salariale nette = effectifs × salaire net moyen × 12 ; le coût pour l'employeur est plus élevé (cotisations, dont retraite).";

    barChart($("metiers-graphe"), {
      libelles: familles.map((f) => f.nom), fmt: md,
      series: [{ nom: "Salaires nets versés par an", cls: "c1", valeurs: familles.map((f) => f.masse) }],
    });

    const ligne = (nom, x, eqtp, salaire, mn, cls) =>
      `<tr${cls ? ` class="${cls}"` : ""}><th scope="row">${nom}</th><td>${nf(eqtp, 0)}</td><td>${nf(salaire, 0)} €</td><td>${md(mn)}</td><td>${nf((mn / totM) * 100, 1)} %</td></tr>`;
    $("metiers-table").innerHTML =
      "<thead><tr><th>Famille / métier</th><th>Effectifs (EQTP)</th><th>Salaire net moyen / mois</th><th>Salaires nets / an</th><th>Part</th></tr></thead><tbody>" +
      familles.map((f) => ligne(f.nom, null, f.eqtp, f.salaire, f.masse, "famille") +
        (f.metiers.length > 1 ? f.metiers.map((x) => ligne(`<span class="retrait">${lib(x.c)}</span>`, x, x.eqtp, x.salaire, masse(x), "")).join("") : "")).join("") +
      ligne("Total", null, totE, totM / totE / 12, totM, "famille") + "</tbody>";

    $("metiers-notes").innerHTML = [
      "EQTP : un agent à mi-temps compte pour 0,5. Salaire net moyen : primes comprises, avant impôt sur le revenu.",
      ...S.notes,
      'Tous les métiers de la fonction publique : page <a href="fonctionnaires.html">Fonction publique</a>.',
    ].map((t) => `<li>${t}</li>`).join("");
  }).catch(() => { /* encart facultatif : la page reste lisible sans */ });
})();
