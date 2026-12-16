// Encart « Qui détient la dette publique ? » de la page Dette (Eurostat gov_10dd_ggd).
(() => {
  const { getJSON, nf } = globalThis.FinsimCommun;
  const { graphique, lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const PAYS = { FR: "France", DE: "Allemagne", IT: "Italie", ES: "Espagne", BE: "Belgique", NL: "Pays-Bas", PT: "Portugal", AT: "Autriche" };
  // Secteurs détenteurs : leur somme fait la dette totale (S1_S2)
  const DET = [
    ["S2", "Non-résidents (investisseurs étrangers)", "c1"],
    ["S121", "Banque centrale (Banque de France, rachats de l'Eurosystème)", "c2"],
    ["S122_S123", "Banques et fonds monétaires", "c3"],
    ["S124-S129", "Assureurs, fonds d'investissement, fonds de pension", "c4"],
    ["S11_S14_S15", "Ménages et entreprises non financières", "c5"],
  ];

  getJSON("data/dette_detenteurs.json").then((d) => {
    const S = d.series["FR|MIO_EUR"];
    if (!S?.S1_S2) return;
    const annees = Object.keys(S.S1_S2).sort();
    const a = annees.at(-1), tot = S.S1_S2[a];
    $("detenteurs").hidden = false;
    $("titre-detenteurs").textContent = `Qui détient la dette publique française ? (fin ${a})`;
    const v = (k, an = a) => S[k]?.[an] ?? 0;
    $("intro-detenteurs").innerHTML = `Sur <b>${nf(tot / 1000, 0)} Md€</b> de dette, <b>${nf((v("S2") / tot) * 100, 0)} %</b> est détenue par des non-résidents et <b>${nf(((tot - v("S2")) / tot) * 100, 0)} %</b> en France, dont ${nf((v("S121") / tot) * 100, 0)} % par la Banque de France.`;
    graphique($("graphe-detenteurs"), {
      libelles: DET.map(([, l]) => l), total: tot, fmt: (x) => `${nf(x / 1000, 0)} Md€`,
      series: [{ nom: `Fin ${a}`, cls: "c1", valeurs: DET.map(([k]) => v(k)) }],
    });
    lineChart($("evol-detenteurs"), {
      annees: annees.map(Number), zero: true, fmt: (x) => `${nf(x, 0)} %`,
      series: DET.map(([k, l, c]) => ({ nom: l.replace(/ \(.*\)$/, ""), cls: c, valeurs: annees.map((an) => (S.S1_S2[an] ? (v(k, an) / S.S1_S2[an]) * 100 : null)) })),
    });
    const lignes = Object.keys(PAYS).map((p) => {
      const T = d.series[`${p}|MIO_EUR`];
      const an = T?.S1_S2 ? Object.keys(T.S1_S2).sort().at(-1) : null;
      if (!an) return "";
      const t = T.S1_S2[an], pc = (k) => `${nf(((T[k]?.[an] ?? 0) / t) * 100, 0)} %`;
      return `<tr${p === "FR" ? ' class="famille"' : ""}><th scope="row">${PAYS[p]}</th><td>${nf(t / 1000, 0)} Md€</td><td>${pc("S2")}</td><td>${pc("S121")}</td><td>${pc("S122_S123")}</td><td>${pc("S124-S129")}</td><td>${pc("S11_S14_S15")}</td></tr>`;
    }).join("");
    $("comparaison-detenteurs").innerHTML = "<thead><tr><th>Pays</th><th>Dette</th><th>Non-résidents</th><th>Banque centrale</th><th>Banques</th><th>Assureurs et fonds</th><th>Ménages et entreprises</th></tr></thead><tbody>" + lignes + "</tbody>";
  }).catch(() => { /* encart facultatif */ });
})();
