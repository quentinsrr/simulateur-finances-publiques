// Page « Dette et déficits » (Eurostat : dette Maastricht et solde par sous-secteur).
(() => {
  const { getJSON, apuHelpers, formateur, erreur, controles, nf } = globalThis.FinsimCommun;
  const { lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const SECT = [["S13", "Ensemble des administrations", "c1"], ["S1311", "État et opérateurs", "c2"], ["S1313", "Collectivités locales", "c3"], ["S1314", "Sécurité sociale", "c4"]];
  let apu, h, taux = null, prix = null;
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
      // euros constants de la dernière année, avec l'indice de prix du PIB (Insee)
      if (unite === "const") return prix?.[an] && prix?.[annees[annees.length - 1]] ? (v / 1000) * (prix[annees[annees.length - 1]] / prix[an]) : null;
      return v / 1000;
    };
    const fmtAxe = unite === "pib" ? (x) => `${nf(x, 0)} %` : unite === "hab" ? (x) => `${nf(x, 0)} €` : (x) => `${nf(x, 0)} Md€`;
    const unLib = unite === "pib" ? "en % du PIB" : unite === "hab" ? "en euros par habitant" : unite === "const" ? `en milliards d'euros de ${annees[annees.length - 1]}` : "en milliards d'euros";
    const series = (f) => SECT.map(([s, lib, cls]) => ({ nom: lib, cls, valeurs: annees.map((an) => conv(f(s, an), an)) }));
    const legende = SECT.map(([, l, c]) => `<span><i class="key ${c}"></i>${l}</span>`).join("");
    $("titre-dette").textContent = `Dette au sens de Maastricht, ${annees[0]}–${annees[annees.length - 1]}, ${unLib}`;
    $("leg-dette").innerHTML = legende;
    lineChart($("chart-dette"), { annees: annees.map(Number), nReel: annees.length, series: series(dette), fmt: fmtAxe, height: 300, refs: unite === "pib" ? [{ v: 60, lib: "Maastricht : 60 % (ensemble des administrations)" }] : [] });
    $("aide-maastricht").textContent = unite === "pib" ? "" : "Passez l'unité en % du PIB pour voir les seuils de Maastricht.";
    $("titre-solde").textContent = `Solde (capacité + / besoin − de financement), ${unLib}`;
    $("leg-solde").innerHTML = legende;
    // Charge d'intérêts (D41 versés par l'ensemble des administrations), dans l'unité choisie
    const interets = annees.map((an) => conv(apu.comptes.MIO_EUR?.D41PAY?.[an] ?? null, an));
    $("titre-interets").textContent = `Charge d'intérêts des administrations publiques, ${unLib}`;
    const iA = apu.comptes.MIO_EUR?.D41PAY?.[a], iMin = Math.min(...annees.map((an) => apu.comptes.MIO_EUR?.D41PAY?.[an] ?? Infinity));
    const anMin = annees.find((an) => apu.comptes.MIO_EUR?.D41PAY?.[an] === iMin);
    $("aide-interets").textContent = iA ? `${nf(iA / 1000, 1)} Md€ en ${a}, contre ${nf(iMin / 1000, 1)} Md€ au plus bas (${anMin}). Intérêts versés, en comptabilité nationale (Eurostat, D41).` : "";
    lineChart($("chart-interets"), { annees: annees.map(Number), nReel: annees.length, height: 220, fmt: fmtAxe, series: [{ nom: "Intérêts versés", cls: "c2", valeurs: interets }] });
    if (taux) {
      const mois = Object.keys(taux).sort();
      const dernier = mois[mois.length - 1];
      $("aide-taux").textContent = `${nf(taux[dernier], 2)} % en ${dernier}. Rendement des obligations de l'État à 10 ans (Eurostat irt_lt_mcby_m). Une hausse ne pèse sur la charge d'intérêts qu'au fil du renouvellement de la dette (environ 8 ans de maturité moyenne).`;
      lineChart($("chart-taux"), { annees: mois, nReel: mois.length, height: 220, fmt: (x) => `${nf(x, 1)} %`, series: [{ nom: "Taux à 10 ans", cls: "c1", valeurs: mois.map((m) => taux[m]) }] });
    }
    lineChart($("chart-solde"), { annees: annees.map(Number), nReel: annees.length, series: series(solde), fmt: fmtAxe, height: 300, refs: unite === "pib" ? [{ v: -3, lib: "Maastricht : déficit de 3 %" }] : [] });
  }

  Promise.all([getJSON("data/apu.json"), getJSON("data/europe.json").catch(() => null), getJSON("data/macro.json").catch(() => null)]).then(([d, eu, m]) => { prix = m?.prix_pib ?? null; apu = d; h = apuHelpers(apu); taux = eu?.taux_10ans_mensuel_fr ?? null; controles(apu, rendre, anneesDette()); }).catch(erreur);
})();
