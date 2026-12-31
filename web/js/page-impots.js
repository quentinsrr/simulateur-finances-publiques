// Page « Impôts et cotisations : qui perçoit quoi ? » (Eurostat gov_10a_taxag).
(() => {
  const { getJSON, apuHelpers, formateur, erreur, controles, nf, basculeProgramme } = globalThis.FinsimCommun;
  const { sankey } = globalThis.FinsimSankey;
  const { lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const TOTAL = "D2_D5_D91_D61_M_D995";
  const BENEF = [["S1311", "État et opérateurs", "c1"], ["S1314", "Sécurité sociale", "c3"], ["S1313", "Collectivités locales", "c2"], ["S212", "Union européenne", "c5"]];
  // Prélèvements : [libellé, codes ajoutés, codes retranchés]
  const IMPOTS = [
    ["TVA", ["D211"], []],
    ["Impôt sur le revenu et CSG", ["D51A"], []],
    ["Impôt sur les sociétés", ["D51B"], []],
    ["Cotisations des employeurs", ["D611"], []],
    ["Cotisations des salariés et indépendants", ["D613"], []],
    ["Cotisations imputées (pensions de l'État)", ["D612"], []],
    ["Accises (énergie, tabac, alcool)", ["D214A"], []],
    ["Taxes sur les assurances", ["D214G"], []],
    ["Droits de mutation et transactions", ["D214C"], []],
    ["Autres impôts sur les produits", ["D214", "D212"], ["D214A", "D214G", "D214C"]],
    ["Impôts fonciers (taxe foncière…)", ["D29A"], []],
    ["Impôts sur les salaires (versement mobilité…)", ["D29C"], []],
    ["Autres impôts sur la production", ["D29"], ["D29A", "D29C"]],
    ["Successions et donations", ["D91"], []],
    ["Autres impôts courants (IFI, taxe d'habitation résiduelle…)", ["D59"], []],
  ];
  // Poste des comptes publics (programmes_chiffrage.json) qui porte chaque code de prélèvement
  const POSTE = { D611: "D61", D612: "D61", D613: "D61", D214A: "D214", D214G: "D214", D214C: "D214", D212: "D214", D29A: "D29", D29C: "D29" };
  const BASE_POSTE = { D61: ["D611", "D612", "D613"], D214: ["D214", "D212"] };
  let apu, h, programme, dernier;

  function rendre(a, unite) {
    const fmt = formateur(unite, a, h);
    dernier = [a, unite];
    const brut = (s, codes) => codes.reduce((t, c) => t + (apu.impots[s]?.[c]?.[a] ?? 0), 0);
    const pib = h.pib(a);
    // Avec un programme : chaque prélèvement varie de la variation de son poste, au prorata
    const prog = programme?.();
    const facteur = (code) => {
      const p = POSTE[code] ?? code, pts = prog?.postes[p];
      if (!pts || !pib) return 1;
      const base = brut("S13", BASE_POSTE[p] ?? [p]);
      return base > 0 ? Math.max(0, 1 + pts * pib / 100 / base) : 1;
    };
    const v = (s, codes) => codes.reduce((t, c) => t + (apu.impots[s]?.[c]?.[a] ?? 0) * (c === TOTAL ? 1 : facteur(c)), 0);
    const montant = (s, [, plus, moins]) => v(s, plus) - v(s, moins);
    const ecart = prog ? Object.entries(prog.postes).filter(([k]) => k.startsWith("D")).reduce((t, [, x]) => t + x * pib / 100, 0) : 0;
    const total = v("S13", [TOTAL]) + ecart;
    // total perçu par une administration : avec un programme, recalculé prélèvement par prélèvement
    const perçu = (s) => v(s, [TOTAL]) + (prog ? IMPOTS.reduce((t, imp) => t + montant(s, imp), 0) - IMPOTS.reduce((t, [, plus, moins]) => t + brut(s, plus) - brut(s, moins), 0) : 0);
    $("kpis").innerHTML = [
      ["Prélèvements obligatoires", fmt(total), pib ? `${nf((total / pib) * 100, 1)} % du PIB` : ""],
      ...BENEF.slice(0, 3).map(([s, lib]) => [lib, `${nf((perçu(s) / total) * 100, 1)} %`, `${fmt(perçu(s))} perçus`]),
    ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t} · ${a}${prog ? ", avec le programme" : ""}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    const nodes = [], links = [];
    const tri = IMPOTS.map((imp) => [imp, BENEF.reduce((t, [s]) => t + montant(s, imp), 0)]).filter(([, t]) => t > 0).sort((x, y) => y[1] - x[1]);
    // Les prélèvements de moins de 2 % du total sont regroupés pour garder des rubans lisibles
    const autres = "Autres prélèvements";
    const nomNoeud = ([imp, t]) => (t / total >= 0.02 ? imp[0] : autres);
    const flux = new Map();
    for (const e of tri) {
      const id = nomNoeud(e);
      for (const [s, , cls] of BENEF) {
        const m = montant(s, e[0]);
        if (m > 0) flux.set(`${id}|${s}`, { source: id, target: s, cls, value: (flux.get(`${id}|${s}`)?.value ?? 0) + m });
      }
    }
    const ids = [...new Set(tri.map(nomNoeud))].sort((x, y) => (x === autres) - (y === autres));
    // variation de chaque nœud par rapport à aujourd'hui (Md€ ou unité affichée)
    const avant = (imp) => BENEF.reduce((t, [s]) => t + brut(s, imp[1]) - brut(s, imp[2]), 0);
    const delta = new Map();
    if (prog) for (const e of tri) delta.set(nomNoeud(e), (delta.get(nomNoeud(e)) ?? 0) + e[1] - avant(e[0]));
    const sgn = (x) => `${x >= 0 ? "+" : "−"}${fmt(Math.abs(x))}`;
    for (const id of ids) nodes.push({ id, label: prog && Math.abs(delta.get(id) ?? 0) > total * 0.0005 ? `${id} (${sgn(delta.get(id))})` : id, col: 0, cls: "dep" });
    links.push(...flux.values());
    for (const [s, lib, cls] of BENEF) if (v(s, [TOTAL]) > 0) nodes.push({ id: s, label: lib, col: 1, cls });
    $("titre-sankey").textContent = prog ? `Des impôts vers les administrations (${a}, avec le programme de ${prog.nom})` : `Des impôts vers les administrations (${a})`;
    $("legende").innerHTML = BENEF.slice(0, 3).map(([, l, c]) => `<span><i class="key ${c}"></i>${l}</span>`).join("");
    sankey($("sankey"), { nodes, links, format: fmt, sansEcart: true, height: 640, labelLeft: window.innerWidth < 760 ? 140 : 330, labelRight: 200 });

    $("titre-table").textContent = `Qui perçoit chaque prélèvement (${a})`;
    $("table").innerHTML = `<thead><tr><th>Prélèvement</th>${prog ? "<th>Aujourd'hui</th><th>Avec le programme</th><th>Écart</th>" : "<th>Total</th>"}${BENEF.slice(0, 3).map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>` +
      tri.map(([imp, t]) => `<tr><th scope="row">${imp[0]}</th>${prog ? `<td>${fmt(avant(imp))}</td><td>${fmt(t)}</td><td>${Math.abs(t - avant(imp)) > 0.5 ? sgn(t - avant(imp)) : "–"}</td>` : `<td>${fmt(t)}</td>`}${BENEF.slice(0, 3).map(([s]) => `<td>${nf((montant(s, imp) / t) * 100, 0)} %</td>`).join("")}</tr>`).join("") + "</tbody>";

    // Historique en % du PIB, par bénéficiaire
    const annees = apu.annees.map(String).filter((x) => apu.impots.S13?.[TOTAL]?.[x] != null);
    $("titre-histo").textContent = `Prélèvements perçus par chaque administration, ${annees[0]}–${annees[annees.length - 1]}, en % du PIB`;
    $("leg-histo").innerHTML = [["S13", "Ensemble", "c4"], ...BENEF.slice(0, 3)].map(([, l, c]) => `<span><i class="key ${c}"></i>${l}</span>`).join("");
    lineChart($("histo"), {
      annees: annees.map(Number), nReel: annees.length, height: 280, fmt: (x) => `${nf(x, 0)} %`,
      series: [["S13", "Ensemble", "c4"], ...BENEF.slice(0, 3)].map(([s, nom, cls]) => ({ nom, cls, valeurs: annees.map((x) => (h.pib(x) ? (apu.impots[s]?.[TOTAL]?.[x] / h.pib(x)) * 100 : null)) })),
    });
  }

  getJSON("data/apu.json").then((d) => {
    apu = d; h = apuHelpers(apu);
    programme = basculeProgramme($("sankey"), () => dernier && rendre(...dernier));
    controles(apu, rendre);
  }).catch(erreur);
})();
