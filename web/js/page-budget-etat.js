// Page « Budget de l'État » : missions -> nature des dépenses (titres), ou mission -> programmes -> titres.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { sankey } = globalThis.FinsimSankey;
  const { barChart, lineChart } = globalThis.FinsimCharts;
  // Lignes de la situation mensuelle budgétaire correspondant à chaque titre du PLF
  const SMB_TITRES = {
    1: "Dotation des pouvoirs publics", 2: "Dépenses de personnel", 3: "Dépenses de fonctionnement",
    4: "Charges de la dette de l’Etat", 5: "Dépenses d’investissement", 6: "Dépenses d’intervention",
    7: "Dépenses d’opérations financières",
  };
  let ex = null;
  const $ = (id) => document.getElementById(id);
  const TITRES = {
    1: "Dotations des pouvoirs publics", 2: "Personnel", 3: "Fonctionnement", 4: "Charge de la dette",
    5: "Investissement", 6: "Intervention (transferts)", 7: "Opérations financières",
  };
  const fmt = (v) => `${nf(v / 1e9, v < 1e10 ? 2 : 1)} Md€`;
  let be, mission = null;
  const params = new URLSearchParams(location.search);

  function lignes(loi) {
    const rd = $("rd").checked;
    // colonnes : type, code_mission, mission, programme, libelle_programme, titre, credits
    return be.lois[loi].filter((r) => r[0] === "BG" && (rd || r[1] !== "RD") && r[6] > 0);
  }

  function rendre() {
    const loi = $("annee").value;
    const L = lignes(loi);
    const total = L.reduce((s, r) => s + r[6], 0);
    const parTitre = {};
    for (const r of L) parTitre[r[5]] = (parTitre[r[5]] ?? 0) + r[6];
    const parMission = {};
    for (const r of L) parMission[r[2]] = (parMission[r[2]] ?? 0) + r[6];
    const missions = Object.entries(parMission).sort((x, y) => y[1] - x[1]);

    $("kpis").innerHTML = [
      [`Budget général, PLF ${loi}`, fmt(total), $("rd").checked ? "y compris remboursements et dégrèvements" : "hors remboursements et dégrèvements"],
      ["Personnel (titre 2)", fmt(parTitre[2] ?? 0), `${nf(((parTitre[2] ?? 0) / total) * 100, 0)} % des crédits`],
      ["Intervention (titre 6)", fmt(parTitre[6] ?? 0), `${nf(((parTitre[6] ?? 0) / total) * 100, 0)} % : aides, prestations, dotations`],
      ["Charge de la dette (titre 4)", fmt(parTitre[4] ?? 0), `${nf(((parTitre[4] ?? 0) / total) * 100, 0)} % des crédits`],
    ].map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");

    const nodes = [], links = [];
    const titreNode = (t) => ({ id: `t${t}`, label: TITRES[t] ?? `Titre ${t}`, col: 2, cls: "dep" });
    if (!mission) {
      $("titre-sankey").textContent = `Missions → nature des dépenses (PLF ${loi})`;
      $("aide").textContent = "Cliquez sur une mission pour voir ses programmes. Les missions de moins de 2 % du budget sont regroupées.";
      const grandes = missions.filter(([, v]) => v / total >= 0.02).map(([m]) => m);
      const nom = (m) => (grandes.includes(m) ? m : "Autres missions");
      const agg = {};
      for (const r of L) {
        const k = `${nom(r[2])}|${r[5]}`;
        agg[k] = (agg[k] ?? 0) + r[6];
      }
      for (const m of [...grandes, "Autres missions"]) nodes.push({ id: `m:${m}`, label: m, col: 0, cls: "c1", clickable: m !== "Autres missions" });
      for (const [k, v] of Object.entries(agg)) {
        const [m, t] = k.split("|");
        links.push({ source: `m:${m}`, target: `t${t}`, value: v, cls: "c1" });
      }
      Object.keys(parTitre).forEach((t) => nodes.push({ ...titreNode(t), col: 1 }));
      $("titre-table").textContent = `Missions du budget général (PLF ${loi})`;
      $("table").innerHTML = "<thead><tr><th>Mission</th><th>Crédits de paiement</th><th>Part</th></tr></thead><tbody>" +
        missions.map(([m, v]) => `<tr><th scope="row"><a href="#" data-m="${m}">${m}</a></th><td>${fmt(v)}</td><td>${nf((v / total) * 100, 1)} %</td></tr>`).join("") + "</tbody>";
    } else {
      const LM = L.filter((r) => r[2] === mission);
      const tm = LM.reduce((s, r) => s + r[6], 0);
      $("titre-sankey").textContent = `${mission} : programmes → nature des dépenses (PLF ${loi}, ${fmt(tm)})`;
      $("aide").textContent = "Rubans : de la mission vers ses programmes, puis vers la nature des dépenses.";
      nodes.push({ id: "M", label: mission, col: 0, cls: "c1" });
      const progs = {};
      for (const r of LM) {
        const p = `${r[3]} – ${r[4]}`;
        progs[p] = progs[p] ?? {};
        progs[p][r[5]] = (progs[p][r[5]] ?? 0) + r[6];
      }
      const tri = Object.entries(progs).sort((x, y) => sum(y[1]) - sum(x[1]));
      for (const [p, ts] of tri) {
        nodes.push({ id: `p:${p}`, label: p.length > 55 ? `${p.slice(0, 53)}…` : p, col: 1, cls: "dep", title: p });
        links.push({ source: "M", target: `p:${p}`, value: sum(ts), cls: "c1" });
        for (const [t, v] of Object.entries(ts)) links.push({ source: `p:${p}`, target: `t${t}`, value: v, cls: "dep2" });
      }
      [...new Set(LM.map((r) => r[5]))].forEach((t) => nodes.push(titreNode(t)));
      $("titre-table").textContent = `Programmes de la mission ${mission}`;
      $("table").innerHTML = "<thead><tr><th>Programme</th><th>Crédits</th><th>Part</th></tr></thead><tbody>" +
        tri.map(([p, ts]) => `<tr><th scope="row">${p}</th><td>${fmt(sum(ts))}</td><td>${nf((sum(ts) / tm) * 100, 1)} %</td></tr>`).join("") + "</tbody>";
    }
    $("legende").innerHTML = "";
    $("retour").hidden = !mission;
    sankey($("sankey"), {
      nodes, links, format: fmt, height: mission ? 520 : 640, labelLeft: window.innerWidth < 760 ? 130 : 360,
      labelRight: mission ? 230 : 260,
      onNodeClick: (id) => { mission = id.slice(2); rendre(); },
    });
    $("table").querySelectorAll("a[data-m]").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault(); mission = a.dataset.m; rendre(); window.scrollTo({ top: 0, behavior: "smooth" });
    }));
    if (ex) execution(loi, parTitre, total);
    params.set("loi", loi); mission ? params.set("mission", mission) : params.delete("mission");
    params.set("rd", $("rd").checked ? "1" : "0");
    history.replaceState(null, "", `?${params}`);
  }

  // Exécution : valeur d'une ligne de la situation mensuelle à une date donnée
  function execution(loi, parTitre, total) {
    const idx = (lib) => ex.lignes.findIndex((l) => l[2] === lib);
    const dates = Object.keys(ex.mois).filter((d) => d.startsWith(loi)).sort();
    const box = $("exec");
    if (!dates.length || $("rd").checked) {
      box.replaceChildren();
      $("aide-exec").textContent = $("rd").checked ? "Comparaison disponible hors remboursements et dégrèvements (décochez la case)." : `Exécution ${loi} pas encore publiée.`;
      return;
    }
    const d = dates[dates.length - 1];
    const complet = d.endsWith("12-31");
    const val = (lib) => ex.mois[d][idx(lib)] ?? 0;
    const tot = val("Total dépenses nettes du budget général");
    $("titre-exec").textContent = `Voté (PLF ${loi}) et exécuté ${complet ? `en ${loi}` : `au ${d.split("-").reverse().join("/")}`}`;
    $("aide-exec").textContent = `Budget général hors remboursements et dégrèvements : ${fmt(total)} votés, ${fmt(tot)} exécutés` +
      (complet ? ` (écart ${nf(((tot - total) / total) * 100, 1)} %).` : " (cumul depuis janvier, année en cours).");
    const ts = Object.keys(SMB_TITRES).filter((t) => parTitre[t] || val(SMB_TITRES[t]));
    barChart(box, {
      libelles: ts.map((t) => TITRES[t]), fmt,
      series: [{ nom: "Voté (PLF)", cls: "c4", valeurs: ts.map((t) => parTitre[t] ?? 0) },
        { nom: "Exécuté", cls: "c1", valeurs: ts.map((t) => val(SMB_TITRES[t])) }],
    });
  }

  function profilMensuel() {
    const i = ex.lignes.findIndex((l) => l[2] === "Solde budgétaire");
    const ans = [...new Set(Object.keys(ex.mois).map((d) => d.slice(0, 4)))].sort();
    const cls = ["c4", "c2", "c1", "c3", "c5"];
    $("leg-mois").innerHTML = ans.map((a, k) => `<span><i class="key ${cls[k % 5]}"></i>${a}</span>`).join("");
    lineChart($("mois"), {
      annees: Array.from({ length: 12 }, (_, k) => k + 1), nReel: 12, height: 300, fmt: (x) => `${nf(x, 0)} Md€`,
      series: ans.map((a, k) => ({
        nom: a, cls: cls[k % 5],
        valeurs: Array.from({ length: 12 }, (_, m) => {
          const d = Object.keys(ex.mois).find((x) => x.startsWith(`${a}-${String(m + 1).padStart(2, "0")}`));
          return d ? ex.mois[d][i] / 1e9 : null;
        }),
      })),
    });
  }

  const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);

  Promise.all([getJSON("data/budget_etat.json"), getJSON("data/execution_etat.json").catch(() => null)]).then(([d, e]) => {
    be = d; ex = e;
    const lois = Object.keys(be.lois).sort().reverse();
    $("annee").replaceChildren(...lois.map((l) => new Option(`PLF ${l}`, l)));
    if (lois.includes(params.get("loi"))) $("annee").value = params.get("loi");
    $("rd").checked = params.get("rd") === "1";
    mission = params.get("mission");
    $("annee").addEventListener("change", () => { mission = null; rendre(); });
    $("rd").addEventListener("change", rendre);
    $("retour").addEventListener("click", () => { mission = null; rendre(); });
    window.addEventListener("resize", () => { rendre(); if (ex) profilMensuel(); });
    rendre();
    if (ex) profilMensuel();
  }).catch(erreur);
})();
