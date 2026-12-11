// Page « La France comparée à ses voisins » (Eurostat, % du PIB).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { COFOG } = globalThis.FinsimLabels;
  const { barChart, lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const INDICS = [
    ["TE", "Dépenses publiques totales"], ["TR", "Recettes publiques totales"], ["B9", "Solde public (déficit −)"],
    ["GD", "Dette publique"], ["D2REC", "Impôts sur la production (TVA…)"], ["D5REC", "Impôts sur le revenu et le patrimoine"],
    ["D61REC", "Cotisations sociales"], ["D1PAY", "Rémunération des agents publics"], ["D62PAY", "Prestations sociales en espèces"],
    ["D41PAY", "Intérêts de la dette"],
    ...Array.from({ length: 10 }, (_, i) => `GF${String(i + 1).padStart(2, "0")}`).map((c) => [c, `Dépense : ${COFOG[c] ?? c}`]),
  ];
  const COMPARES = [["FR", "c1"], ["DE", "c2"], ["IT", "c3"], ["ES", "c4"], ["EA20", "c6"]];
  const nom = (eu, g) => ({ EA20: "Zone euro", EU27_2020: "UE à 27" }[g] ?? eu.pays[g] ?? g);
  const fmt = (x) => `${nf(x, 1)} %`;
  let eu;
  const params = new URLSearchParams(location.search);

  function rendre() {
    const ind = $("indic").value, a = $("annee").value;
    const V = eu.valeurs[ind] ?? {};
    const lib = INDICS.find(([c]) => c === ind)[1];
    const rang = Object.keys(V).filter((g) => V[g][a] != null).sort((x, y) => V[y][a] - V[x][a]);
    const pays = rang.filter((g) => !["EA20", "EU27_2020"].includes(g)); // sans les agrégats
    const fr = V.FR?.[a], ea = V.EA20?.[a];
    $("kpis").innerHTML = [
      [`France · ${a}`, fr != null ? fmt(fr) : "–", lib],
      ["Zone euro", ea != null ? fmt(ea) : "–", fr != null && ea != null ? `écart France : ${fr - ea >= 0 ? "+" : ""}${nf(fr - ea, 1)} point` : ""],
      ["Rang de la France", `${pays.indexOf("FR") + 1}ᵉ / ${pays.length}`, "du plus élevé au plus bas"],
      ["Allemagne", V.DE?.[a] != null ? fmt(V.DE[a]) : "–", lib],
    ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    $("titre-barres").textContent = `${lib}, ${a}, en % du PIB`;
    barChart($("barres"), {
      libelles: rang.map((g) => nom(eu, g)), fmt, accent: rang.indexOf("FR"),
      series: [{ nom: lib, cls: "c1", valeurs: rang.map((g) => V[g][a]) }],
    });
    const annees = [...new Set(Object.values(V).flatMap((s) => Object.keys(s)))].sort();
    $("titre-evol").textContent = `${lib} depuis ${annees[0]}`;
    $("leg-evol").innerHTML = COMPARES.map(([g, c]) => `<span><i class="key ${c}"></i>${nom(eu, g)}</span>`).join("");
    lineChart($("evol"), {
      annees: annees.map(Number), nReel: annees.length, height: 320, fmt: (x) => `${nf(x, 0)} %`,
      refs: ind === "GD" ? [{ v: 60, lib: "Maastricht : 60 %" }] : ind === "B9" ? [{ v: -3, lib: "Maastricht : −3 %" }] : [],
      series: COMPARES.map(([g, cls]) => ({ nom: nom(eu, g), cls, valeurs: annees.map((x) => V[g]?.[x] ?? null) })),
    });
    params.set("indic", ind); params.set("annee", a);
    history.replaceState(null, "", `?${params}`);
  }

  getJSON("data/europe.json").then((d) => {
    eu = d;
    $("indic").replaceChildren(...INDICS.filter(([c]) => eu.valeurs[c]).map(([c, l]) => new Option(l, c)));
    if (eu.valeurs[params.get("indic")]) $("indic").value = params.get("indic");
    const annees = Object.keys(eu.valeurs.TE.FR).sort().reverse();
    $("annee").replaceChildren(...annees.map((x) => new Option(x, x)));
    if (annees.includes(params.get("annee"))) $("annee").value = params.get("annee");
    $("indic").addEventListener("change", rendre); $("annee").addEventListener("change", rendre);
    window.addEventListener("resize", rendre);
    rendre();
  }).catch(erreur);
})();
