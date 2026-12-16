// Page « Opérateurs de l'État » : budgets initiaux et emplois (jaune budgétaire du PLF).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { barChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const md = (v) => `${nf(v / 1e9, 1)} Md€`;
  const meur = (v) => `${nf(v / 1e6, 0)}`;

  getJSON("data/operateurs.json").then((d) => {
    const ops = d.lignes.map((l) => Object.fromEntries(d.colonnes.map((c, i) => [c, l[i]])));
    for (const o of ops) o.public = o.subvention_etat + o.fiscalite;
    const somme = (xs, k) => xs.reduce((t, o) => t + (o[k] || 0), 0);
    const charges = somme(ops, "charges"), produits = somme(ops, "produits");

    $("kpis").innerHTML = [
      ["Opérateurs", nf(somme(ops, "nombre"), 0), `en ${ops.length} lignes du jaune ${d.annee + 1}`],
      ["Dépenses", md(charges), `budgets initiaux ${d.annee}`],
      ["Emplois", nf(somme(ops, "emplois"), 0), `ETPT payés par les opérateurs, plus ${nf(somme(ops, "emplois_etat"), 0)} payés par l'État`],
      ["Financé par l'État", `${nf((somme(ops, "public") / produits) * 100, 0)} %`, `${md(somme(ops, "public"))} de subventions et d'impôts affectés`],
    ].map(([t, v, s]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${s}</div></div>`).join("");

    // Par mission
    const parM = {};
    for (const o of ops) {
      const m = (parM[o.mission ?? "Autre"] ??= { charges: 0, public: 0 });
      m.charges += o.charges; m.public += o.public;
    }
    const missions = Object.keys(parM).sort((a, b) => parM[b].charges - parM[a].charges);
    const dessinerMissions = () => barChart($("missions"), {
      libelles: missions, marge: 300, fmt: md,
      series: [{ nom: "Dépenses", cls: "c1", valeurs: missions.map((m) => parM[m].charges) },
        { nom: "dont financé par l'État", cls: "c2", valeurs: missions.map((m) => parM[m].public) }],
    });
    dessinerMissions();
    addEventListener("resize", dessinerMissions);
    $("mission").innerHTML += missions.map((m) => `<option>${m}</option>`).join("");

    // Tableau triable et filtrable
    const COLS = [
      ["nom", "Opérateur", (o) => o.nom + (o.statut ? ` <span class="hint">(${o.statut})</span>` : "")],
      ["nombre", "Nb", (o) => nf(o.nombre, 0)],
      ["charges", "Dépenses (M€)", (o) => meur(o.charges)],
            ["emplois", "Emplois (ETPT)", (o) => o.emplois_etat ? `<span title="plus ${nf(o.emplois_etat, 0)} ETPT payés par l'État">${nf(o.emplois, 0)}*</span>` : nf(o.emplois, 0)],
      ["public", "Payé par l'État (M€)", (o) => meur(o.public)],
      ["part", "Part État", (o) => o.produits ? `${nf((o.public / o.produits) * 100, 0)} %` : "–"],
    ];
    for (const o of ops) o.part = o.produits ? o.public / o.produits : 0;
    let tri = "charges", desc = true;
    const norm = (s) => (s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    function rendre() {
      const q = norm($("cherche").value), m = $("mission").value;
      const xs = ops.filter((o) => (!m || o.mission === m) && (!q || norm(`${o.nom} ${o.mission} ${o.ministere}`).includes(q)));
      xs.sort((a, b) => { const r = typeof a[tri] === "string" ? a[tri].localeCompare(b[tri], "fr") : a[tri] - b[tri]; return desc ? -r : r; });
      $("table").innerHTML = `<thead><tr>${COLS.map(([k, l]) => `<th data-k="${k}" style="cursor:pointer${k === "nom" ? ";text-align:left" : ""}">${l}${k === tri ? (desc ? " ▼" : " ▲") : ""}</th>`).join("")}</tr></thead><tbody>` +
        xs.map((o) => `<tr title="${o.mission ?? ""} · ${o.ministere ?? ""}">${COLS.map(([k, , f]) => `<td${k === "nom" ? ' style="text-align:left"' : ' class="num"'}>${f(o)}</td>`).join("")}</tr>`).join("") + "</tbody>";
      $("table").querySelectorAll("th").forEach((th) => th.addEventListener("click", () => {
        desc = th.dataset.k === tri ? !desc : th.dataset.k !== "nom"; tri = th.dataset.k; rendre();
      }));
      $("resume").textContent = `${xs.length} lignes, ${nf(somme(xs, "nombre"), 0)} opérateurs : ${md(somme(xs, "charges"))} de dépenses, ${nf(somme(xs, "emplois"), 0)} emplois.`;
    }
    $("cherche").addEventListener("input", rendre);
    $("mission").addEventListener("change", rendre);
    rendre();
  }).catch(erreur);
})();
