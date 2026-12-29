// Page « Amendements au budget » : PLF et PLFSS à l'Assemblée nationale.
// Données : data/amendements.json (par texte : sorts, groupes, missions).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { barChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const params = new URLSearchParams(location.search);
  const ORDRE = ["Adopté", "Rejeté", "Irrecevable (article 40)", "Irrecevable", "Tombé", "Non soutenu", "Retiré", "Sans décision"];
  const pct = (a, b) => (b ? `${nf((100 * a) / b, 1)} %` : "–");
  const kpi = ([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`;

  getJSON("data/amendements.json").then((A) => {
    $("texte").innerHTML = A.textes.map((t) => `<option value="${t.uid}">${esc(t.titre)} (${nf(t.n, 0)})</option>`).join("");
    if (A.textes.some((t) => t.uid === params.get("texte"))) $("texte").value = params.get("texte");
    const lib = (g) => A.groupes[g] ? `${A.groupes[g]} (${g})` : g;

    function rendre() {
      const T = A.textes.find((t) => t.uid === $("texte").value);
      params.set("texte", T.uid);
      history.replaceState(null, "", `?${params}`);
      const s = (k) => T.sorts[k] ?? 0;
      const gouv = T.groupes.find((g) => g.nom === "Gouvernement");
      const deputes = T.groupes.filter((g) => !["Gouvernement", "Rapporteurs"].includes(g.nom));
      const adDep = deputes.reduce((x, g) => x + g.adoptes, 0), nDep = deputes.reduce((x, g) => x + g.n, 0);
      $("kpis").innerHTML = [
        ["Amendements déposés", nf(T.n, 0), T.titre],
        ["Adoptés", nf(s("Adopté"), 0), `${pct(s("Adopté"), T.n)} des amendements`],
        ["Irrecevables (article 40)", nf(s("Irrecevable (article 40)"), 0), "auraient alourdi une charge ou réduit une recette publique"],
        ["Du gouvernement", gouv ? nf(gouv.n, 0) : "0", gouv ? `${pct(gouv.adoptes, gouv.n)} adoptés, contre ${pct(adDep, nDep)} pour les députés` : ""],
      ].map(kpi).join("");

      const sorts = ORDRE.filter((k) => s(k));
      $("titre-sorts").textContent = `Ce que deviennent les ${nf(T.n, 0)} amendements`;
      barChart($("graphe-sorts"), { libelles: sorts, fmt: (v) => nf(v, 0), series: [{ nom: "Amendements", cls: "c1", valeurs: sorts.map(s) }] });

      const G = T.groupes.slice(0, 16);
      barChart($("graphe-groupes"), { libelles: G.map((g) => g.nom), fmt: (v) => nf(v, 0),
        series: [{ nom: "Déposés", cls: "c6", valeurs: G.map((g) => g.n) }, { nom: "Adoptés", cls: "c1", valeurs: G.map((g) => g.adoptes) }] });
      $("table-groupes").innerHTML = `<thead><tr><th style="text-align:left">Auteur</th><th>Déposés</th><th>Adoptés</th><th>Taux d'adoption</th><th>Irrecevables (art. 40)</th></tr></thead><tbody>` +
        T.groupes.map((g) => `<tr><th scope="row">${esc(lib(g.nom))}</th><td>${nf(g.n, 0)}</td><td>${nf(g.adoptes, 0)}</td><td>${pct(g.adoptes, g.n)}</td><td>${nf(g.art40, 0)}</td></tr>`).join("") + "</tbody>";

      $("bloc-missions").hidden = !T.missions.length;
      $("table-missions").innerHTML = `<thead><tr><th style="text-align:left">Mission</th><th>Amendements</th><th>Adoptés</th><th>Taux d'adoption</th></tr></thead><tbody>` +
        T.missions.map((m) => `<tr><th scope="row">${esc(m.nom)}</th><td>${nf(m.n, 0)}</td><td>${nf(m.adoptes, 0)}</td><td>${pct(m.adoptes, m.n)}</td></tr>`).join("") + "</tbody>";
    }
    $("texte").addEventListener("change", rendre);
    rendre();
  }).catch(erreur);
})();
