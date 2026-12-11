// Page « Simuler la trajectoire de la dette » : curseurs -> FinsimDette.trajectoire -> graphiques.
(() => {
  const { getJSON, apuHelpers, erreur, nf } = globalThis.FinsimCommun;
  const { COFOG } = globalThis.FinsimLabels;
  const { lineChart } = globalThis.FinsimCharts;
  const { trajectoire } = globalThis.FinsimDette;
  const $ = (id) => document.getElementById(id);

  // [clé URL, libellé, min, max, pas, unité, aide]
  const GROUPES = [
    ["Croissance et inflation", [
      ["g", "Croissance réelle du PIB", -2, 4, 0.1, "%/an", "Moyenne de long terme autour de 1 % pour la France"],
      ["i", "Inflation", 0, 5, 0.1, "%/an", "Cible de la BCE : 2 %"],
      ["pr", "Gains de productivité supplémentaires", 0, 1, 0.05, "%/an", "Réformes, innovation : s'ajoute à la croissance"],
    ]],
    ["Taux d'intérêt", [
      ["t", "Taux d'emprunt de marché", 0, 7, 0.1, "%", "Taux auquel l'État emprunte aujourd'hui (OAT)"],
      ["m", "Maturité moyenne de la dette", 3, 15, 0.5, "ans", "Vitesse à laquelle le taux de marché se diffuse au stock"],
    ]],
    ["Solde et effort", [
      ["dp", "Déficit primaire de départ", -2, 6, 0.1, "% PIB", "Déficit hors intérêts (déduit d'Eurostat)"],
      ["ef", "Effort budgétaire annuel", 0, 1.5, 0.05, "pt PIB/an", "Baisse du déficit primaire chaque année"],
      ["pl", "Plancher de déficit primaire", -3, 3, 0.1, "% PIB", "L'effort s'arrête à ce niveau (négatif = excédent)"],
      ["mu", "Multiplicateur budgétaire", 0, 1.5, 0.1, "", "Effet récessif de l'effort sur la croissance de l'année"],
    ]],
    ["Chocs et leviers", [
      ["sh", "Choc ponctuel l'an prochain", -2, 10, 0.5, "% PIB", "Récession, crise sanitaire, plan de relance…"],
      ["fr", "Fraude récupérée en plus", 0, 30, 1, "Md€/an", "Recettes supplémentaires nettes chaque année"],
      ["ac", "Une dépense accélère", -3, 5, 0.1, "%/an", "Croissance en plus (ou en moins) de la politique choisie ci-dessous, par rapport au PIB"],
    ]],
  ];
  const DEFAUT = { g: 1, i: 1.8, pr: 0, t: 3.2, m: 8.5, ef: 0, pl: -1, mu: 0, sh: 0, fr: 0, ac: 0 };
  let fonction = "GF10"; // politique publique du levier « une dépense accélère »
  const SCENARIOS = [
    ["tendanciel", "Rien ne change", "Le déficit primaire actuel est maintenu, croissance et taux à leur niveau moyen.", {}],
    ["effort", "Redressement progressif", "Effort de 0,5 point de PIB par an jusqu'à un léger excédent primaire, avec un effet modéré sur la croissance.", { ef: 0.5, pl: -0.5, mu: 0.5 }],
    ["fort", "Effort rapide", "Effort de 1 point par an jusqu'à un excédent primaire de 1 %, avec un multiplicateur élevé.", { ef: 1, pl: -1, mu: 0.8 }],
    ["taux", "Choc de taux", "Les marchés exigent 1,5 point de plus ; aucun effort supplémentaire.", { t: 4.7 }],
    ["taux-effort", "Choc de taux et redressement", "Taux de marché à 4,7 % malgré un effort de 0,5 point par an.", { t: 4.7, ef: 0.5, pl: -1, mu: 0.5 }],
    ["molle", "Croissance molle", "Croissance de 0,5 % et inflation de 1,5 %.", { g: 0.5, i: 1.5 }],
    ["dynamique", "Croissance dynamique", "Croissance de 1,6 % portée par la productivité, effort modéré.", { g: 1.3, pr: 0.3, ef: 0.3, pl: 0, mu: 0.5 }],
    ["recession", "Récession l'an prochain", "Choc ponctuel de 3 points de PIB (comme 2020, en plus petit), puis retour au tendanciel.", { sh: 3 }],
    ["fraude", "Lutte contre la fraude", "15 Md€ de recettes récupérées en plus chaque année, sans autre effort.", { fr: 15 }],
    ["vieillissement", "Protection sociale qui accélère", "Les dépenses de protection sociale croissent de 1 % par an plus vite que le PIB (vieillissement), sans effort.", { ac: 1 }],
  ];

  let apu, h, depart, histo, valeurs = { ...DEFAUT };
  const params = new URLSearchParams(location.search);

  function pointDeDepart() {
    const ans = Object.keys(apu.dette.S13.PC_GDP).filter((a) => apu.comptes.PC_GDP?.B9?.[a] != null && apu.comptes.PC_GDP?.D41PAY?.[a] != null).sort();
    const a = ans[ans.length - 1];
    const dette = apu.dette.S13.PC_GDP[a];
    const interets = apu.comptes.PC_GDP.D41PAY[a];
    const detteAvant = apu.dette.S13.MIO_EUR[String(+a - 1)];
    return {
      annee: +a, dette, pib: h.pib(a) / 1000,
      tauxApparent: (apu.comptes.MIO_EUR.D41PAY[a] / detteAvant) * 100,
      deficitPrimaire: -apu.comptes.PC_GDP.B9[a] - interets,
      deficit: -apu.comptes.PC_GDP.B9[a], interets, detteMd: apu.dette.S13.MIO_EUR[a] / 1000,
    };
  }

  function leviers() {
    $("leviers").innerHTML = GROUPES.map(([titre, ls]) => `<fieldset class="levier-groupe"><legend>${titre}</legend>` +
      ls.map(([k, lib, min, max, pas, u, aide]) => `<label class="levier"><span class="levier-lib">${lib}<b id="v-${k}"></b></span>` +
        `<input type="range" id="r-${k}" min="${min}" max="${max}" step="${pas}" data-u="${u}"><small>${aide}</small></label>`).join("") + "</fieldset>").join("");
    // Choix de la politique publique qui accélère : part dans le PIB, dernière année connue (COFOG)
    const sel = document.createElement("select");
    sel.id = "fonction"; sel.setAttribute("aria-label", "Politique publique qui accélère");
    sel.replaceChildren(...Object.keys(apu.depenses.S13.PC_GDP ?? {}).filter((c) => /^GF\d\d$/.test(c))
      .map((c) => new Option(`${COFOG[c] ?? c} (${nf(partFonction(c), 1)} % du PIB)`, c)));
    sel.value = fonction;
    sel.addEventListener("change", () => { fonction = sel.value; rendre(); });
    $("r-ac").closest("label").append(sel);
    for (const [, ls] of GROUPES) for (const [k] of ls) {
      $(`r-${k}`)?.addEventListener("input", (e) => { valeurs[k] = +e.target.value; $("scenario").value = ""; $("desc-scenario").textContent = "Scénario personnalisé."; rendre(); });
    }
  }

  function synchroCurseurs() {
    for (const [, ls] of GROUPES) for (const [k, , , , pas, u] of ls) {
      $(`r-${k}`).value = valeurs[k];
      $(`v-${k}`).textContent = ` ${nf(valeurs[k], pas < 0.1 ? 2 : pas < 1 ? 1 : 0)} ${u}`;
    }
  }

  function partFonction(c) {
    const s = apu.depenses.S13.PC_GDP?.[c] ?? {};
    const a = Object.keys(s).sort().pop();
    return a ? s[a] : 0;
  }

  function rendre() {
    synchroCurseurs();
    const v = valeurs;
    const res = trajectoire({
      depart: { ...depart, deficitPrimaire: v.dp },
      croissance: v.g, inflation: v.i, productivite: v.pr, tauxMarche: v.t, maturite: v.m,
      effort: v.ef, plancher: v.pl, multiplicateur: v.mu, choc: v.sh, fraude: v.fr, horizon: 10,
      derive: v.ac ? { part: partFonction(fonction), acceleration: v.ac } : null,
    });
    const L = res.lignes, a5 = L[4], a10 = L[9];
    const pct = (x) => `${nf(x, 1)} %`;
    $("kpis").innerHTML = [
      [`Dette fin ${depart.annee}`, pct(depart.dette), `${nf(depart.detteMd, 0)} Md€ · donnée réelle`, "reel"],
      [`Dette fin ${a5.annee}`, pct(a5.dette), `${nf(a5.detteMd, 0)} Md€`, "proj"],
      [`Dette fin ${a10.annee}`, pct(a10.dette), `${res.variation >= 0 ? "+" : ""}${nf(res.variation, 1)} points en 10 ans`, "proj"],
      [`Charge d'intérêts ${a10.annee}`, `${nf(a10.interetsMd, 0)} Md€`, `${pct(a10.interets)} du PIB (${pct(depart.interets)} en ${depart.annee})`, "proj"],
    ].map(([t, x, n, b]) => `<div class="kpi"><div class="kpi-t">${t} <span class="badge ${b}">${b === "reel" ? "réel" : "projection"}</span></div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    const g0 = ((1 + v.g / 100) * (1 + v.i / 100) * (1 + v.pr / 100) - 1) * 100;
    const stab = (depart.dette * (g0 - v.t)) / (100 + g0);
    $("verdict").className = `verdict ${res.stabilisee ? "ok" : "ko"}`;
    $("verdict").innerHTML = (res.stabilisee
      ? `<b>La dette se stabilise</b> ou baisse en fin de période (${nf(L[8].dette, 1)} % puis ${nf(a10.dette, 1)} %).`
      : `<b>La dette continue de monter</b> en fin de période (${nf(L[8].dette, 1)} % puis ${nf(a10.dette, 1)} %).`) +
      ` Avec une croissance nominale de ${nf(g0, 1)} % et un taux de marché de ${nf(v.t, 1)} %, il faudrait à terme un ${stab >= 0 ? "déficit" : "excédent"} primaire de ${nf(Math.abs(stab), 1)} % du PIB pour la stabiliser au niveau actuel (aujourd'hui : déficit de ${nf(v.dp, 1)} %).` +
      (a10.deficit > 3 ? ` Le déficit reste au-dessus de 3 % en ${a10.annee}.` : "");

    // Graphique dette : observé + projeté, seuil 60 %
    const ans = [...histo.map((x) => x[0]), ...L.map((l) => l.annee)];
    const nH = histo.length;
    lineChart($("chart-dette"), {
      annees: ans, nReel: nH, height: 300, fmt: (x) => `${nf(x, 0)} %`, refs: [{ v: 60, lib: "Maastricht : 60 %" }],
      series: [
        { nom: "Observée", cls: "c1", valeurs: [...histo.map((x) => x[1]), ...L.map(() => null)] },
        { nom: "Projetée", cls: "c2", valeurs: [...histo.map((x, k) => (k === nH - 1 ? x[1] : null)), ...L.map((l) => l.dette)] },
      ],
    });
    const anD = [depart.annee, ...L.map((l) => l.annee)];
    lineChart($("chart-deficit"), {
      annees: anD, nReel: 1, height: 260, fmt: (x) => `${nf(x, 0)} %`, refs: [{ v: 3, lib: "Maastricht : 3 %" }],
      series: [
        { nom: "Déficit total", cls: "c2", valeurs: [depart.deficit, ...L.map((l) => l.deficit)] },
        { nom: "dont intérêts", cls: "c4", valeurs: [depart.interets, ...L.map((l) => l.interets)] },
        { nom: "Déficit primaire", cls: "c3", valeurs: [v.dp, ...L.map((l) => l.deficitPrimaire)] },
      ],
    });
    $("table").innerHTML = "<thead><tr><th>Année</th><th>Croissance réelle</th><th>Croissance nominale g</th><th>Taux apparent r</th><th>r − g</th><th>Déficit primaire</th><th>Intérêts</th><th>Déficit total</th><th>Dette (% PIB)</th><th>Dette (Md€)</th></tr></thead><tbody>" +
      L.map((l) => `<tr><th scope="row">${l.annee}</th><td>${pct(l.croissanceReelle)}</td><td>${pct(l.croissanceNominale)}</td><td>${nf(l.tauxApparent, 2)} %</td>` +
        `<td>${l.ecartRG >= 0 ? "+" : ""}${nf(l.ecartRG, 1)} pt</td><td>${pct(l.deficitPrimaire)}</td><td>${pct(l.interets)}</td><td>${pct(l.deficit)}</td><td><b>${pct(l.dette)}</b></td><td>${nf(l.detteMd, 0)}</td></tr>`).join("") + "</tbody>";

    // URL partageable
    const q = new URLSearchParams();
    if ($("scenario").value) q.set("s", $("scenario").value);
    for (const [k, x] of Object.entries(v)) q.set(k, String(+x.toFixed(2)));
    if (v.ac) q.set("fn", fonction);
    history.replaceState(null, "", `?${q}`);
  }

  function charger(id) {
    const sc = SCENARIOS.find((s) => s[0] === id) ?? SCENARIOS[0];
    valeurs = { ...DEFAUT, dp: +depart.deficitPrimaire.toFixed(1), ...sc[3] };
    if (sc[3].ac && $("fonction")) { fonction = "GF10"; $("fonction").value = fonction; }
    $("scenario").value = sc[0];
    $("desc-scenario").textContent = sc[2];
    rendre();
  }

  Promise.all([getJSON("data/apu.json"), getJSON("data/europe.json").catch(() => null)]).then(([d, eu]) => {
    apu = d; h = apuHelpers(apu);
    // Taux de marché de départ : dernier taux à 10 ans mensuel de la France (Eurostat)
    const tm = Object.entries(eu?.taux_10ans_mensuel_fr ?? {}).sort().pop();
    if (tm) {
      DEFAUT.t = +tm[1].toFixed(1);
      for (const sc of SCENARIOS) if (sc[0].startsWith("taux")) sc[3].t = +(tm[1] + 1.5).toFixed(1);
      SCENARIOS.find((s) => s[0] === "taux")[2] = `Les marchés exigent 1,5 point de plus qu'aujourd'hui (${nf(tm[1], 2)} % en ${tm[0]}) ; aucun effort supplémentaire.`;
      SCENARIOS.find((s) => s[0] === "taux-effort")[2] = `Taux de marché à ${nf(tm[1] + 1.5, 1)} % malgré un effort de 0,5 point par an.`;
      $("aide-taux").textContent = `Taux de marché de départ : ${nf(tm[1], 2)} %, rendement de l'État à 10 ans en ${tm[0]} (Eurostat irt_lt_mcby_m).`;
    }
    if (/^GF\d\d$/.test(params.get("fn") ?? "")) fonction = params.get("fn");
    depart = pointDeDepart();
    histo = Object.entries(apu.dette.S13.PC_GDP).map(([a, x]) => [+a, x]).filter(([a]) => a <= depart.annee).sort((x, y) => x[0] - y[0]);
    DEFAUT.dp = +depart.deficitPrimaire.toFixed(1);
    $("scenario").replaceChildren(new Option("Personnalisé", ""), ...SCENARIOS.map(([id, lib]) => new Option(lib, id)));
    leviers();
    $("scenario").addEventListener("change", (e) => e.target.value && charger(e.target.value));
    $("reset").addEventListener("click", () => charger("tendanciel"));
    $("copier").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(location.href); } catch { /* file:// : presse-papiers parfois refusé */ }
      $("copie").hidden = false; setTimeout(() => { $("copie").hidden = true; }, 2000);
    });
    globalThis.FinsimCommun.surLargeur(rendre);
    // Lecture de l'URL : scénario, puis curseurs explicitement fournis
    charger(params.get("s") ?? "tendanciel");
    let perso = false;
    for (const k of Object.keys(DEFAUT)) if (params.has(k) && !Number.isNaN(+params.get(k))) { valeurs[k] = +params.get(k); perso = true; }
    if (perso) rendre();
  }).catch(erreur);
})();
