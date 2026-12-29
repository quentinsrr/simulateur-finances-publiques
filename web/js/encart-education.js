// Encart « Combien par élève ? » de la page Enseignement (fonction.html?f=GF09) : dépense annuelle
// des établissements d'enseignement par élève ou étudiant, en standard de pouvoir d'achat (SPA),
// par niveau, France et pays voisins. Source : Eurostat educ_uoe_fini04 (via data/europe.json).
(() => {
  if (new URLSearchParams(location.search).get("f") !== "GF09") return;
  const { getJSON, nf } = globalThis.FinsimCommun;
  const { barChart, lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const NIVEAUX = [["ED02", "Maternelle"], ["ED1", "École élémentaire"], ["ED2", "Collège"], ["ED3_4", "Lycée"], ["ED5-8", "Supérieur"]];
  const PAYS = ["FR", "DE", "IT", "ES", "NL", "SE", "EU27_2020"];
  const spa = (v) => `${nf(v, 0)} SPA`;

  getJSON("data/europe.json").then((E) => {
    const V = E.valeurs, v = (n, g, a) => V[`EDUC_${n}`]?.[g]?.[a] ?? null;
    const ans = Object.keys(V["EDUC_ED02-8"]?.FR ?? {}).sort();
    const a = ans.filter((x) => v("ED1", "FR", x) != null).at(-1);
    if (!a) return;
    const nomPays = (g) => (g === "EU27_2020" ? "Union européenne" : E.pays[g] ?? g);
    $("education").hidden = false;
    $("titre-education").textContent = `Combien par élève ? Dépense par niveau en ${a}`;
    barChart($("education-graphe"), {
      libelles: NIVEAUX.map(([, l]) => l), fmt: spa,
      series: [{ nom: "France", cls: "c1", valeurs: NIVEAUX.map(([n]) => v(n, "FR", a)) }, { nom: "Union européenne", cls: "c6", valeurs: NIVEAUX.map(([n]) => v(n, "EU27_2020", a)) }],
    });
    const pays = PAYS.filter((g) => v("ED1", g, a) != null);
    $("education-table").innerHTML = `<thead><tr><th style="text-align:left">Pays</th>${NIVEAUX.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>` +
      pays.map((g) => `<tr${g === "FR" ? ' class="actif"' : ""}><th scope="row">${nomPays(g)}</th>${NIVEAUX.map(([n]) => `<td>${v(n, g, a) == null ? "–" : nf(v(n, g, a), 0)}</td>`).join("")}</tr>`).join("") + "</tbody>";
    lineChart($("education-evol"), { annees: ans, fmt: spa, zero: false, height: 220, series: NIVEAUX.map(([n, l], i) => ({ nom: l, cls: `c${i + 1}`, valeurs: ans.map((x) => v(n, "FR", x)) })) });
  }).catch(() => {});
})();
