// Page « La France comparée à ses voisins » (Eurostat, % du PIB).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { COFOG } = globalThis.FinsimLabels;
  const { graphique, lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const INDICS = [
    ["TE", "Dépenses publiques totales"], ["TR", "Recettes publiques totales"], ["B9", "Solde public (déficit −)"],
    ["GD", "Dette publique"], ["D2REC", "Impôts sur la production (TVA…)"], ["D5REC", "Impôts sur le revenu et le patrimoine"],
    ["D61REC", "Cotisations sociales"], ["D1PAY", "Rémunération des agents publics"], ["D62PAY", "Prestations sociales en espèces"],
    ["D41PAY", "Intérêts de la dette"],
    ...Array.from({ length: 10 }, (_, i) => `GF${String(i + 1).padStart(2, "0")}`).map((c) => [c, `Dépense : ${COFOG[c] ?? c}`]),
    // Indicateurs hors « % du PIB » : leur unité est donnée par le 3ᵉ élément
    ["TAUX10", "Taux d'emprunt de l'État à 10 ans (moyenne annuelle)", "taux"],
    ["OLDDEP1", "Ratio de dépendance des âgés (65 ans et plus pour 100 personnes de 15 à 64 ans)", "taux"],
    ["PENS_BEN", "Nombre de bénéficiaires de pensions de vieillesse ou de survie", "personnes"],
    ["PENSION_MOY", "Pension moyenne versée par bénéficiaire (vieillesse et survie)", "euros"],
    ["PIB_PPS_HAB", "PIB par habitant, en standard de pouvoir d'achat (SPA)", "spa"],
  ];
  const COMPARES = [["FR", "c1"], ["DE", "c2"], ["IT", "c3"], ["ES", "c4"], ["EA20", "c6"]];
  const nom = (eu, g) => ({ EA20: "Zone euro", EU27_2020: "UE à 27" }[g] ?? eu.pays[g] ?? g);
  let eu;
  // Formats par nature d'indicateur ; "pib" est converti en SPA par habitant si demandé
  const FMT = {
    pib: [(x) => `${nf(x, 1)} %`, (x) => `${nf(x, 0)} %`, "en % du PIB"],
    spa: [(x) => `${nf(x, 0)} SPA`, (x) => `${nf(x / 1000, 0)} k`, "en SPA par habitant"],
    taux: [(x) => `${nf(x, 1)} %`, (x) => `${nf(x, 0)} %`, "en %"],
    personnes: [(x) => `${nf(x / 1e6, 1)} M`, (x) => `${nf(x / 1e6, 0)} M`, "en millions de personnes"],
    euros: [(x) => `${nf(x, 0)} €`, (x) => `${nf(x / 1000, 0)} k€`, "en euros par an"],
  };
  const params = new URLSearchParams(location.search);

  function rendre() {
    const ind = $("indic").value, a = $("annee").value;
    const [, lib, nat0] = INDICS.find(([c]) => c === ind);
    const enSpa = !nat0 && $("unite").value === "spa";
    $("unite").disabled = !!nat0;
    const nat = nat0 ?? (enSpa ? "spa" : "pib");
    const [fmt, fmtAxe, unLib] = FMT[nat];
    // En SPA : la part du PIB × PIB par habitant en SPA, pour comparer des montants par habitant
    const PPS = eu.valeurs.PIB_PPS_HAB ?? {};
    const V = !enSpa ? eu.valeurs[ind] ?? {} : Object.fromEntries(Object.entries(eu.valeurs[ind] ?? {}).map(([g, s]) => [g,
      Object.fromEntries(Object.entries(s).map(([an, x]) => [an, PPS[g]?.[an] != null ? (x * PPS[g][an]) / 100 : null]).filter(([, x]) => x != null))]));
    const rang = Object.keys(V).filter((g) => V[g][a] != null).sort((x, y) => V[y][a] - V[x][a]);
    const pays = rang.filter((g) => !["EA20", "EU27_2020"].includes(g)); // sans les agrégats
    const fr = V.FR?.[a], ea = V.EA20?.[a];
    $("kpis").innerHTML = [
      [`France · ${a}`, fr != null ? fmt(fr) : "–", lib],
      ["Zone euro", ea != null ? fmt(ea) : "–", fr != null && ea != null ? (nat === "pib" || nat === "taux"
        ? `écart France : ${fr - ea >= 0 ? "+" : ""}${nf(fr - ea, 1)} point` : `France : ${fr - ea >= 0 ? "+" : ""}${nf((fr / ea - 1) * 100, 0)} %`) : ""],
      ["Rang de la France", `${pays.indexOf("FR") + 1}ᵉ / ${pays.length}`, "du plus élevé au plus bas"],
      ["Allemagne", V.DE?.[a] != null ? fmt(V.DE[a]) : "–", lib],
    ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    $("titre-barres").textContent = `${lib}, ${a}, ${unLib}`;
    graphique($("barres"), {
      camembert: false, // pays comparés entre eux, pas des parts d'un tout
      libelles: rang.map((g) => nom(eu, g)), fmt, accent: rang.indexOf("FR"),
      series: [{ nom: lib, cls: "c1", valeurs: rang.map((g) => V[g][a]) }],
    });
    const annees = [...new Set(Object.values(V).flatMap((s) => Object.keys(s)))].sort();
    $("titre-evol").textContent = `${lib} depuis ${annees[0]}, ${unLib}`;
    $("leg-evol").innerHTML = COMPARES.map(([g, c]) => `<span><i class="key ${c}"></i>${nom(eu, g)}</span>`).join("");
    lineChart($("evol"), {
      annees: annees.map(Number), nReel: annees.length, height: 320, fmt: fmtAxe,
      refs: enSpa ? [] : ind === "GD" ? [{ v: 60, lib: "Maastricht : 60 %" }] : ind === "B9" ? [{ v: -3, lib: "Maastricht : −3 %" }] : [],
      series: COMPARES.map(([g, cls]) => ({ nom: nom(eu, g), cls, valeurs: annees.map((x) => V[g]?.[x] ?? null) })),
    });
    rendreEcart();
    params.set("indic", ind); params.set("annee", a); params.set("unite", $("unite").value);
    history.replaceState(null, "", `?${params}`);
  }

  // Écart France − pays de référence par fonction COFOG (divisions, ou groupes d'une division)
  function rendreEcart() {
    const ref = $("ref-ecart").value, div = $("div-ecart").value;
    // La ventilation par fonction paraît un an après les comptes : dernière année disponible
    const dispo = Object.keys(eu.valeurs.GF01?.FR ?? {}).filter((x) => eu.valeurs.GF01[ref]?.[x] != null).sort();
    const a = dispo.includes($("annee").value) ? $("annee").value : dispo.at(-1);
    const codes = Object.keys(COFOG).filter((c) => (div ? c.length === 6 && c.startsWith(div) : c.length === 4 && c !== "TOTAL"))
      .filter((c) => eu.valeurs[c]?.FR?.[a] != null && eu.valeurs[c]?.[ref]?.[a] != null);
    const lignes = codes.map((c) => ({ c, fr: eu.valeurs[c].FR[a], r: eu.valeurs[c][ref][a] })).map((x) => ({ ...x, d: x.fr - x.r })).sort((p, q) => q.d - p.d);
    $("titre-ecart").textContent = `${div ? `${COFOG[div]} : ` : ""}France comparée à ${nom(eu, ref)}, ${a}, en points de PIB`;
    const box = $("ecart"); box.querySelector("svg")?.remove();
    const W = box.clientWidth || 700, rh = 24, m = { t: 6, b: 6, l: Math.min(300, W * 0.42), r: 70 };
    const H = m.t + m.b + lignes.length * rh, max = Math.max(0.5, ...lignes.map((x) => Math.abs(x.d)));
    const x0 = m.l + (W - m.l - m.r) / 2, k = (W - m.l - m.r) / 2 / max;
    const NS = "http://www.w3.org/2000/svg", mk = (n, at, p) => { const e = document.createElementNS(NS, n); for (const [kk, v] of Object.entries(at)) e.setAttribute(kk, v); p?.append(e); return e; };
    const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": `Écarts France moins ${nom(eu, ref)} : ${lignes.slice(0, 4).map((x) => `${COFOG[x.c]} ${nf(x.d, 1)} point`).join(", ")}` });
    box.prepend(svg);
    mk("line", { x1: x0, x2: x0, y1: m.t, y2: H - m.b, class: "axis-zero" }, svg);
    lignes.forEach((x, i) => {
      const y = m.t + i * rh, w = Math.abs(x.d) * k, g = mk("g", { style: div ? "" : "cursor:pointer" }, svg);
      mk("rect", { x: x.d >= 0 ? x0 : x0 - w, y: y + 5, width: Math.max(w, 1), height: rh - 10, rx: 2, fill: x.d >= 0 ? "var(--series-sc)" : "var(--series-ref)" }, g);
      const lib = COFOG[x.c] ?? x.c, court = lib.length > m.l / 6.2 ? `${lib.slice(0, Math.floor(m.l / 6.2) - 1)}…` : lib;
      mk("text", { x: m.l - 6, y: y + rh / 2 + 4, class: "tick", "text-anchor": "end" }, g).textContent = court;
      mk("text", { x: x.d >= 0 ? x0 + w + 4 : x0 - w - 4, y: y + rh / 2 + 4, class: "tick", "text-anchor": x.d >= 0 ? "start" : "end" }, g).textContent = `${x.d >= 0 ? "+" : "−"}${nf(Math.abs(x.d), 1)}`;
      mk("title", {}, g).textContent = `${lib} : France ${nf(x.fr, 1)} % du PIB, ${nom(eu, ref)} ${nf(x.r, 1)} %`;
      if (!div) g.addEventListener("click", () => { $("div-ecart").value = x.c; rendreEcart(); });
    });
    box.__donnees = { entetes: ["Fonction", "France (% PIB)", `${nom(eu, ref)} (% PIB)`, "Écart (points)"], lignes: lignes.map((x) => [COFOG[x.c] ?? x.c, x.fr, x.r, x.d]) };
  }

  getJSON("data/europe.json").then((d) => {
    eu = d;
    // Pension moyenne = dépenses de pensions (M€) / bénéficiaires
    const ben = eu.valeurs.PENS_BEN ?? {}, moy = {};
    for (const g of Object.keys(ben)) for (const an of Object.keys(ben[g])) {
      const dep = Object.keys(eu.valeurs).filter((k) => k.startsWith("PENS_EXP_")).reduce((t, k) => t + (eu.valeurs[k][g]?.[an] ?? 0), 0);
      if (dep && ben[g][an]) (moy[g] ??= {})[an] = (dep * 1e6) / ben[g][an];
    }
    eu.valeurs.PENSION_MOY = moy;
    if (params.get("unite")) $("unite").value = params.get("unite");
    $("unite").addEventListener("change", rendre);
    $("indic").replaceChildren(...INDICS.filter(([c]) => eu.valeurs[c]).map(([c, l]) => new Option(l, c)));
    if (eu.valeurs[params.get("indic")]) $("indic").value = params.get("indic");
    const annees = Object.keys(eu.valeurs.TE.FR).sort().reverse();
    $("annee").replaceChildren(...annees.map((x) => new Option(x, x)));
    if (annees.includes(params.get("annee"))) $("annee").value = params.get("annee");
    $("indic").addEventListener("change", rendre); $("annee").addEventListener("change", rendre);
    $("ref-ecart").replaceChildren(...["EA20", "EU27_2020", "DE", "IT", "ES", "NL", "BE", "AT", "SE", "DK", "FI", "PT"].filter((g) => eu.pays[g]).map((g) => new Option(nom(eu, g), g)));
    $("div-ecart").append(...Object.keys(COFOG).filter((c) => c.length === 4 && c !== "TOTAL").map((c) => new Option(COFOG[c], c)));
    $("ref-ecart").addEventListener("change", rendreEcart); $("div-ecart").addEventListener("change", rendreEcart);
    globalThis.FinsimCommun.surLargeur(rendre);
    rendre();
  }).catch(erreur);
})();
