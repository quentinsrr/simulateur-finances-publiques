// Page « Budget européen » : versé, reçu et solde de la France (Commission, DG Budget).
(() => {
  const { getJSON, erreur, nf, eurosConstants } = globalThis.FinsimCommun;
  const { lineChart, barChart, graphique } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const md = (v) => `${nf(v / 1000, 1)} Md€`;
  const NOMS = {
    BE: "Belgique", BG: "Bulgarie", CZ: "Tchéquie", DK: "Danemark", DE: "Allemagne", EE: "Estonie", IE: "Irlande",
    EL: "Grèce", ES: "Espagne", FR: "France", HR: "Croatie", IT: "Italie", CY: "Chypre", LV: "Lettonie", LT: "Lituanie",
    LU: "Luxembourg", HU: "Hongrie", MT: "Malte", NL: "Pays-Bas", AT: "Autriche", PL: "Pologne", PT: "Portugal",
    RO: "Roumanie", SI: "Slovénie", SK: "Slovaquie", FI: "Finlande", SE: "Suède", UK: "Royaume-Uni",
  };

  // Rubriques du cadre financier pluriannuel (libellés de la Commission, en anglais)
  const RUBRIQUES = {
    "ADMINISTRATION": "Administration", "CITIZENSHIP, FREEDOM, SECURITY AND JUSTICE": "Citoyenneté, liberté, sécurité et justice",
    "COMPENSATIONS": "Compensations", "Cohesion, Resilience and Values": "Cohésion, résilience et valeurs (fonds régionaux, plan de relance)",
    "European Public Administration": "Administration publique européenne", "GLOBAL EUROPE": "L'Europe dans le monde",
    "Migration and Border Management": "Migration et gestion des frontières", "NEGATIVE RESERVE": "Réserve négative",
    "Natural Resources and Environment": "Ressources naturelles et environnement (politique agricole)",
    "Neighbourhood and the World": "Voisinage et monde", "Outside MFF": "Hors cadre financier",
    "PRESERVATION AND MANAGEMENT OF NATURAL RESOURCES": "Ressources naturelles (politique agricole)",
    "SECURITY AND CITIZENSHIP": "Sécurité et citoyenneté", "SMART AND INCLUSIVE GROWTH": "Croissance intelligente et inclusive (recherche, fonds régionaux)",
    "SPECIAL INSTRUMENTS": "Instruments spéciaux", "SUSTAINABLE GROWTH": "Croissance durable (recherche, fonds régionaux)",
    "SUSTAINABLE GROWTH: NATURAL RESOURCES": "Croissance durable : ressources naturelles (politique agricole)",
    "Security and Defence": "Sécurité et défense", "Single Market, Innovation and Digital": "Marché unique, innovation et numérique",
    "Solidarity mechanisms within and outside the Union (Special instruments)": "Mécanismes de solidarité (instruments spéciaux)",
    "THE EU AS A GLOBAL PARTNER": "L'UE, partenaire mondial",
  };

  getJSON("data/budget_ue.json").then((d) => {
    const P = (p) => d.pays[p] ?? {};
    const val = (p, cle, a) => P(p)[cle]?.[a];
    const verse = (p, a) => (val(p, "ressources:total_ressources", a) ?? NaN) + (val(p, "ressources:ajustements", a) ?? 0);
    const ngeu = (p, a) => val(p, "ngeu:total", a) ?? 0;
    const recu = (p, a, avec) => (val(p, "depenses:total", a) ?? NaN) + (avec ? ngeu(p, a) : 0);
    const annees = Object.keys(P("FR")["depenses:total"] ?? {}).filter((a) => !Number.isNaN(verse("FR", a))).sort();
    const sel = $("annee");
    sel.innerHTML = annees.slice().reverse().map((a) => `<option>${a}</option>`).join("");

    function rendre() {
      const a = sel.value, avec = $("avec-ngeu").checked;
      const v = verse("FR", a), r = recu("FR", a, avec), solde = r - v, rnb = val("FR", "ressources:rnb_pays", a);
      const cumul = annees.filter((x) => x <= a).reduce((t, x) => t + recu("FR", x, avec) - verse("FR", x), 0);
      $("kpis").innerHTML = [
        [`Versé par la France · ${a}`, md(v), rnb ? `${nf((v / rnb) * 100, 2)} % du revenu national brut` : ""],
        [`Dépensé par l'UE en France · ${a}`, md(r), avec && ngeu("FR", a) ? `dont ${md(ngeu("FR", a))} du plan de relance` : "hors plan de relance"],
        [`Solde · ${a}`, `${solde >= 0 ? "+" : "−"}${md(Math.abs(solde))}`, `${solde >= 0 ? "bénéficiaire" : "contributeur"} net${rnb ? `, ${nf((solde / rnb) * 100, 2)} % du RNB` : ""}`],
        [`Solde cumulé ${annees[0]}–${a}`, `${cumul >= 0 ? "+" : "−"}${md(Math.abs(cumul))}`, "somme des soldes annuels, euros courants"],
      ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

      eurosConstants($("evol"), (conv, unite) => {
        lineChart($("evol"), {
          annees: annees.map(Number), zero: true, fmt: md,
          series: [
            { nom: "Versé", cls: "c2", valeurs: conv(annees.map((x) => verse("FR", x)), annees) },
            { nom: avec ? "Reçu (avec plan de relance)" : "Reçu", cls: "c1", valeurs: conv(annees.map((x) => recu("FR", x, avec)), annees) },
            { nom: "Solde", cls: "c4", valeurs: conv(annees.map((x) => recu("FR", x, avec) - verse("FR", x)), annees) },
          ],
        });
        $("titre-evol").textContent = `Versé, reçu et solde, en milliards d'euros (${unite()})`;
      });

      // Ce qui est versé, par ressource ; « autres » ferme l'écart avec le total publié
      const parts = [
        ["Ressource fondée sur le revenu national (RNB)", val("FR", "ressources:rnb", a)],
        ["Ressource TVA", val("FR", "ressources:tva", a)],
        ["Droits de douane (et cotisations sucre)", (val("FR", "ressources:droits", a) ?? 0) + (val("FR", "ressources:sucre", a) ?? 0)],
        ["Ressource plastique (emballages non recyclés)", val("FR", "ressources:plastique", a)],
        ["Financement des rabais d'autres pays", (val("FR", "ressources:reduction", a) ?? 0) + (val("FR", "ressources:correction_uk", a) ?? 0)],
      ].filter(([, x]) => x);
      const reste = v - parts.reduce((t, [, x]) => t + x, 0);
      if (Math.abs(reste) > 5) parts.push(["Corrections et ajustements", reste]);
      $("titre-verse").textContent = `Ce que la France verse (${a}) : ${md(v)}`;
      graphique($("verse"), { libelles: parts.map(([l]) => l), fmt: md, total: v, camembert: reste >= 0,
        series: [{ nom: `Versé ${a}`, cls: "c2", valeurs: parts.map(([, x]) => x) }] });

      // Ce qui est reçu, par rubrique du cadre financier de l'année
      const rub = Object.entries(d.rubriques[a] ?? {}).map(([c, lib]) => [lib, (val("FR", `depenses:rub:${c}`, a) ?? 0) + (avec ? val("FR", `ngeu:rub:${c}`, a) ?? 0 : 0)])
        .filter(([, x]) => x > 0.5);
      const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();
      $("titre-recu").textContent = `Ce que l'UE dépense en France (${a}) : ${md(r)}`;
      if (!rub.length) {
        $("recu").replaceChildren(Object.assign(document.createElement("p"), { className: "hint", textContent: "Pas de détail par rubrique dans le fichier de la Commission pour les années 2000 à 2006 : seul le total est publié." }));
        $("recu").previousElementSibling?.classList.contains("choix-graphique") && $("recu").previousElementSibling.replaceChildren();
      } else graphique($("recu"), { libelles: rub.map(([l]) => RUBRIQUES[l] ?? (l === l.toUpperCase() ? cap(l) : l)), fmt: md, total: r,
        series: [{ nom: `Reçu ${a}`, cls: "c1", valeurs: rub.map(([, x]) => x) }] });

      // Tous les pays, solde en % du RNB
      const pays = Object.keys(NOMS).map((p) => {
        const rn = val(p, "ressources:rnb_pays", a), s = recu(p, a, avec) - verse(p, a);
        return rn && !Number.isNaN(s) ? [p, (s / rn) * 100, s] : null;
      }).filter(Boolean).sort((x, y) => y[1] - x[1]);
      const iFR = pays.findIndex(([p]) => p === "FR");
      $("titre-pays").textContent = `Solde de chaque État membre en ${a}, en % de son revenu national brut${avec ? " (plan de relance compris)" : ""}`;
      barChart($("pays"), {
        libelles: pays.map(([p, , s]) => `${NOMS[p]} (${s >= 0 ? "+" : "−"}${md(Math.abs(s))})`), accent: iFR,
        fmt: (x) => `${x >= 0 ? "+" : "−"}${nf(Math.abs(x), 2)} %`,
        couleurs: (i) => (pays[i][1] >= 0 ? "var(--c1)" : "var(--c2)"),
        series: [{ nom: "Solde, % du RNB", cls: "c1", valeurs: pays.map(([, x]) => x) }],
      });
    }
    sel.addEventListener("change", rendre);
    $("avec-ngeu").addEventListener("change", rendre);
    rendre();
  }).catch(erreur);
})();
