// Page « Argent envoyé à l'étranger » : envois de fonds des ménages (Eurostat bop_rem6, par pays),
// salaires des frontaliers, aide publique au développement (OCDE).
(() => {
  const { getJSON, apuHelpers, erreur, nf, eurosConstants } = globalThis.FinsimCommun;
  const { lineChart, barChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const md = (v) => `${nf(v / 1000, 1)} Md€`;
  const meur = (v) => (v >= 1000 ? md(v) : `${nf(v, 0)} M€`);

  // Continents (leur somme fait le total « reste du monde ») et quelques sous-régions
  const REGIONS = [
    ["AFR", 0], ["AFR_N", 1], ["AFR_C_S", 1],
    ["EUR", 0], ["EU27_2020", 1], ["EUR_NEU27_2020_NEFTA", 1],
    ["ASI", 0], ["ASI_W_IR", 1], ["ASI_G", 1], ["CN_X_HK", 1],
    ["AME", 0], ["AME_C", 1], ["AME_S", 1],
    ["OCE_PLR", 0],
  ];
  const AFRIQUE_NORD = ["MA", "DZ", "TN", "EG", "LY"];

  Promise.all([getJSON("data/transferts.json"), getJSON("data/apu.json").catch(() => null)]).then(([d, apu]) => {
    const h = apu ? apuHelpers(apu) : null;
    const serie = (poste, sens, p = "WRL_REST") => d.bop[`${poste}|${sens}|${p}`] ?? {};
    const sortants = serie("D752W", "DEB");
    const annees = Object.keys(sortants).filter((a) => sortants[a] != null).sort();
    const sel = $("annee");
    sel.innerHTML = annees.slice().reverse().map((a) => `<option>${a}</option>`).join("");
    const apd = d.apd ?? {};

    // Évolution (indépendante de l'année choisie)
    const toutes = [...new Set([...annees, ...Object.keys(apd["1010"] ?? {})])].sort();
    eurosConstants($("evol"), (conv, unite) => {
      $("titre-evol").textContent = `Évolution, en milliards d'euros (${unite()})`;
      lineChart($("evol"), {
        annees: toutes.map(Number), zero: true, fmt: md,
        series: [
          { nom: "Envois de fonds des ménages (sortants)", cls: "c1", valeurs: conv(toutes.map((a) => sortants[a] ?? null), toutes) },
          { nom: "Aide publique au développement", cls: "c2", valeurs: conv(toutes.map((a) => apd["1010"]?.[a] ?? null), toutes) },
          { nom: "Salaires reçus par les frontaliers", cls: "c3", valeurs: conv(toutes.map((a) => serie("D1", "CRE")[a] ?? null), toutes) },
        ],
      });
      $("titre-evol").textContent = `Évolution, en milliards d'euros (${unite()})`;
    });

    function rendre() {
      const a = sel.value;
      const out = sortants[a], entrant = serie("D752W", "CRE")[a];
      const pop = h ? h.pop(String(Math.min(+a, Math.max(...apu.annees)))) : null;
      const apdA = apd["1010"]?.[a] != null ? a : Object.keys(apd["1010"] ?? {}).filter((x) => x <= a).pop();
      const k = [
        [`Envois de fonds sortants · ${a}`, md(out), `${pop ? `${nf((out * 1e6) / pop, 0)} € par habitant ; ` : ""}reçus de l'étranger : ${meur(entrant ?? 0)}`],
        [`Aide publique au développement · ${apdA ?? "–"}`, apdA ? md(apd["1010"][apdA]) : "–", apdA && apd.PT_RNB?.[apdA] != null ? `${nf(apd.PT_RNB[apdA], 2)} % du revenu national brut` : ""],
        [`Salaires des frontaliers · ${a}`, `${md(serie("D1", "CRE")[a] ?? 0)} reçus`, `${md(serie("D1", "DEB")[a] ?? 0)} versés à des non-résidents`],
        [`Évolution des envois depuis ${annees[0]}`, `+${nf((out / sortants[annees[0]] - 1) * 100, 0)} %`, `${md(sortants[annees[0]])} en ${annees[0]}, euros courants`],
      ];
      $("kpis").innerHTML = k.map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");

      // Pays (codes à deux lettres), du plus gros au plus petit
      const pays = Object.entries(d.bop).filter(([key]) => { const [p, s, c] = key.split("|"); return p === "D752W" && s === "DEB" && c.length === 2; })
        .map(([key, v]) => [key.split("|")[2], v[a]]).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
      const nordPublies = pays.filter(([c]) => AFRIQUE_NORD.includes(c)).reduce((t, [, v]) => t + v, 0);
      const nordCache = (serie("D752W", "DEB", "AFR_N")[a] ?? 0) - nordPublies;
      const top = pays.slice(0, 15).map(([c, v]) => [d.libelles[c] ?? c, v]);
      if (nordCache > 50) top.push(["Afrique du Nord : pays non détaillés", nordCache]);
      top.sort((x, y) => y[1] - x[1]);
      const iCache = top.findIndex(([l]) => l.startsWith("Afrique du Nord :"));
      $("titre-pays").textContent = `Envois de fonds depuis la France, par pays de destination (${a})`;
      $("note-pays").textContent = `${pays.length} pays publiés, ${md(pays.reduce((t, [, v]) => t + v, 0))} sur ${md(out)}. ` +
        (nordCache > 50 ? `En Afrique du Nord, seuls ${pays.filter(([c]) => AFRIQUE_NORD.includes(c)).map(([c]) => d.libelles[c] ?? c).join(", ") || "aucun pays"} sont détaillés : le reste de la région (${md(nordCache)}) n'est pas ventilé par pays (barre grise).` : "");
      barChart($("pays"), {
        libelles: top.map(([l]) => l), fmt: meur,
        couleurs: (i) => (i === iCache ? "var(--text-secondary)" : "var(--c1)"),
        series: [{ nom: `Envois de fonds ${a}`, cls: "c1", valeurs: top.map(([, v]) => v) }],
      });

      // Régions
      $("titre-regions").textContent = `Par région du monde (${a})`;
      $("regions").innerHTML = `<thead><tr><th>Région</th><th>Envois sortants</th><th>Part</th><th>Reçus</th></tr></thead><tbody>` +
        REGIONS.map(([c, niv]) => {
          const v = serie("D752W", "DEB", c)[a], r = serie("D752W", "CRE", c)[a];
          if (v == null) return "";
          const nom = d.libelles[c] ?? c;
          return `<tr${niv ? "" : ' class="famille"'}><th scope="row">${niv ? `<span class="retrait">${nom}</span>` : nom}</th><td>${meur(v)}</td><td>${nf((v / out) * 100, 1)} %</td><td>${r == null ? "–" : meur(r)}</td></tr>`;
        }).join("") + `<tr class="famille"><th scope="row">Total</th><td>${md(out)}</td><td>100,0 %</td><td>${meur(entrant ?? 0)}</td></tr></tbody>`;

      // APD
      const codes = ["1015", "1820", "1500", "2000", "2102"];
      // Détail : dernière année où toutes les composantes sont publiées (l'OCDE donne le total d'abord)
      const apdD = Object.keys(apd["1010"] ?? {}).filter((x) => x <= a && codes.every((c) => apd[c]?.[x] != null)).pop() ?? apdA;
      $("titre-apd").textContent = `Aide publique au développement (${apdD ?? "–"}, équivalent-don)`;
      if (apdD) {
        barChart($("apd"), {
          libelles: codes.map((c) => (c === "1820" || c === "1500" || c === "2102" ? `  ${d.apd_libelles[c]}` : d.apd_libelles[c])), fmt: md,
          couleurs: (i) => (["1820", "1500", "2102"].includes(codes[i]) ? "color-mix(in srgb, var(--c2) 55%, transparent)" : "var(--c2)"),
          series: [{ nom: `APD ${apdD}`, cls: "c2", valeurs: codes.map((c) => apd[c]?.[apdD] ?? 0) }],
        });
      }
    }
    sel.addEventListener("change", rendre);
    rendre();
  }).catch(erreur);
})();
