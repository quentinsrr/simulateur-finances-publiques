// Page « Logement » : data/logement.json (Insee : indices Notaires-Insee, salaires ; BCE : taux des
// crédits à l'habitat) et data/inflation.json (prix à la consommation, loyers) ;
// calculs dans js/menages-calc.js et js/inflation-calc.js.
(() => {
  const { getJSON, erreur, nf, suivre } = globalThis.FinsimCommun;
  const { lineChart } = globalThis.FinsimCharts;
  const { derniere, glissementTrim, moisAvant } = globalThis.FinsimInflation;
  const { moyenneAnnuelle, base100, credit } = globalThis.FinsimMenages;
  const $ = (id) => document.getElementById(id);
  const pct = (v, d = 0) => (v == null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(Math.abs(v), d)} %`);
  const eur = (v) => (v == null ? "–" : `${nf(Math.round(v / 1000) * 1000, 0)} €`);
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const moisFr = (p) => `${MOIS[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}`;
  const trimFr = (t) => `${t.slice(-1)}e trimestre ${t.slice(0, 4)}`.replace(/^1e/, "1er");
  const kpi = ([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`;
  const params = new URLSearchParams(location.search);
  const majURL = (k, v) => { params.set(k, v); history.replaceState(null, "", `?${params}`); };

  Promise.all([getJSON("data/logement.json"), getJSON("data/inflation.json")]).then(([L, I]) => {
    const S = L.series, obs = (k) => S[k]?.obs ?? {};
    const A = (k) => moyenneAnnuelle(obs(k));
    const prix = A("france"), salaire = obs("salaire"), median = obs("salaire_median");
    const taux = obs("taux_credit"), tauxA = A("taux_credit");
    const ipc = I.postes["00"].indice, loyers = I.postes["041"]?.indice ?? {};
    const tDer = derniere(obs("france")), mTaux = derniere(taux);
    // années communes aux prix des logements et aux salaires
    const ans = Object.keys(prix).filter((a) => salaire[a] != null).sort(), anFin = ans.at(-1);
    const hausse = (s, de, a) => (s[de] && s[a] ? (s[a] / s[de] - 1) * 100 : null);
    const capMedian = (a, t) => credit({ revenu: median[a] / 12, taux: t, annees: 25 }).capital;
    const anMed = derniere(median);

    $("kpis").innerHTML = [
      ["Prix des logements anciens", pct(glissementTrim(obs("france"), tDer), 1), `sur un an, ${trimFr(tDer)}`],
      [`De ${ans[0]} à ${anFin}`, `${pct(hausse(prix, ans[0], anFin))}`, `prix des logements, contre ${pct(hausse(salaire, ans[0], anFin))} pour le salaire net moyen`],
      ["Taux des crédits immobiliers", `${nf(taux[mTaux], 2)} %`, `${moisFr(mTaux)} ; ${nf(taux[moisAvant(mTaux, 12)] ?? NaN, 2)} % un an plus tôt`],
      ["Un salaire médian peut emprunter", eur(capMedian(anMed, taux[mTaux])), `sur 25 ans au taux de ${moisFr(mTaux)}, salarié seul au salaire médian ${anMed} (${nf(median[anMed] / 12, 0)} € net par mois)`],
    ].map(kpi).join("");

    // 1. Indices rebasés
    $("base").innerHTML = ans.slice(0, -1).map((a) => `<option${a === (params.get("base") ?? ans[0]) ? " selected" : ""}>${a}</option>`).join("");
    function rendreIndices() {
      const b = $("base").value, xs = ans.filter((a) => a >= b);
      const ligne = (s) => { const r = base100(s, b); return r ? xs.map((a) => r[a] ?? null) : xs.map(() => null); };
      lineChart($("graphe-indices"), { annees: xs, fmt: (v) => nf(v, 0), zero: false, height: 300, refs: [{ v: 100, lib: `${b} = 100` }], series: [
        { nom: "Prix des logements anciens, France", cls: "c1", valeurs: ligne(prix) },
        { nom: "Paris", cls: "c2", valeurs: ligne(A("paris")) },
        { nom: "Province", cls: "c3", valeurs: ligne(A("province")) },
        { nom: "Salaire net moyen", cls: "c4", valeurs: ligne(salaire) },
        { nom: "Loyers", cls: "c5", valeurs: ligne(loyers) },
        { nom: "Prix à la consommation", cls: "c6", valeurs: ligne(ipc) },
      ] });
      const ecart = ((prix[anFin] / prix[b]) / (salaire[anFin] / salaire[b]) - 1) * 100;
      $("titre-indices").textContent = `Prix des logements, salaires et loyers depuis ${b}`;
      $("note-indices").textContent = `Moyennes annuelles, base 100 en ${b}, euros courants. De ${b} à ${anFin}, les prix des logements anciens ont évolué de ${pct(hausse(prix, b, anFin))}, le salaire net moyen de ${pct(hausse(salaire, b, anFin))}, les loyers de ${pct(hausse(loyers, b, anFin))} et l'ensemble des prix à la consommation de ${pct(hausse(ipc, b, anFin))}. Rapporté au salaire, un logement coûte ${ecart >= 0 ? `${nf(ecart, 0)} % de plus` : `${nf(-ecart, 0)} % de moins`} qu'en ${b}.`;
      majURL("base", b);
    }
    $("base").addEventListener("change", rendreIndices);
    rendreIndices();

    // 2. Taux mensuels
    const mois = Object.keys(taux).sort();
    const tMin = mois.reduce((m, p) => (taux[p] < taux[m] ? p : m));
    $("titre-taux").textContent = `Le taux des crédits immobiliers : ${nf(taux[mTaux], 2)} % en ${moisFr(mTaux)}, après un plancher de ${nf(taux[tMin], 2)} % en ${moisFr(tMin)}`;
    lineChart($("graphe-taux"), { annees: mois, fmt: (v) => `${nf(v, 1)} %`, height: 240, series: [
      { nom: "Taux des nouveaux crédits à l'habitat", cls: "c1", valeurs: mois.map((p) => taux[p]) },
    ] });

    // 3. Pouvoir d'achat immobilier du salaire médian
    const ansP = Object.keys(tauxA).filter((a) => median[a] != null && prix[a] != null).sort();
    const cap = Object.fromEntries(ansP.map((a) => [a, capMedian(a, tauxA[a])]));
    const surf = Object.fromEntries(ansP.map((a) => [a, cap[a] / prix[a]]));
    const s0 = ansP[0], sFin = ansP.at(-1);
    const sMax = ansP.reduce((m, a) => (surf[a] > surf[m] ? a : m));
    const ind = base100(surf, s0);
    $("titre-pouvoir").textContent = `Ce qu'un salaire médian permet d'acheter : ${pct(ind[sFin] - 100)} de ${s0} à ${sFin}`;
    lineChart($("graphe-pouvoir"), { annees: ansP, fmt: (v) => nf(v, 0), zero: false, height: 260, refs: [{ v: 100, lib: `${s0} = 100` }], series: [
      { nom: "Logement à la portée d'un salaire médian (indice)", cls: "c1", valeurs: ansP.map((a) => ind[a]) },
    ] });
    $("note-pouvoir").textContent = `Montant qu'un salarié seul au salaire net médian du secteur privé peut emprunter sur 25 ans (mensualité de 35 % de son salaire, taux moyen de l'année), divisé par l'indice des prix des logements anciens : c'est la taille du logement qu'il peut acheter, en indice ${s0} = 100. Il pouvait emprunter ${eur(cap[s0])} en ${s0}, ${eur(cap[sMax])} en ${sMax} (année la plus favorable) et ${eur(cap[sFin])} en ${sFin}, en euros courants. Le salaire a augmenté, mais les prix aussi, et les taux ont varié.`;

    // 4. Simulateur
    $("taux").value = (params.get("taux") ?? taux[mTaux]).toString();
    for (const k of ["revenu", "apport", "duree", "assurance"]) if (params.get(k)) $(k).value = params.get(k);
    const ANS_CMP = ["2000", "2005", "2010", "2015", "2021", "2023"].filter((a) => tauxA[a] != null && prix[a] != null);
    let suivi;
    function rendreCredit() {
      const revenu = +$("revenu").value || 0, apport = +$("apport").value || 0, annees = +$("duree").value;
      const t = +$("taux").value || 0, assurance = +$("assurance").value || 0;
      const c = credit({ revenu, taux: t, annees, assurance });
      $("kpis-credit").innerHTML = [
        ["Mensualité maximale", `${nf(c.total, 0)} €`, `dont ${nf(c.assurance, 0)} € d'assurance`],
        ["Montant empruntable", eur(c.capital), `sur ${annees} ans à ${nf(t, 2)} %`],
        ["Budget d'achat", eur(c.capital + apport), "avec l'apport, hors frais de notaire"],
        ["Coût des intérêts", eur(c.interets), `soit ${nf((100 * c.interets) / (c.capital || 1), 0)} % du montant emprunté`],
      ].map(kpi).join("");
      const pFin = obs("france")[tDer];
      $("table-credit").innerHTML = `<thead><tr><th style="text-align:left">Avec le taux de</th><th>Taux moyen</th><th>Montant empruntable</th><th>Prix des logements depuis</th></tr></thead><tbody>` +
        [...ANS_CMP.map((a) => [a, tauxA[a]]), [`${moisFr(mTaux)}`, taux[mTaux]]].map(([a, ta]) => {
          const k = credit({ revenu, taux: ta, annees, assurance }).capital;
          const dp = prix[a] ? (pFin / prix[a] - 1) * 100 : null;
          return `<tr><th scope="row">${a}</th><td>${nf(ta, 2)} %</td><td>${eur(k)}</td><td>${dp == null ? "–" : pct(dp)}</td></tr>`;
        }).join("") + "</tbody>";
      for (const k of ["revenu", "apport", "duree", "taux", "assurance"]) params.set(k, $(k).value);
      history.replaceState(null, "", `?${params}`);
      clearTimeout(suivi);
      suivi = setTimeout(() => suivre("logement_simulation", { duree: annees }), 1500);
    }
    for (const k of ["revenu", "apport", "duree", "taux", "assurance"]) $(k).addEventListener("input", rendreCredit);
    rendreCredit();
  }).catch(erreur);
})();
