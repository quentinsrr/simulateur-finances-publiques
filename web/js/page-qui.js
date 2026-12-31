// Page « Qui dépense » : administrations (État, collectivités, Sécurité sociale) -> fonctions.
(() => {
  const { COFOG, SECTEURS, DIVISIONS } = globalThis.FinsimLabels;
  const { getJSON, apuHelpers, formateur, erreur, controles, nf, programmeDesControles } = globalThis.FinsimCommun;
  const { sankey } = globalThis.FinsimSankey;
  const $ = (id) => document.getElementById(id);
  const SECT = [["S1311", "c1"], ["S1313", "c2"], ["S1314", "c3"]];
  let h;

  /** Dépense d'un secteur pour une fonction, hors transferts entre administrations (GF0108). */
  const depNette = (s, d, a) => h.dep(s, d, a) - (d === "GF01" || d === "TOTAL" ? h.dep(s, "GF0108", a) : 0);

  function rendre(a, unite) {
    const fmt = formateur(unite, a, h);
    const totaux = SECT.map(([s]) => depNette(s, "TOTAL", a));
    const somme = totaux.reduce((x, y) => x + y, 0);
    $("kpis").innerHTML = SECT.map(([s], i) =>
      `<div class="kpi"><div class="kpi-t">${SECTEURS[s]} · ${a}</div><div class="kpi-v">${fmt(totaux[i])}</div>` +
      `<div class="kpi-n">${nf((totaux[i] / somme) * 100, 0)} % de la dépense hors transferts</div></div>`).join("");

    const nodes = SECT.map(([s, c]) => ({ id: s, label: SECTEURS[s], col: 0, cls: c }));
    const links = [];
    const divs = DIVISIONS.map((d) => [d, SECT.reduce((t, [s]) => t + depNette(s, d, a), 0)]).sort((x, y) => y[1] - x[1]);
    for (const [d] of divs) {
      nodes.push({ id: d, label: COFOG[d], col: 1, cls: "dep", clickable: true });
      for (const [s, c] of SECT) links.push({ source: s, target: d, value: depNette(s, d, a), cls: c });
    }
    $("titre-sankey").textContent = `Administrations → politiques publiques (${a})`;
    sankey($("sankey"), {
      nodes, links, format: fmt, height: 600, labelLeft: window.innerWidth < 760 ? 120 : 230,
      onNodeClick: (id) => { location.href = `fonction.html?f=${id}&annee=${a}&unite=${unite}`; },
    });

    $("table").innerHTML = `<thead><tr><th>Politique publique</th>${SECT.map(([s]) => `<th>${SECTEURS[s]}</th>`).join("")}<th>Total</th></tr></thead><tbody>` +
      divs.map(([d, tot]) => `<tr><th scope="row"><a href="fonction.html?f=${d}&annee=${a}&unite=${unite}">${COFOG[d]}</a></th>` +
        SECT.map(([s]) => `<td>${fmt(depNette(s, d, a))} <small>(${nf((depNette(s, d, a) / tot) * 100, 0)} %)</small></td>`).join("") +
        `<td><b>${fmt(tot)}</b></td></tr>`).join("") + "</tbody>";
  }

  getJSON("data/apu.json").then((apu) => { h = apuHelpers(apu, programmeDesControles()); controles(apu, rendre); }).catch(erreur);
})();
