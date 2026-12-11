// Page « Dette et déficits » (Eurostat : dette Maastricht et solde par sous-secteur).
(() => {
  const { getJSON, apuHelpers, formateur, erreur, controles, nf } = globalThis.FinsimCommun;
  const { lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const SECT = [["S13", "Ensemble des administrations", "c1"], ["S1311", "État et opérateurs", "c2"], ["S1313", "Collectivités locales", "c3"], ["S1314", "Sécurité sociale", "c4"]];
  let apu, h;
  // La dette et le solde sont publiés avant la ventilation par politique (COFOG) : années propres
  const anneesDette = () => Object.keys(apu.dette.S13?.MIO_EUR ?? {}).filter((a) => apu.soldes.S13?.B9?.[a] != null && h.pib(a)).sort();

  function rendre(a, unite) {
    const fmt = formateur(unite, a, h);
    const dette = (s, an) => apu.dette[s]?.MIO_EUR?.[an] ?? null;
    const solde = (s, an) => apu.soldes[s]?.B9?.[an] ?? null;
    $("kpis").innerHTML = SECT.map(([s, lib]) => {
      const d = dette(s, a), b = solde(s, a);
      return `<div class="kpi"><div class="kpi-t">${lib} · fin ${a}</div><div class="kpi-v">${fmt(d)}</div>` +
        `<div class="kpi-n">${h.pib(a) ? `${nf((d / h.pib(a)) * 100, 1)} % du PIB · ` : ""}solde ${b === null ? "–" : fmt(b)}</div></div>`;
    }).join("");

    const annees = anneesDette();
    // Convertit une série en M€ dans l'unité choisie, année par année
    const conv = (v, an) => {
      if (v === null) return null;
      if (unite === "pib") return h.pib(an) ? (v / h.pib(an)) * 100 : null;
      if (unite === "hab") return h.pop(an) ? (v * 1e6) / h.pop(an) : null;
      return v / 1000;
    };
    const fmtAxe = unite === "pib" ? (x) => `${nf(x, 0)} %` : unite === "hab" ? (x) => `${nf(x, 0)} €` : (x) => `${nf(x, 0)} Md€`;
    const unLib = unite === "pib" ? "en % du PIB" : unite === "hab" ? "en euros par habitant" : "en milliards d'euros";
    const series = (f) => SECT.map(([s, lib, cls]) => ({ nom: lib, cls, valeurs: annees.map((an) => conv(f(s, an), an)) }));
    const legende = SECT.map(([, l, c]) => `<span><i class="key ${c}"></i>${l}</span>`).join("");
    $("titre-dette").textContent = `Dette au sens de Maastricht, ${annees[0]}–${annees[annees.length - 1]}, ${unLib}`;
    $("leg-dette").innerHTML = legende;
    lineChart($("chart-dette"), { annees: annees.map(Number), nReel: annees.length, series: series(dette), fmt: fmtAxe, height: 300, refs: unite === "pib" ? [{ v: 60, lib: "Maastricht : 60 % (ensemble des administrations)" }] : [] });
    $("aide-maastricht").textContent = unite === "pib" ? "" : "Passez l'unité en % du PIB pour voir les seuils de Maastricht.";
    $("titre-solde").textContent = `Solde (capacité + / besoin − de financement), ${unLib}`;
    $("leg-solde").innerHTML = legende;
    lineChart($("chart-solde"), { annees: annees.map(Number), nReel: annees.length, series: series(solde), fmt: fmtAxe, height: 300, refs: unite === "pib" ? [{ v: -3, lib: "Maastricht : déficit de 3 %" }] : [] });
  }

  getJSON("data/apu.json").then((d) => { apu = d; h = apuHelpers(apu); controles(apu, rendre, anneesDette()); }).catch(erreur);
})();
