// Page « Subventions de l'État aux associations » : annexe « jaune » du PLF.
// Données : data/associations.json (totaux, programmes, tranches, départements, bénéficiaires)
// et data/carte_departements.json (noms des départements).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { barChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const norm = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const meur = (v) => (Math.abs(v) >= 1e9 ? `${nf(v / 1e9, 2)} Md€` : Math.abs(v) >= 1e6 ? `${nf(v / 1e6, 1)} M€` : `${nf(v, 0)} €`);
  const kpi = ([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`;

  Promise.all([getJSON("data/associations.json"), getJSON("data/carte_departements.json")]).then(([A, carte]) => {
    const ex = A.exercice, grosses = A.tranches.at(-1);
    $("sous-titre").textContent = `${meur(A.total)} versés en ${ex} : qui les reçoit, pour quoi faire`;
    $("kpis").innerHTML = [
      [`Total ${ex}`, meur(A.total), `${nf(A.subventions, 0)} subventions`],
      ["Associations aidées", nf(A.associations, 0), "identifiées par leur numéro SIREN"],
      ["Montant médian", A.tranches[1] ? "moins de 10 000 €" : "–", `${nf(Math.round(100 * (A.tranches[0].n + A.tranches[1].n) / A.tranches.reduce((s, t) => s + t.n, 0)), 0)} % des associations reçoivent moins de 10 000 €`],
      ["Plus de 10 M€", `${nf(Math.round((100 * grosses.montant) / A.total), 0)} %`, `du total, pour ${nf(grosses.n, 0)} organismes`],
    ].map(kpi).join("");

    const p = A.programmes.slice(0, 20);
    $("titre-programmes").textContent = `Par programme budgétaire (${ex})`;
    barChart($("graphe-programmes"), { libelles: p.map((x) => `${x.code} ${x.lib || ""}`.trim()), fmt: meur, marge: 320,
      series: [{ nom: `Subventions ${ex}`, cls: "c1", valeurs: p.map((x) => x.montant) }] });

    const libT = (t, i) => (i === 0 ? `moins de ${nf(t.max, 0)} €` : t.max == null ? `plus de ${meur(A.tranches[i - 1].max)}` : `${meur(A.tranches[i - 1].max)} à ${meur(t.max)}`);
    const nTot = A.tranches.reduce((s, t) => s + t.n, 0);
    $("table-tranches").innerHTML = `<thead><tr><th style="text-align:left">Reçu dans l'année</th><th>Associations</th><th>Part des associations</th><th>Montant</th><th>Part du montant</th></tr></thead><tbody>` +
      A.tranches.map((t, i) => `<tr><th scope="row">${libT(t, i)}</th><td>${nf(t.n, 0)}</td><td>${nf((100 * t.n) / nTot, 1)} %</td><td>${meur(t.montant)}</td><td>${nf((100 * t.montant) / A.total, 1)} %</td></tr>`).join("") + "</tbody>";

    $("titre-top").textContent = `Les ${nf(A.top.length, 0)} principaux bénéficiaires (${ex})`;
    $("note-top").textContent = `Seuls les ${nf(A.top.length, 0)} plus gros bénéficiaires sont listés ici (plus de ${meur(A.top.at(-1).montant)} chacun) ; la liste complète est sur data.economie.gouv.fr.`;
    function tableTop() {
      const q = norm($("cherche").value.trim());
      const l = A.top.filter((b) => !q || norm(`${b.nom} ${b.commune} ${b.objet}`).includes(q));
      $("compte").textContent = q ? `${l.length} résultat${l.length > 1 ? "s" : ""}` : "";
      $("table-top").innerHTML = `<thead><tr><th style="text-align:left">Bénéficiaire</th><th>Montant</th><th style="text-align:left">Siège</th><th>Programmes</th><th style="text-align:left">Objet (subvention principale)</th></tr></thead><tbody>` +
        l.slice(0, 300).map((b) => `<tr><th scope="row">${b.siren ? `<a href="https://annuaire-entreprises.data.gouv.fr/entreprise/${b.siren}" rel="noopener" target="_blank">${esc(b.nom)}</a>` : esc(b.nom)}</th><td>${meur(b.montant)}</td><td style="text-align:left">${esc(b.commune)}</td><td>${b.programmes.join(", ")}</td><td style="text-align:left">${esc(b.objet)}</td></tr>`).join("") + "</tbody>";
    }
    $("cherche").addEventListener("input", tableTop);
    tableTop();

    const d = Object.entries(A.departements).filter(([c]) => carte.chemins[c]).sort((a, b) => b[1] - a[1]).slice(0, 25);
    barChart($("graphe-deps"), { libelles: d.map(([c]) => `${carte.chemins[c].nom} (${c})`), fmt: meur,
      series: [{ nom: `Subventions ${ex}`, cls: "c1", valeurs: d.map(([, v]) => v) }] });
  }).catch(erreur);
})();
