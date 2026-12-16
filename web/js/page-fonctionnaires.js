// Page « Fonction publique » : effectifs (SIASP), statuts, salaires, point d'indice, métiers,
// masse salariale et départements. Toutes les données viennent de data/fonctionnaires.json (Insee)
// et data/apu.json (Eurostat).
(() => {
  const { getJSON, erreur, nf, surLargeur, apuHelpers, eurosConstants } = globalThis.FinsimCommun;
  const { lineChart, graphique } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const eur = (x) => `${nf(x, 0)} €`;
  const der = (s) => Object.keys(s ?? {}).sort().pop();
  const VERSANTS = { _T: "Ensemble", 1: "État", 2: "Territoriale", 3: "Hospitalière" };
  const STATUTS = { F_A: "Fonctionnaires de catégorie A", F_B: "Fonctionnaires de catégorie B", F_C: "Fonctionnaires de catégorie C", NT: "Contractuels et autres non-titulaires", PM: "Personnels médicaux" };
  const AGES = { Y_LT26: "Moins de 26 ans", Y26T30: "26 à 30 ans", Y31T40: "31 à 40 ans", Y41T50: "41 à 50 ans", Y51T60: "51 à 60 ans", Y_GT60: "Plus de 60 ans" };
  const CLS = ["c1", "c2", "c3", "c4", "c5", "c6"];
  let fp, apu, h;

  const E = (flux, theme) => fp.effectifs[`TCRED-TRAVAIL-EMPLOI-EFF-${flux}|${theme}`] ?? {};
  const serieAnnees = (objs) => [...new Set(objs.flatMap((o) => Object.keys(o)))].sort();

  function kpis() {
    const tot = E("FP-RATIO", "Effectifs de la fonction publique - Total"), a = der(tot);
    const fem = E("FP-RATIO", "Effectifs de la fonction publique - Femmes")[a];
    const hab = E("FP-RATIO", "Effectifs de la fonction publique pour 100 habitants")[a];
    const sal = E("FP-RATIO", "Effectifs de la fonction publique pour 100 emplois salariés")[a];
    const a0 = Object.keys(tot).sort()[0];
    const s = fp.salaires?.series["_T|_T|_T|_T"] ?? {}, aS = der(s);
    const aM = der(apu.comptes.MIO_EUR.D1PAY), masse = apu.comptes.MIO_EUR.D1PAY[aM], te = apu.comptes.MIO_EUR.TE[aM];
    $("kpis").innerHTML = [
      [`Agents publics · fin ${a}`, `${nf(tot[a] / 1e6, 2)} millions`, `${nf(((tot[a] - tot[a0]) / tot[a0]) * 100, 1)} % depuis ${a0} · ${nf((fem / tot[a]) * 100, 0)} % de femmes`],
      [`Pour 100 habitants · ${a}`, nf(hab, 1), `soit ${nf(sal, 1)} salariés sur 100 en France`],
      [`Salaire net moyen · ${aS}`, `${eur(s[aS])} par mois`, "en équivalent temps plein, primes comprises"],
      [`Masse salariale publique · ${aM}`, `${nf(masse / 1e3, 0)} Md€`, `${nf((masse / te) * 100, 1)} % de la dépense publique · ${nf((masse * 1e6) / h.pop(aM) / 12, 0)} € par habitant et par mois`],
    ].map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");
  }

  function evolution() {
    const S = [["État", "Effectifs de la fonction publique de l'Etat - Total"], ["Territoriale", "Effectifs de la fonction publique territoriale - Total"], ["Hospitalière", "Effectifs de la fonction publique hospitalière - Total"]].map(([nom, th]) => [nom, E("FP-RATIO", th)]);
    const annees = serieAnnees(S.map(([, s]) => s));
    $("titre-evol").textContent = `Effectifs par versant, ${annees[0]}-${annees.at(-1)}`;
    lineChart($("evol"), { annees, zero: true, fmt: (v) => `${nf(v / 1e6, 2)} M`, series: S.map(([nom, s], i) => ({ nom, cls: CLS[i], valeurs: annees.map((a) => s[a] ?? null) })) });
  }

  function statuts() {
    const st = fp.metiers?.statuts ?? {}, codes = Object.keys(STATUTS).filter((c) => st[`_T|${c}`]?.eqtp);
    $("titre-statuts").textContent = `Statuts, ${fp.metiers?.annee}`;
    graphique($("statuts"), { libelles: codes.map((c) => STATUTS[c]), fmt: (v) => `${nf(v / 1e3, 0)} k EQTP`,
      series: [{ nom: "Effectifs EQTP", cls: "c1", valeurs: codes.map((c) => st[`_T|${c}`].eqtp) }] });
  }

  function repartition() {
    const v = $("versant-rep").value;
    const themes = Object.keys(fp.effectifs).filter((k) => k.startsWith(`TCRED-TRAVAIL-EMPLOI-EFF-${v}|`) && !/Femmes|fonction publique/.test(k));
    const a = der(fp.effectifs[themes[0]] ?? {});
    const lib = (k) => k.split("|")[1].replace(/^Effectifs? (de la |de l'|du |des )?/, "").replace(/ - Total$/, "").replace(/^./, (c) => c.toUpperCase());
    $("titre-repartition").textContent = `Où travaillent-ils ? Fin ${a}`;
    graphique($("repartition"), { libelles: themes.map(lib), fmt: (x) => `${nf(x / 1e3, 0)} k`,
      series: [{ nom: "Agents", cls: "c1", valeurs: themes.map((k) => fp.effectifs[k][a]) }] });
  }

  function salaires() {
    const S = fp.salaires.series, mode = $("ventil").value;
    const choix = {
      versant: ["1", "2", "3", "_T"].map((v) => [VERSANTS[v], `${v}|_T|_T|_T`]),
      statut: Object.keys(STATUTS).map((c) => [STATUTS[c], `_T|${c}|_T|_T`]),
      sexe: [["Femmes", "_T|_T|F|_T"], ["Hommes", "_T|_T|M|_T"]],
      age: Object.keys(AGES).map((c) => [AGES[c], `_T|_T|_T|${c}`]),
    }[mode].filter(([, k]) => S[k]);
    const annees = serieAnnees(choix.map(([, k]) => S[k]));
    const aD = annees.at(-1);
    $("titre-salaires").textContent = `Salaire net moyen, ${annees[0]}-${aD}, euros de ${aD}`;
    lineChart($("salaires"), { annees, zero: false, fmt: eur, series: choix.map(([nom, k], i) => ({ nom, cls: CLS[i % CLS.length], valeurs: annees.map((a) => S[k][a] ?? null) })) });
    const tot = S["_T|_T|_T|_T"], a0 = Object.keys(tot).sort()[0];
    $("note-salaires").textContent = `Salaire net mensuel moyen en équivalent temps plein, primes comprises, corrigé de l'inflation (euros constants de ${aD}). Ensemble : ${eur(tot[a0])} en ${a0}, ${eur(tot[aD])} en ${aD}, soit ${nf(((tot[aD] / tot[a0]) - 1) * 100, 1)} % de pouvoir d'achat en ${aD - a0} ans. Certaines séries commencent plus tard (statuts, âges).`;
  }

  function deciles() {
    const D = fp.salaires.deciles, a = der(D["_T|CENTILE_50"] ?? {});
    const cols = ["_T", "1", "2", "3"].filter((v) => D[`${v}|CENTILE_50`]);
    $("titre-deciles").textContent = `Répartition des salaires, ${a}`;
    $("deciles").innerHTML = `<thead><tr><th>Décile</th>${cols.map((v) => `<th>${VERSANTS[v]}</th>`).join("")}</tr></thead><tbody>` +
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<tr${d === 5 ? ' class="accent"' : ""}><th scope="row">D${d}${d === 5 ? " (médiane)" : ""}</th>${cols.map((v) => `<td>${D[`${v}|CENTILE_${d}0`]?.[a] != null ? eur(D[`${v}|CENTILE_${d}0`][a]) : "–"}</td>`).join("")}</tr>`).join("") + "</tbody>";
  }

  function indice() {
    const I = fp.indice, cle = (k) => Object.keys(I).find((t) => t.includes(k) && t.includes("ensemble"));
    const brut = I[cle("brut")] ?? {}, net = I[cle("net")] ?? {};
    const periodes = Object.keys(brut).sort().filter((p) => p.endsWith("Q4") || p === der(brut));
    $("titre-indice").textContent = `Point d'indice, 2000-${der(brut).slice(0, 4)}`;
    lineChart($("indice"), { annees: periodes.map((p) => (p.endsWith("Q4") ? p.slice(0, 4) : p)), zero: false, fmt: (v) => nf(v, 0),
      series: [{ nom: "Brut", cls: "c1", valeurs: periodes.map((p) => brut[p] ?? null) }, { nom: "Net", cls: "c2", valeurs: periodes.map((p) => net[p] ?? null) }] });
  }

  function metiers() {
    const M = fp.metiers, L = M.libelles, q = norm($("q-metier").value);
    const lignes = Object.entries(M.pcs).filter(([k]) => k.startsWith("_T|")).map(([k, v]) => ({ code: k.slice(3), lib: L[k.slice(3)] ?? k.slice(3), ...v }))
      .filter((l) => !q || norm(`${l.lib} ${l.code}`).includes(q)).sort((x, y) => (y.eqtp ?? 0) - (x.eqtp ?? 0));
    $("titre-metiers").textContent = `Métiers, ${M.annee}`;
    $("metiers").innerHTML = "<thead><tr><th>Métier</th><th>Effectifs (EQTP)</th><th>Salaire net moyen</th></tr></thead><tbody>" +
      lignes.map((l) => `<tr><th scope="row">${esc(l.lib)}</th><td>${l.eqtp != null ? nf(l.eqtp, 0) : "–"}</td><td>${l.salaire != null ? eur(l.salaire) : "–"}</td></tr>`).join("") + "</tbody>";
  }

  function masse() {
    const S = [["État et organismes centraux", "S1311"], ["Collectivités locales", "S1313"], ["Sécurité sociale (dont hôpitaux)", "S1314"]];
    const val = (s, a) => apu.depenses[s]?.MIO_EUR?.D1PAY?.[a] ?? null;
    const annees = Object.keys(apu.depenses.S1311?.MIO_EUR?.D1PAY ?? apu.comptes.MIO_EUR.D1PAY).sort();
    const tot = apu.comptes.MIO_EUR.D1PAY;
    $("titre-masse").textContent = `Masse salariale, ${annees[0]}-${annees.at(-1)}`;
    const series = S.some(([, s]) => val(s, annees.at(-1)) != null)
      ? S.map(([nom, s], i) => ({ nom, cls: CLS[i], valeurs: annees.map((a) => (val(s, a) == null ? null : val(s, a) / 1e3)) }))
      : [{ nom: "Ensemble des administrations", cls: "c1", valeurs: annees.map((a) => (tot[a] == null ? null : tot[a] / 1e3)) }];
    eurosConstants($("masse"), (conv, unite) => {
      lineChart($("masse"), { annees, fmt: (v) => `${nf(v, 0)} Md€`, series: series.map((x) => ({ ...x, valeurs: conv(x.valeurs, annees) })) });
      $("titre-masse").textContent = `Masse salariale, ${annees[0]}-${annees.at(-1)}, ${unite()}`;
    });
  }

  function departements() {
    const D = fp.departements, q = norm($("q-dep").value), noms = { "2A": "Corse-du-Sud", "2B": "Haute-Corse", 972: "Martinique", 973: "Guyane", 976: "Mayotte", 67: "Bas-Rhin", 68: "Haut-Rhin", 69: "Rhône", ...(globalThis.FinsimLabels?.DEPARTEMENTS ?? {}) };
    const T = (k) => `Effectifs de la fonction publique${k}`;
    const lignes = Object.entries(D.valeurs).map(([c, v]) => ({ c, nom: noms[c] ?? "", hab: v[T(" pour 100 habitants")], tot: v[T(" - Total")], fpe: v["Effectifs de la fonction publique de l'Etat - Total"], fpt: v[T(" territoriale - Total")], fph: v[T(" hospitalière - Total")] }))
      .filter((l) => l.hab != null && (!q || norm(`${l.c} ${l.nom}`).includes(q))).sort((x, y) => y.hab - x.hab);
    $("titre-dep").textContent = `Par département, fin ${D.annee}`;
    $("departements").innerHTML = "<thead><tr><th>Département</th><th>Agents pour 100 habitants</th><th>Agents</th><th>État</th><th>Territoriale</th><th>Hospitalière</th></tr></thead><tbody>" +
      lignes.map((l) => `<tr><th scope="row">${esc(l.nom ? `${l.nom} (${l.c})` : l.c)}</th><td>${nf(l.hab, 1)}</td><td>${l.tot != null ? nf(l.tot, 0) : "–"}</td><td>${l.fpe != null ? nf(l.fpe, 0) : "–"}</td><td>${l.fpt != null ? nf(l.fpt, 0) : "–"}</td><td>${l.fph != null ? nf(l.fph, 0) : "–"}</td></tr>`).join("") + "</tbody>";
  }

  function tout() { evolution(); statuts(); repartition(); salaires(); indice(); masse(); }

  Promise.all([getJSON("data/fonctionnaires.json"), getJSON("data/apu.json"), getJSON("data/departements.json").catch(() => null)]).then(([f, a, d]) => {
    fp = f; apu = a; h = apuHelpers(a);
    if (d?.noms) globalThis.FinsimLabels = { ...(globalThis.FinsimLabels ?? {}), DEPARTEMENTS: d.noms };
    kpis(); tout(); deciles(); metiers(); departements();
    $("versant-rep").addEventListener("change", repartition);
    $("ventil").addEventListener("change", salaires);
    $("q-metier").addEventListener("input", metiers);
    $("q-dep").addEventListener("input", departements);
    surLargeur(tout);
  }).catch(erreur);
})();
