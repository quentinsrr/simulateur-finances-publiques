// Page « Retraites et prestations sociales » (DREES, comptes de la protection sociale).
(() => {
  const { getJSON, apuHelpers, formateur, erreur, nf, avantApres, programmeDesControles } = globalThis.FinsimCommun;
  const { sankey } = globalThis.FinsimSankey;
  const { lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);

  const RISQUES = { "E11-2": "Vieillesse-survie (retraites)", "E11-1": "Santé", "E11-3": "Famille", "E11-4": "Emploi (chômage)", "E11-5": "Logement", "E11-6": "Pauvreté-exclusion" };
  // Familles d'organismes (secteur institutionnel) : couleur fixe par famille
  const FAMILLES = {
    S13141: ["Sécurité sociale (régimes obligatoires)", "c3"], S13142: ["Hôpitaux publics, France Travail", "c3"],
    S13111: ["État", "c1"], S13112: ["Opérateurs de l'État", "c1"], S1313: ["Collectivités locales", "c2"],
    S12_OA: ["Mutuelles et assurances", "c4"], S12_FP: ["Fonds de pension", "c4"], S11_S12A: ["Employeurs privés", "c4"],
    S15: ["Associations", "c5"], S13_S11: ["Régimes des entreprises publiques", "c1"],
  };
  const COURTS = {
    "Caisse nationale d’assurance vieillesse": "CNAV (retraite de base des salariés)",
    "Association générale des institutions de retraite des cadres et association des régimes de retraite complémentaire des salariés": "Agirc-Arrco (complémentaire des salariés)",
    "Régimes pour les agents de l'État (y compris ex-L)": "Retraites des fonctionnaires de l'État",
    "Autres régimes spéciaux": "Régimes spéciaux (CNRACL, SNCF…)",
    "Caisse nationale d’assurance maladie": "Assurance maladie (CNAM)",
    "Caisse nationale des allocations familiales": "Allocations familiales (CNAF)",
    "Caisse nationale de solidarité pour l'autonomie": "Autonomie (CNSA)",
    "Institution de retraite complémentaire des agents non titulaires de l’État et des collectivités publiques": "Ircantec",
    "CNAVPL base complementaire": "Professions libérales (CNAVPL)",
    "Régime d'intervention sociale des départements": "Départements (RSA, APA, ASE…)",
    "Régime d'intervention sociale de l'État": "État (aides sociales)",
    "Régime des crédits d'impôt de l'État": "État (crédits d'impôt)",
    "UNEDIC et autres régimes": "Unédic (assurance chômage)",
    "Régime d'intervention sociale des hôpitaux publics": "Hôpitaux publics",
    "Entreprises d'assurance - contrats collectifs": "Assureurs (contrats collectifs)",
    "Institutions de prévoyance - contrats collectifs": "Institutions de prévoyance",
    "Mutuelles - contrats collectifs": "Mutuelles (contrats collectifs)",
    "Organismes de retraite professionnelle supplémentaire - contrats collectifs": "Retraite supplémentaire (ORPS)",
    "Régime additionnel de la fonction publique": "RAFP (additionnel fonction publique)",
  };
  const court = (r) => COURTS[r] ?? (r.length > 48 ? `${r.slice(0, 46)}…` : r);
  // Hiérarchie des codes : E11-2 (risque) > E11-21 (sous-risque) > E11-21.1 (prestation)
  const enfants = (code, codes) => {
    const re = code.includes("-") && code.split("-")[1].length === 1
      ? new RegExp(`^${code}\\d$`) : new RegExp(`^${code.replace(".", "\\.")}\\.\\d+$`);
    return codes.filter((c) => re.test(c));
  };

  let ps, h, vue = "E11-2", programme;
  // Avec un programme : dépenses des mesures par thème (points de PIB) -> risques de la DREES ;
  // un thème réparti sur deux risques l'est au prorata de leur taille. Chaque prestation et
  // chaque régime d'un risque varie au prorata.
  const THEMES_RISQUES = { "retraites": ["E11-2"], "assurance chômage et travail": ["E11-4"],
    "prestations sociales et famille": ["E11-3", "E11-6"], "immigration": ["E11-6"] };
  const params = new URLSearchParams(location.search);
  if (params.get("risque") in RISQUES || params.get("risque") === "tout") vue = params.get("risque");

  function rendre(a, unite) {
    const fmt = formateur(unite, a, h);
    const brutTot = (c) => ps.totaux[c]?.[a] ?? 0;
    const delta = {};
    const prog = programme?.();
    if (prog && h.pib(a)) for (const [th, rs] of Object.entries(THEMES_RISQUES)) {
      const x = (prog.themes[th] ?? 0) * h.pib(a) / 100, base = rs.reduce((t, r) => t + brutTot(r), 0);
      if (x && base > 0) for (const r of rs) delta[r] = (delta[r] ?? 0) + x * brutTot(r) / base;
    }
    const risque = (c) => c.slice(0, 5) === "E11-0" ? null : c.slice(0, 5);
    const facteur = (c) => { const r = risque(c); return r && delta[r] && brutTot(r) > 0 ? Math.max(0, 1 + delta[r] / brutTot(r)) : 1; };
    const ajout = Object.values(delta).reduce((t, x) => t + x, 0);
    const tot = (c) => c === "E11-0" ? brutTot(c) + ajout : brutTot(c) * facteur(c);
    const detBrut = ps.detail[a] ?? {};
    // détail par régime : chaque code d'un risque suit le facteur du risque ; le total E11-0 est
    // recalculé régime par régime comme la somme des risques
    const det = !ajout ? detBrut : Object.fromEntries(Object.entries(detBrut).map(([c, rs]) => [c, c === "E11-0"
      ? Object.fromEntries(Object.keys(rs).map((r) => [r, Object.keys(RISQUES).reduce((t, k) => t + (detBrut[k]?.[r] ?? 0) * facteur(k), 0) + (rs[r] - Object.keys(RISQUES).reduce((t, k) => t + (detBrut[k]?.[r] ?? 0), 0))]))
      : Object.fromEntries(Object.entries(rs).map(([r, v]) => [r, v * facteur(c)]))]));
    const codes = Object.keys(ps.libelles);
    const prive = Object.entries(det["E11-0"] ?? {}).filter(([r]) => !ps.regimes[r].startsWith("S13")).reduce((s, [, v]) => s + v, 0);

    $("kpis").innerHTML = [
      ["Prestations sociales", tot("E11-0"), `${nf((tot("E11-0") / h.pib(a)) * 100, 1)} % du PIB`],
      ["Retraites et réversion", tot("E11-2"), `${nf((tot("E11-2") / tot("E11-0")) * 100, 0)} % des prestations`],
      ["Santé (soins, invalidité, AT-MP)", tot("E11-1"), `${nf((tot("E11-1") / tot("E11-0")) * 100, 0)} % des prestations`],
      ["Versé par des organismes privés", prive, "mutuelles, prévoyance, fonds de pension, employeurs"],
    ].map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t} · ${a}</div><div class="kpi-v">${fmt(v)}</div><div class="kpi-n">${n}</div></div>`).join("");

    const nodes = [], links = [];
    if (vue === "tout") {
      $("titre-sankey").textContent = `Qui verse les prestations, pour quels risques (${a})`;
      $("aide").textContent = "Rubans : des familles d'organismes vers les risques, puis vers les sous-risques. Cliquez sur un risque pour voir le détail par régime.";
      const fam = {};
      for (const r of Object.keys(RISQUES)) {
        for (const [regime, v] of Object.entries(det[r] ?? {})) {
          const [lib, cls] = FAMILLES[ps.regimes[regime]] ?? ["Autres", "c6"];
          fam[lib] = fam[lib] ?? { cls, liens: {} };
          fam[lib].liens[r] = (fam[lib].liens[r] ?? 0) + v;
        }
      }
      const fams = Object.entries(fam).sort((x, y) => sum(y[1].liens) - sum(x[1].liens));
      for (const [lib, { cls, liens }] of fams) {
        nodes.push({ id: `f:${lib}`, label: lib, col: 0, cls });
        for (const [r, v] of Object.entries(liens)) links.push({ source: `f:${lib}`, target: r, value: v, cls });
      }
      for (const r of Object.keys(RISQUES).sort((x, y) => tot(y) - tot(x))) {
        nodes.push({ id: r, label: RISQUES[r], col: 1, cls: "dep", clickable: true });
        for (const s of enfants(r, codes).sort((x, y) => tot(y) - tot(x))) {
          nodes.push({ id: s, label: ps.libelles[s], col: 2, cls: "dep2" });
          links.push({ source: r, target: s, value: tot(s), cls: "dep2" });
        }
      }
      $("legende").innerHTML = '<span><i class="key c3"></i>Sécurité sociale</span><span><i class="key c1"></i>État</span><span><i class="key c2"></i>Collectivités</span><span><i class="key c4"></i>Organismes privés</span>';
    } else {
      $("titre-sankey").textContent = `${RISQUES[vue]} : quel régime verse quoi (${a})`;
      $("aide").textContent = "Rubans : de chaque régime vers chaque type de prestation. Les petits régimes sont regroupés.";
      const prestations = enfants(vue, codes).flatMap((s) => enfants(s, codes)).filter((p) => tot(p) > 0);
      const parRegime = {};
      for (const p of prestations) for (const [regime, v] of Object.entries(det[p] ?? {})) {
        parRegime[regime] = parRegime[regime] ?? {};
        parRegime[regime][p] = v;
      }
      const tri = Object.entries(parRegime).map(([r, l]) => [r, l, sum(l)]).sort((x, y) => y[2] - x[2]);
      const principaux = tri.slice(0, 11), reste = tri.slice(11);
      const autres = {};
      for (const [, l] of reste) for (const [p, v] of Object.entries(l)) autres[p] = (autres[p] ?? 0) + v;
      if (reste.length) principaux.push([`Autres régimes (${reste.length})`, autres, sum(autres)]);
      for (const [r, l] of principaux) {
        const [, cls] = FAMILLES[ps.regimes[r]] ?? ["", "c6"];
        nodes.push({ id: `r:${r}`, label: court(r), col: 0, cls, title: r });
        for (const [p, v] of Object.entries(l)) links.push({ source: `r:${r}`, target: p, value: v, cls });
      }
      for (const p of prestations.sort((x, y) => tot(y) - tot(x))) nodes.push({ id: p, label: ps.libelles[p], col: 1, cls: "dep" });
      $("legende").innerHTML = '<span><i class="key c3"></i>Sécurité sociale</span><span><i class="key c1"></i>État</span><span><i class="key c2"></i>Collectivités</span><span><i class="key c4"></i>Organismes privés</span>';

      $("titre-table").textContent = `${RISQUES[vue]} : principaux régimes (${a})`;
      $("table").innerHTML = "<thead><tr><th>Régime</th><th>Montant</th><th>Part</th></tr></thead><tbody>" +
        tri.slice(0, 15).map(([r, , v]) => `<tr><th scope="row" title="${r}">${court(r)}</th><td>${fmt(v)}</td><td>${nf((v / tot(vue)) * 100, 1)} %</td></tr>`).join("") + "</tbody>";
    }
    if (vue === "tout") {
      $("titre-table").textContent = `Prestations par risque (${a})`;
      $("table").innerHTML = "<thead><tr><th>Risque</th><th>Montant</th><th>Part</th></tr></thead><tbody>" +
        Object.keys(RISQUES).sort((x, y) => tot(y) - tot(x)).map((r) => `<tr><th scope="row">${RISQUES[r]}</th><td>${fmt(tot(r))}</td><td>${nf((tot(r) / tot("E11-0")) * 100, 1)} %</td></tr>`).join("") + "</tbody>";
    }
    sankey($("sankey"), {
      nodes, links, format: fmt, height: 600, labelLeft: window.innerWidth < 760 ? 130 : 300,
      onNodeClick: (id) => { vue = id; majBoutons(); rendre(a, unite); },
    });
    params.set("risque", vue); params.set("annee", a); params.set("unite", unite);
    history.replaceState(null, "", `?${params}`);
  }

  const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);

  // Unité des séries longues : euros courants, % du PIB (Insee) ou euros constants (déflateur du PIB)
  function historique() {
    const annees = Object.keys(ps.totaux["E11-0"]).sort();
    const unite = $("unite-histo").value;
    const pib = macro?.pib ?? {}, prix = macro?.prix_pib ?? {};
    const derPrix = annees.filter((a) => prix[a]).pop();
    const conv = (v, an) => {
      if (v === null || v === undefined) return null;
      if (unite === "pib") return pib[an] ? (v * 1e6 * 100) / pib[an] : null;
      if (unite === "constants") return prix[an] ? (v / 1000) * (prix[derPrix] / prix[an]) : null;
      return v / 1000;
    };
    const fmt = unite === "pib" ? (x) => `${nf(x, x === 0 ? 0 : x < 1 ? 2 : 1)} %` : (x) => `${nf(x, 0)} Md€`;
    const lib = { courants: "en milliards d'euros courants (non corrigés de l'inflation)", pib: "en % du PIB", constants: `en milliards d'euros constants de ${derPrix} (corrigés de l'inflation par le prix du PIB)` }[unite];
    $("titre-histo").textContent = `Prestations par risque, ${annees[0]}–${annees[annees.length - 1]}`;
    $("aide-histo").textContent = `Prestations versées par risque, ${lib}. Un graphique par risque, chacun avec sa propre échelle.`;
    const box = $("histo");
    box.replaceChildren();
    for (const r of ["E11-0", ...Object.keys(RISQUES)]) {
      const valeurs = annees.map((an) => conv(ps.totaux[r]?.[an], an));
      const cell = document.createElement("div");
      cell.className = "multiple";
      const der = valeurs[valeurs.length - 1];
      cell.innerHTML = `<div class="multiple-head"><span>${r === "E11-0" ? "Total des prestations" : RISQUES[r]}</span><b>${der === null ? "–" : fmt(der)}</b></div><div class="chart-box"></div>`;
      box.append(cell);
      lineChart(cell.querySelector(".chart-box"), {
        annees: annees.map(Number), nReel: annees.length, height: 150,
        series: [{ nom: RISQUES[r] ?? "Total", cls: "c1", valeurs }], fmt,
      });
    }
    params.set("histo", unite);
    history.replaceState(null, "", `?${params}`);
  }

  function majBoutons() {
    $("vues").querySelectorAll("input").forEach((i) => { i.checked = i.value === vue; });
  }

  let macro = null;
  Promise.all([getJSON("data/protection_sociale.json"), getJSON("data/apu.json"), getJSON("data/macro.json").catch(() => null)]).then(([d, apu, m]) => {
    ps = d; h = apuHelpers(apu); macro = m;
    if (!macro) $("unite-histo").querySelectorAll("option:not([value=courants])").forEach((o) => { o.disabled = true; });
    if (macro && ["courants", "pib", "constants"].includes(params.get("histo"))) $("unite-histo").value = params.get("histo");
    $("unite-histo").addEventListener("change", historique);
    const choix = [["tout", "Vue d'ensemble"], ["E11-2", "Retraites"], ["E11-1", "Santé"], ["E11-3", "Famille"], ["E11-4", "Chômage"], ["E11-5", "Logement"], ["E11-6", "Pauvreté"]];
    $("vues").insertAdjacentHTML("beforeend", choix.map(([v, l]) => `<label><input type="radio" name="vue" value="${v}"> ${l}</label>`).join(""));
    majBoutons();
    // Années : celles du détail par régime (2020+), et PIB/population disponibles
    const annees = Object.keys(ps.detail).sort();
    const selA = $("annee"), selU = $("unite");
    selA.replaceChildren(...annees.slice().reverse().map((x) => new Option(x, x)));
    if (annees.includes(params.get("annee"))) selA.value = params.get("annee");
    if (params.get("unite")) selU.value = params.get("unite");
    programme = programmeDesControles();
    const go = () => avantApres(() => rendre(selA.value, selU.value));
    selA.addEventListener("change", go); selU.addEventListener("change", go);
    $("vues").addEventListener("change", (e) => { vue = e.target.value; go(); });
    globalThis.FinsimCommun.surLargeur(() => { go(); historique(); });
    go(); historique();
  }).catch(erreur);
})();
