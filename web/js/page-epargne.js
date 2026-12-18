// Page « Épargne et flat tax » : data/epargne.json (taux réglementés, fiscalité, encours, inflation,
// coût des exonérations) ; calculs dans js/epargne-calc.js.
(() => {
  const { getJSON, erreur, nf, suivre } = globalThis.FinsimCommun;
  const { lineChart, barChart } = globalThis.FinsimCharts;
  const { tauxA, tauxMoyen, simuler } = globalThis.FinsimEpargne;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const pct = (v, d = 2) => (v == null ? "–" : `${nf(v, d)} %`);
  const eur = (v) => `${nf(Math.round(v), 0)} €`;
  const md = (v) => `${nf(v / 1e9, 2)} Md€`;
  const dateFr = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }).replace(/^1 /, "1er ");
  const kpi = ([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`;
  const params = new URLSearchParams(location.search);

  getJSON("data/epargne.json").then((d) => {
    const aujourdhui = new Date().toISOString().slice(0, 10), anCourant = +aujourdhui.slice(0, 4);
    const la = d.livrets.livret_a, lep = d.livrets.lep;
    const inflation = Object.fromEntries(Object.entries(d.inflation).map(([a, v]) => [+a, v]));
    const ansInf = Object.keys(inflation).map(Number), anInf = Math.max(...ansInf);
    const ft = d.flat_tax.at(-1), psNow = tauxA(d.prelevements_sociaux, aujourdhui);
    const pelNow = d.pel.generations.at(-1);

    $("kpis").innerHTML = [
      ["Livret A et LDDS", pct(tauxA(la.taux, aujourdhui), 2), `depuis le ${dateFr(la.taux.at(-1).depuis)}, net d'impôt`],
      ["LEP", pct(tauxA(lep.taux, aujourdhui), 2), `sous condition de revenus, net d'impôt`],
      ["PEL ouvert en " + pelNow.depuis.slice(0, 4), pct(pelNow.taux, 2), `brut, avant flat tax de ${pct(ft.ir + ft.ps, 1)}`],
      ["Flat tax", pct(ft.ir + ft.ps, 1), `${pct(ft.ir, 1)} d'impôt + ${pct(ft.ps, 1)} de prélèvements sociaux`],
      [`Inflation ${anInf}`, pct(inflation[anInf], 1), "indice des prix harmonisé, Eurostat"],
    ].map(kpi).join("");

    // 1. Taux moyens annuels et inflation
    const an0 = 2008, ans = Array.from({ length: anCourant - an0 + 1 }, (_, i) => an0 + i);
    const moyLA = ans.map((a) => tauxMoyen(la.taux, a)), moyLEP = ans.map((a) => tauxMoyen(lep.taux, a));
    const infl = ans.map((a) => inflation[a] ?? null);
    lineChart($("graphe-taux"), { annees: ans, fmt: (v) => pct(v, 1), height: 280, series: [
      { nom: "Livret A, LDDS", cls: "c1", valeurs: moyLA },
      { nom: "LEP", cls: "c2", valeurs: moyLEP },
      { nom: "Inflation", cls: "c3", valeurs: infl },
    ] });
    const reel = (t, i) => (t == null || i == null ? null : ((1 + t / 100) / (1 + i / 100) - 1) * 100);
    lineChart($("graphe-reel"), { annees: ans, fmt: (v) => pct(v, 1), height: 240, series: [
      { nom: "Livret A, LDDS", cls: "c1", valeurs: ans.map((_, i) => reel(moyLA[i], infl[i])) },
      { nom: "LEP", cls: "c2", valeurs: ans.map((_, i) => reel(moyLEP[i], infl[i])) },
    ] });
    const negatifs = ans.filter((_, i) => (reel(moyLA[i], infl[i]) ?? 0) < 0);
    $("titre-reel").textContent = `Taux réel : le Livret A a perdu face à l'inflation ${negatifs.length} années sur ${ans.filter((_, i) => infl[i] != null).length}`;

    // 2. Simulateur
    const PRODUITS = {
      livret_a: { lib: "Livret A ou LDDS", produit: () => ({ type: "livret", serie: la.taux }) },
      lep: { lib: "LEP", produit: () => ({ type: "livret", serie: lep.taux }) },
      pel: { lib: "PEL (taux de l'année d'ouverture)", produit: (debut) => ({ type: "pel", taux: tauxA(d.pel.generations, `${debut}-01-01`) }) },
    };
    $("produit").innerHTML = Object.entries(PRODUITS).map(([k, p]) => `<option value="${k}">${p.lib}</option>`).join("");
    const ansSim = Array.from({ length: anCourant - an0 + 1 }, (_, i) => an0 + i);
    const opts = (sel) => ansSim.map((a) => `<option${a === sel ? " selected" : ""}>${a}</option>`).join("");
    $("debut").innerHTML = opts(+params.get("debut") || 2016);
    $("fin").innerHTML = opts(+params.get("fin") || anCourant);
    if (PRODUITS[params.get("produit")]) $("produit").value = params.get("produit");
    if (params.get("montant")) $("montant").value = params.get("montant");

    function rendre() {
      const k = $("produit").value, montant = Math.max(0, +$("montant").value || 0);
      let debut = +$("debut").value, fin = +$("fin").value;
      if (fin < debut) { fin = debut; $("fin").value = fin; }
      const produit = PRODUITS[k].produit(debut);
      const l = simuler({ produit, montant, debut, fin, fiscal: { ps: d.prelevements_sociaux, ir: ft.ir }, inflation });
      const der = l.at(-1), interets = l.reduce((s, x) => s + x.brut, 0), impots = l.reduce((s, x) => s + x.impot, 0);
      const perte = montant - der.reel;
      $("kpis-sim").innerHTML = [
        [`Capital au 31 décembre ${fin}`, eur(der.nominal), `${eur(interets - impots)} d'intérêts nets`],
        [`En euros de ${debut}`, eur(der.reel), perte > 0 ? `pouvoir d'achat perdu : ${eur(perte)}` : `pouvoir d'achat gagné : ${eur(-perte)}`],
        ["Impôts et prélèvements", eur(impots), k === "pel" ? `sur ${eur(interets)} d'intérêts bruts` : "intérêts exonérés"],
      ].map(kpi).join("");
      const ansL = l.map((x) => x.annee);
      lineChart($("graphe-sim"), { annees: ansL, fmt: eur, zero: false, height: 240, series: [
        { nom: "Capital", cls: "c1", valeurs: l.map((x) => x.nominal) },
        { nom: `Capital en euros de ${debut}`, cls: "c2", valeurs: l.map((x) => x.reel) },
      ], refs: [{ v: montant, lib: "Montant placé" }] });
      $("table-sim").innerHTML = `<thead><tr><th style="text-align:left">Année</th><th>Taux moyen</th><th>Intérêts bruts</th><th>Impôts</th><th>Inflation</th><th>Capital</th><th>En euros de ${debut}</th></tr></thead><tbody>` +
        l.map((x) => `<tr><td style="text-align:left">${x.annee}</td><td>${pct(produit.type === "pel" ? produit.taux : tauxMoyen(produit.serie, x.annee))}</td><td>${eur(x.brut)}</td><td>${eur(x.impot)}</td><td>${pct(x.inflation, 1)}${x.hypothese ? "*" : ""}</td><td>${eur(x.nominal)}</td><td>${eur(x.reel)}</td></tr>`).join("") + "</tbody>";
      const hyp = l.some((x) => x.hypothese) ? ` * Inflation pas encore publiée : celle de ${anInf} est reprise.` : "";
      $("hyp-sim").textContent = `Versement unique au 1er janvier, intérêts capitalisés chaque 31 décembre, sans retrait ni plafond. ${k === "pel"
        ? "PEL : taux fixé à l'ouverture pour toute la durée, prime d'État non comptée ; prélèvements sociaux chaque année au taux en vigueur (pour les plans ouverts avant mars 2011, ils étaient en fait payés à la clôture) ; ouvert depuis 2018, flat tax chaque année ; avant 2018, impôt sur le revenu à partir du 12e anniversaire, compté ici au taux de la flat tax."
        : "Livrets : intérêts exonérés d'impôt et de prélèvements sociaux, calculés au mois (en réalité par quinzaine)."}${hyp}`;
      for (const [cle, el] of [["produit", "produit"], ["montant", "montant"], ["debut", "debut"], ["fin", "fin"]]) params.set(cle, $(el).value);
      history.replaceState(null, "", `?${params}`);
    }
    for (const id of ["produit", "montant", "debut", "fin"]) $(id).addEventListener(id === "montant" ? "input" : "change", rendre);
    $("produit").addEventListener("change", () => suivre("epargne_simulation", { produit: $("produit").value }));
    rendre();

    // 3. Fiscalité
    $("table-fisc").innerHTML = `<thead><tr><th style="text-align:left">Placement</th><th style="text-align:left">Fiscalité des revenus en ${anCourant}</th><th>Plafond</th></tr></thead><tbody>` + [
      [la.lib, la.fiscalite, la.plafond_note],
      [lep.lib, lep.fiscalite, lep.plafond_note],
      [d.pel.lib, d.pel.fiscalite, `${nf(d.pel.plafond, 0)} €`],
      ["Assurance-vie", `Prélèvements sociaux de 17,2 % (non relevés en 2026). Impôt à 12,8 %, réduit à 7,5 % après 8 ans dans la limite d'un abattement annuel (4 600 € pour une personne seule, 9 200 € pour un couple) et sous conditions de montant versé.`, "aucun"],
      ["PEA (actions)", `Après 5 ans : gains exonérés d'impôt sur le revenu, prélèvements sociaux de ${pct(psNow, 1)}. Avant 5 ans : flat tax.`, "150 000 €"],
      ["Compte-titres, compte à terme, livret bancaire", `Flat tax de ${pct(ft.ir + ft.ps, 1)} sur les intérêts, dividendes et plus-values (ou barème de l'impôt sur option).`, "aucun"],
    ].map(([a, b, c]) => `<tr><th scope="row">${esc(a)}</th><td style="text-align:left;white-space:normal">${esc(b)}</td><td>${esc(c)}</td></tr>`).join("") + "</tbody>";
    const ps = d.prelevements_sociaux, fts = d.flat_tax;
    $("table-ps").innerHTML = `<thead><tr><th style="text-align:left">Depuis le</th><th>Prélèvements sociaux</th><th>Flat tax (impôt + prélèvements)</th><th style="text-align:left">Source</th></tr></thead><tbody>` +
      ps.map((p) => {
        const f = tauxA(fts.map((x) => ({ depuis: x.depuis, taux: x.ir + x.ps })), p.depuis);
        return `<tr><td style="text-align:left">${dateFr(p.depuis)}</td><td>${pct(p.taux, 1)}</td><td>${f == null ? "–" : pct(f, 1)}</td><td style="text-align:left">${p.sources.map((s) => `<a href="${esc(d.sources[s].url)}" rel="noopener" target="_blank">${esc(d.sources[s].lib.split(",")[0])}</a>`).join(", ")}${p.verifie ? "" : " <span class=\"hint\">(à relire)</span>"}</td></tr>`;
      }).join("") + "</tbody>";
    $("fisc-notes").innerHTML = `<p class="hint">${esc(d.flat_tax_note)}</p><p class="hint">Restent à 17,2 % de prélèvements sociaux en 2026 : ${d.exceptions_2026.map(esc).join(" ; ")}.</p>`;

    // 4. Portefeuille des ménages
    const pf = d.portefeuille, postes = [...pf.postes].sort((a, b) => b.encours - a.encours);
    const GROUPES = { reglemente: "var(--c1)", taux: "var(--c2)", actions: "var(--c3)", autres: "var(--c4)" };
    $("titre-portefeuille").textContent = `Où les ménages placent leur argent : ${nf(pf.total, 0)} Md€ fin ${pf.annee}`;
    barChart($("graphe-portefeuille"), {
      libelles: postes.map((p) => `${p.lib} (${nf((100 * p.encours) / pf.total, 1)} %)`),
      fmt: (v) => `${nf(v, 0)} Md€`, couleurs: (i) => GROUPES[postes[i].groupe],
      series: [{ nom: `Encours fin ${pf.annee} (Md€)`, cls: "c1", valeurs: postes.map((p) => p.encours) }],
    });
    $("note-portefeuille").innerHTML = `Couleurs : épargne réglementée (Livret A, LDDS, LEP, PEL…), autres placements sans risque de perte (dépôts, comptes à terme, assurance-vie en euros), placements en actions, autres. ${esc(pf.note)} Source : <a href="${esc(d.sources[pf.source].url)}" rel="noopener" target="_blank">${esc(d.sources[pf.source].lib)}</a>.`;

    // 5. Coût des exonérations
    const niches = d.niches, ansN = [...new Set(niches.flatMap((n) => Object.keys(n.m)))].sort();
    const total = (a) => niches.reduce((s, n) => s + (n.m[a] ?? 0), 0);
    if (niches.length) {
      $("titre-niches").textContent = `Ce que coûtent les exonérations à l'État : ${md(total(ansN[0]))} en ${ansN[0]}`;
      const tri = [...niches].sort((a, b) => (b.m[ansN[0]] ?? 0) - (a.m[ansN[0]] ?? 0));
      $("table-niches").innerHTML = `<thead><tr><th style="text-align:left">Exonération</th>${ansN.map((a, i) => `<th>${a}${i ? " (prévision)" : ""}</th>`).join("")}</tr></thead><tbody>` +
        tri.map((n) => `<tr><th scope="row">${esc(n.lib)}</th>${ansN.map((a) => `<td>${n.m[a] == null ? "–" : md(n.m[a])}</td>`).join("")}</tr>`).join("") +
        `<tr><th scope="row"><b>Total</b></th>${ansN.map((a) => `<td><b>${md(total(a))}</b></td>`).join("")}</tr></tbody>`;
    }

    // 6. Sources
    $("sources").innerHTML = Object.values(d.sources).map((s) => `<li><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.lib)}</a></li>`).join("") +
      `<li>${esc(d.inflation_source)}</li>`;
  }).catch(erreur);
})();
