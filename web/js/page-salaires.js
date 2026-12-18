// Page « Salaires et pouvoir d'achat » : data/salaires.json (Insee : Smic, distribution des salaires
// du secteur privé) et data/inflation.json (prix à la consommation, pour les euros constants) ;
// calculs dans js/menages-calc.js.
(() => {
  const { getJSON, erreur, nf, suivre } = globalThis.FinsimCommun;
  const { lineChart, barChart } = globalThis.FinsimCharts;
  const { derniere } = globalThis.FinsimInflation;
  const { moyenneAnnuelle, centile, euros } = globalThis.FinsimMenages;
  const $ = (id) => document.getElementById(id);
  const pct = (v, d = 0) => (v == null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(Math.abs(v), d)} %`);
  const eur = (v) => (v == null ? "–" : `${nf(Math.round(v), 0)} €`);
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const moisFr = (p) => `${MOIS[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}`;
  const kpi = ([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`;
  const params = new URLSearchParams(location.search);

  Promise.all([getJSON("data/salaires.json"), getJSON("data/inflation.json")]).then(([D, I]) => {
    const S = D.series, obs = (k) => S[k]?.obs ?? {};
    const ipc = I.postes["00"].indice;
    const d5 = obs("d5"), anFin = derniere(d5), ans = Object.keys(d5).filter((a) => ipc[a] != null).sort();
    const reel = (v, a) => euros(v, ipc, a, anFin);
    const hausseReelle = (k, de) => { const s = obs(k); return s[de] && s[anFin] ? (reel(s[anFin], anFin) / reel(s[de], de) - 1) * 100 : null; };
    const smicNet = obs("smic_net"), mSmic = derniere(smicNet), smicA = moyenneAnnuelle(smicNet);

    $("kpis").innerHTML = [
      ["Smic net", `${eur(smicNet[mSmic])} par mois`, `${moisFr(mSmic)}, 35 heures par semaine ; ${eur(obs("smic_brut")[mSmic])} brut`],
      ["Salaire médian", `${eur(d5[anFin] / 12)} net par mois`, `${anFin}, secteur privé, temps plein : la moitié des salariés gagne moins`],
      ["Salaire moyen", `${eur(obs("moyen")[anFin] / 12)} net par mois`, `${anFin} ; la moyenne est tirée vers le haut par les hauts salaires`],
      [`Salaire médian, ${ans[0]}-${anFin}`, pct(hausseReelle("d5", ans[0])), `inflation déduite, soit ${nf(hausseReelle("d5", ans[0]) / (ans.length - 1), 1)} % par an en moyenne`],
    ].map(kpi).join("");

    // 1. Où se situe mon salaire ?
    const QUANT = [["d1", 10], ["q1", 25], ["d5", 50], ["q3", 75], ["d9", 90], ["c95", 95], ["c99", 99]];
    const points = QUANT.map(([k, p]) => [p, obs(k)[anFin]]).filter(([, v]) => v != null);
    if (params.get("net")) $("net").value = params.get("net");
    let suivi;
    function rendreMoi() {
      const net = +$("net").value || 0, an = net * 12;
      const c = centile(an, points);
      const pos = c != null ? `${nf(c, 0)} %` : an < points[0][1] ? "moins de 10 %" : "plus de 99 %";
      $("kpis-moi").innerHTML = [
        ["Vous gagnez plus que", pos, `des salariés du privé à temps plein (${anFin})`],
        ["Par rapport au Smic net", `${nf(net / smicNet[mSmic], 2)} fois`, moisFr(mSmic)],
        ["Par rapport au salaire médian", pct((an / d5[anFin] - 1) * 100), `${anFin}`],
        [`Le même pouvoir d'achat en ${ans[0]}`, `${eur(euros(net, ipc, anFin, ans[0]))} par mois`, `en euros de ${ans[0]}, aux prix de ${anFin}`],
      ].map(kpi).join("");
      const lignes = [...QUANT.map(([k, p]) => ({ lib: `${p === 50 ? "Médiane" : `${p}e centile`} : ${S[k]?.lib ?? k}`, v: (obs(k)[anFin] ?? 0) / 12, moi: false })), { lib: "Votre salaire", v: net, moi: true }].sort((a, b) => a.v - b.v);
      barChart($("graphe-repartition"), {
        libelles: lignes.map((x) => x.lib), marge: 320, fmt: eur,
        couleurs: (i) => (lignes[i].moi ? "var(--c2)" : "var(--c1)"),
        series: [{ nom: `Salaire net mensuel, ${anFin}`, cls: "c1", valeurs: lignes.map((x) => x.v) }],
      });
      $("note-repartition").textContent = `Salaires nets mensuels en équivalent temps plein, secteur privé, ${anFin}. Lecture : 10 % des salariés gagnent moins de ${eur(obs("d1")[anFin] / 12)} par mois, 10 % plus de ${eur(obs("d9")[anFin] / 12)}. Entre deux repères, la position est estimée en ligne droite.`;
      params.set("net", $("net").value);
      history.replaceState(null, "", `?${params}`);
      clearTimeout(suivi);
      suivi = setTimeout(() => suivre("salaire_position"), 1500);
    }
    $("net").addEventListener("input", rendreMoi);
    rendreMoi();

    // 2. Évolution des salaires
    const EVOL = [["d1", "10 % gagnent moins de", "c3"], ["q1", "25 % gagnent moins de", "c5"], ["d5", "Salaire médian", "c1"], ["q3", "25 % gagnent plus de", "c4"], ["d9", "10 % gagnent plus de", "c2"]];
    function rendreEvolution() {
      const cst = $("constants").checked;
      lineChart($("graphe-evolution"), { annees: ans, fmt: eur, height: 300, series: EVOL.map(([k, nom, cls]) => ({
        nom, cls, valeurs: ans.map((a) => (obs(k)[a] == null ? null : (cst ? reel(obs(k)[a], a) : obs(k)[a]) / 12)),
      })) });
      $("titre-evolution").textContent = `Les salaires de ${ans[0]} à ${anFin}${cst ? `, en euros de ${anFin}` : ", en euros courants"}`;
      const depuis = String(Math.max(+ans[0], +anFin - 5));
      $("note-evolution").textContent = `Salaires nets mensuels en équivalent temps plein, secteur privé. Inflation déduite, de ${ans[0]} à ${anFin} : ${EVOL.map(([k, nom]) => `${nom.toLowerCase()} ${pct(hausseReelle(k, ans[0]))}`).join(", ")}. Depuis ${depuis} : salaire médian ${pct(hausseReelle("d5", depuis), 1)}, 10 % les moins payés ${pct(hausseReelle("d1", depuis), 1)}, 10 % les mieux payés ${pct(hausseReelle("d9", depuis), 1)}.`;
      params.set("constants", cst ? "1" : "0");
      history.replaceState(null, "", `?${params}`);
    }
    if (params.get("constants") === "0") $("constants").checked = false;
    $("constants").addEventListener("change", rendreEvolution);
    rendreEvolution();

    // 3. Smic et salaire médian
    const ansS = ans.filter((a) => smicA[a] != null);
    const ratio = (k, a) => (100 * smicA[a] * 12) / obs(k)[a];
    const s0 = ansS[0], sF = ansS.at(-1);
    $("titre-smic").textContent = `Le Smic net vaut ${nf(ratio("d5", sF), 0)} % du salaire médian en ${sF}, contre ${nf(ratio("d5", s0), 0)} % en ${s0}`;
    lineChart($("graphe-smic"), { annees: ansS, fmt: (v) => `${nf(v, 0)} %`, zero: false, height: 260, series: [
      { nom: "Smic net en % du salaire médian", cls: "c1", valeurs: ansS.map((a) => ratio("d5", a)) },
      { nom: "Smic net en % du seuil des 10 % les moins payés", cls: "c2", valeurs: ansS.map((a) => ratio("d1", a)) },
    ] });
    const ipcM = I.regroupements?.["4018"]?.mensuel ?? {}, mRef = derniere(ipcM);
    const m0 = Object.keys(smicNet).sort()[0];
    const smicReel = (m) => euros(smicNet[m], ipcM, m, mRef);
    $("note-smic").textContent = `Smic net mensuel en moyenne annuelle (35 heures), rapporté au salaire net en équivalent temps plein du secteur privé. Le Smic est revalorisé au moins comme les prix des 20 % de ménages les plus modestes, plus la moitié du gain de pouvoir d'achat du salaire horaire de base des ouvriers et employés : il suit au moins l'inflation, ce que ne garantit aucun autre salaire. Inflation déduite, le Smic net est passé de ${eur(smicReel(m0))} en ${moisFr(m0)} à ${eur(smicNet[mSmic])} en ${moisFr(mSmic)}, en euros de ${moisFr(mRef)} (${pct((smicNet[mSmic] / smicReel(m0) - 1) * 100)}).`;

    // 4. Catégories et sexe
    const CAT = ["cadres", "prof_inter", "employes", "ouvriers", "hommes", "femmes", "moyen"];
    const cats = CAT.filter((k) => obs(k)[anFin] != null);
    $("titre-categories").textContent = `Selon la catégorie et le sexe : salaires nets moyens en ${anFin}`;
    barChart($("graphe-categories"), {
      libelles: cats.map((k) => `${k === "moyen" ? "Ensemble" : S[k].lib} (${pct(hausseReelle(k, ans[0]))} depuis ${ans[0]})`), marge: 300, fmt: eur,
      couleurs: (i) => (["hommes", "femmes", "moyen"].includes(cats[i]) ? "var(--c2)" : "var(--c1)"),
      series: [{ nom: `Salaire net mensuel moyen, ${anFin}`, cls: "c1", valeurs: cats.map((k) => obs(k)[anFin] / 12) }],
    });
    const ecartHF = (1 - obs("femmes")[anFin] / obs("hommes")[anFin]) * 100, ecartHF0 = (1 - obs("femmes")[ans[0]] / obs("hommes")[ans[0]]) * 100;
    $("note-categories").textContent = `Salaires nets moyens en équivalent temps plein, secteur privé ; entre parenthèses, l'évolution inflation déduite. À temps de travail égal, les femmes gagnent en moyenne ${nf(ecartHF, 1)} % de moins que les hommes en ${anFin}, contre ${nf(ecartHF0, 1)} % en ${ans[0]} : l'écart tient surtout aux métiers, secteurs et postes occupés ; à poste comparable, il est bien plus faible.`;
  }).catch(erreur);
})();
