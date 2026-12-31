// Page d'une politique publique (fonction COFOG) : ?f=GF10 (protection sociale et retraites), etc.
(() => {
  const { COFOG, SECTEURS, DIVISIONS, sousFonctions } = globalThis.FinsimLabels;
  const { getJSON, apuHelpers, formateur, erreur, controles, nf, programmeDesControles } = globalThis.FinsimCommun;
  const { sankey } = globalThis.FinsimSankey;
  const { lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const SECT = [["S1311", "c1"], ["S1313", "c2"], ["S1314", "c3"]];

  const TITRES = { GF10: "Retraites et protection sociale", GF01: "Services généraux et dette publique" };
  const NOTES = {
    GF10: [
      "<b>Vieillesse</b> : pensions de retraite (régimes de base, complémentaires Agirc-Arrco, fonctionnaires) et minimum vieillesse. <b>Survivants</b> : pensions de réversion. Les deux réunis donnent le coût des retraites.",
      "<b>Maladie et invalidité</b> couvre ici les indemnités journalières et pensions d'invalidité ; les soins et médicaments sont dans la page <a href=\"fonction.html?f=GF07\">Santé</a>.",
      "<b>Famille</b> : allocations familiales, prestations de garde, congés parentaux. <b>Exclusion sociale</b> : RSA, prime d'activité, aide sociale.",
      "<b>Chômage</b> : allocations versées par l'Unédic et dispositifs d'emploi assimilés.",
    ],
    GF07: [
      "<b>Hôpitaux</b> : dépense des établissements publics et remboursements des séjours. <b>Soins ambulatoires</b> : médecine de ville, dentistes, auxiliaires médicaux.",
      "<b>Médicaments et appareils</b> : remboursements de produits de santé.",
      "Les indemnités journalières maladie sont classées en Protection sociale.",
    ],
    GF01: [
      "<b>Intérêts de la dette</b> : charge d'intérêts de l'ensemble des administrations.",
      "<b>Organes exécutifs, finances, affaires étrangères</b> : administration générale, collecte de l'impôt, diplomatie.",
      "Les <b>transferts entre administrations</b> sont exclus des rubans (ils ne sont qu'un passage d'argent d'une administration à l'autre).",
    ],
    GF09: ["Salaires des enseignants, fonctionnement des établissements, bourses ; le supérieur inclut les universités et une partie de la recherche."],
  };

  const f = new URLSearchParams(location.search).get("f");
  const div = DIVISIONS.includes(f) ? f : "GF10";
  let apu, h;

  // Hors transferts entre administrations (simple jeu d'écritures entre elles).
  const subsDe = () => sousFonctions(div).filter((s) => s !== "GF0108");

  function rendre(a, unite) {
    const fmt = formateur(unite, a, h);
    const titre = TITRES[div] ?? COFOG[div];
    document.title = `${titre} : où va l'argent ?`;
    $("titre").textContent = titre;
    $("sous-titre").textContent = "Dépense de l'ensemble des administrations publiques (État, collectivités, Sécurité sociale)";
    const total = h.dep("S13", div, a);
    const debut = String(apu.annees[0]);
    const pib = (v, an) => (v / h.pib(an)) * 100;
    const ecartPib = pib(total, a) - pib(h.dep("S13", div, debut), debut);
    const kpis = [
      [`Dépense ${a}`, `${nf(total / 1000, 1)} Md€`, `${nf(pib(total, a), 1)} % du PIB`],
      ["Par habitant et par an", `${nf((total * 1e6) / h.pop(a), 0)} €`, `${nf((total * 1e6) / h.pop(a) / 12, 0)} € par mois`],
      ["Part de la dépense publique", `${nf((total / h.dep("S13", "TOTAL", a)) * 100, 1)} %`, `${nf((total / h.dep("S13", "TOTAL", a)) * 100, 0)} € sur 100 € dépensés`],
      [`Évolution depuis ${debut}`, `${ecartPib >= 0 ? "+" : ""}${nf(ecartPib, 1)} pt de PIB`, `${nf(pib(h.dep("S13", div, debut), debut), 1)} % du PIB en ${debut}`],
    ];
    if (div === "GF10") {
      const ret = h.dep("S13", "GF1002", a) + h.dep("S13", "GF1003", a);
      kpis.splice(1, 0, ["Dont retraites (vieillesse + réversion)", `${nf(ret / 1000, 1)} Md€`, `${nf(pib(ret, a), 1)} % du PIB · ${nf((ret * 1e6) / h.pop(a), 0)} €/hab.`]);
    }
    $("kpis").innerHTML = kpis.map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");

    // Rubans : administrations -> sous-postes (montants par administration)
    const subs = subsDe().map((s) => [s, SECT.reduce((t, [sec]) => t + h.dep(sec, s, a), 0)]).sort((x, y) => y[1] - x[1]);
    const nodes = SECT.map(([s, c]) => ({ id: s, label: SECTEURS[s], col: 0, cls: c }));
    const links = [];
    for (const [s] of subs) {
      nodes.push({ id: s, label: COFOG[s], col: 1, cls: "dep", title: apu.libelles[s] });
      for (const [sec, c] of SECT) links.push({ source: sec, target: s, value: h.dep(sec, s, a), cls: c });
    }
    $("titre-sankey").textContent = `Qui finance, pour quoi (${a})`;
    sankey($("sankey"), { nodes, links, format: fmt, height: 460, labelLeft: window.innerWidth < 760 ? 120 : 230 });

    // Évolution : petits multiples, un sous-poste par graphique (échelles propres, zéro inclus)
    const annees = apu.annees.map(String);
    $("titre-evol").textContent = `Évolution ${annees[0]}–${annees[annees.length - 1]}, en % du PIB`;
    const box = $("evol");
    box.replaceChildren();
    // sous-postes quasi nuls (< 0,01 % du PIB) écartés : leur courbe ne serait que du bruit
    for (const [s] of subs.filter(([, v]) => pib(v, a) >= 0.01).slice(0, 9)) {
      const cell = document.createElement("div");
      cell.className = "multiple";
      const valeurs = annees.map((an) => pib(h.dep("S13", s, an), an));
      cell.innerHTML = `<div class="multiple-head"><span>${COFOG[s]}</span><b>${nf(valeurs[valeurs.length - 1], 2)} %</b></div><div class="chart-box"></div>`;
      box.append(cell);
      lineChart(cell.querySelector(".chart-box"), {
        annees: annees.map(Number), nReel: annees.length, height: 150,
        series: [{ nom: COFOG[s], cls: "c1", valeurs }],
        fmt: (v) => `${nf(v, Math.max(...valeurs) < 0.6 ? 2 : 1)} %`,
      });
    }

    // Sous-postes à zéro : l'Insee ne les ventile pas (la dépense est comptée dans un autre sous-poste)
    const lignes = subsDe().map((s) => [s, h.dep("S13", s, a)]).sort((x, y) => y[1] - x[1]);
    const nuls = lignes.filter(([, v]) => !(v > 0)).map(([s]) => COFOG[s]);
    $("table-note").textContent = nuls.length ? `Non ventilés par l'Insee (montant compté dans les autres sous-postes) : ${nuls.join(", ")}.` : "";
    $("table").innerHTML = `<thead><tr><th>Sous-poste</th><th>${a}</th><th>Part</th><th>% PIB</th><th>Depuis ${debut}</th></tr></thead><tbody>` +
      lignes.filter(([, v]) => v > 0).map(([s, v]) => {
        const d = pib(v, a) - pib(h.dep("S13", s, debut), debut);
        return `<tr><th scope="row" title="${apu.libelles[s] ?? ""}">${COFOG[s]}</th><td>${fmt(v)}</td><td>${nf((v / total) * 100, 1)} %</td>` +
          `<td>${nf(pib(v, a), 2)} %</td><td>${d >= 0 ? "+" : ""}${nf(d, 2)} pt</td></tr>`;
      }).join("") + "</tbody>";

    $("lecture").innerHTML = [...(NOTES[div] ?? []),
      "Les rubans additionnent les dépenses de chaque administration ; le total en tête de page est consolidé (sans double compte).",
      'Autres vues : <a href="argent.html">d\'où vient l\'argent</a>, <a href="qui-depense.html">qui dépense</a>.',
    ].map((t) => `<li>${t}</li>`).join("");
  }

  getJSON("data/apu.json").then((d) => { apu = d; h = apuHelpers(apu, programmeDesControles()); controles(apu, rendre); }).catch(erreur);
})();
