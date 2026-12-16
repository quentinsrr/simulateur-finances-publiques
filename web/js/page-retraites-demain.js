// Page « Retraites demain » : projections du COR (rapport annuel de juin 2026), saisies à la main.
// Ressources = dépenses + solde (le COR publie dépenses et solde aux années repères).
(() => {
  const { nf } = globalThis.FinsimCommun;
  const { barChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const pc = (v) => `${v < 0 ? "−" : ""}${nf(Math.abs(v), 1)} %`;

  const ANNEES = ["2025", "2030", "2045", "2070"];
  const DEPENSES = [14.1, 14.1, 14.2, 15.3];
  const SOLDE = [-0.2, -0.2, -0.9, -2.4];
  const RESSOURCES = DEPENSES.map((d, i) => Math.round((d + SOLDE[i]) * 10) / 10);

  $("kpis").innerHTML = [
    ["Dépenses de retraite · 2025", "422 Md€", "14,1 % du PIB ; 24,3 % de la dépense publique"],
    ["Solde · 2025", "−5,1 Md€", "−0,2 point de PIB ; −2,4 points en 2070"],
    ["20-64 ans pour un 65 ans et plus", "2,5", "3,6 en 2009 ; environ 1,6 en 2070"],
    ["Âge moyen de départ", "63,1 ans", "en 2025 ; 64,6 ans en 2070"],
  ].map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");

  barChart($("dep-res"), { libelles: ANNEES, fmt: pc, series: [
    { nom: "Dépenses", cls: "c2", valeurs: DEPENSES },
    { nom: "Ressources", cls: "c1", valeurs: RESSOURCES },
  ] });
  barChart($("solde"), { libelles: ANNEES, fmt: pc, couleurs: () => "var(--c2)", series: [{ nom: "Solde", cls: "c2", valeurs: SOLDE }] });
  barChart($("demo"), { libelles: ["2009", "2025", "2070"], fmt: (v) => nf(v, 2), series: [{ nom: "20-64 ans pour un 65 ans et plus", cls: "c1", valeurs: [3.6, 2.5, 1.62] }] });
  const V = [
    ["Productivité forte (1,0 %/an)", -1.7], ["Fécondité 1,7 enfant par femme", -1.4], ["Scénario de référence", -2.4],
    ["Fécondité 1,2 enfant par femme", -3.4], ["Productivité faible (0,4 %/an)", -3.1],
  ].sort((a, b) => b[1] - a[1]);
  barChart($("variantes"), { libelles: V.map(([l]) => l), fmt: pc, accent: V.findIndex(([l]) => l === "Scénario de référence"),
    series: [{ nom: "Solde 2070, % du PIB", cls: "c2", valeurs: V.map(([, v]) => v) }] });
})();
