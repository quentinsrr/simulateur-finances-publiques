// Page « Barèmes d'hier et d'aujourd'hui » : data/baremes.json (impôt sur le revenu depuis 1945,
// taux de TVA et d'IS) et déflateur du PIB (data/macro.json) pour comparer un même revenu réel.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { lineChart } = globalThis.FinsimCharts;
  const { impot, tauxMarginal } = globalThis.FinsimBaremes;
  const $ = (id) => document.getElementById(id);
  const pct = (v) => `${nf(v, 1)} %`;
  const eur = (v) => `${nf(v, 0)} €`;
  const params = new URLSearchParams(location.search);

  Promise.all([getJSON("data/baremes.json"), getJSON("data/macro.json").catch(() => null)]).then(([b, macro]) => {
    const ir = b.ir, ans = Object.keys(ir).map(Number).sort((p, q) => p - q), dernier = ans.at(-1);
    const prix = macro?.prix_pib ?? {}, anRef = Math.max(...Object.keys(prix).map(Number).filter((a) => a <= dernier), 0) || dernier;
    const haut = (a) => Math.max(...ir[a].map(([, t]) => t));
    const record = ans.reduce((m, a) => (haut(a) > haut(m) ? a : m), ans[0]);
    $("kpis").innerHTML = [
      ["Taux marginal supérieur", pct(haut(dernier)), `revenus ${dernier}, au-delà de ${eur(ir[dernier].at(-1)[0])} par part`],
      ["Record historique", pct(haut(record)), `revenus ${record}`],
      ["Tranches du barème", String(ir[dernier].length), `${ir[ans[0]].length} en ${ans[0]}, ${Math.max(...ans.map((a) => ir[a].length))} au plus`],
      ["TVA, taux normal", pct(b.taux.tva_normal?.valeurs.at(-1)[1] ?? 0), `depuis ${b.taux.tva_normal?.valeurs.at(-1)[0].slice(0, 4)}`],
    ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    // 1. Taux moyen d'un revenu constant en pouvoir d'achat (déflateur du PIB), années couvertes par l'Insee
    $("an-ref").textContent = anRef;
    if (params.get("revenu")) $("revenu").value = params.get("revenu");
    const ansReels = ans.filter((a) => prix[a]);
    function moyen() {
      const r = Math.max(0, Number($("revenu").value) || 0);
      const serie = (mult) => ansReels.map((a) => { const x = (r * mult * prix[a]) / prix[anRef]; return x > 0 ? (100 * impot(ir[a], x)) / x : null; });
      lineChart($("graphe-moyen"), { annees: ansReels, fmt: pct, height: 280, series: [
        { nom: `${eur(r)} par part`, cls: "c1", valeurs: serie(1) },
        { nom: `${eur(r * 3)} (trois fois plus)`, cls: "c2", valeurs: serie(3) },
      ] });
      params.set("revenu", r); history.replaceState(null, "", `?${params}`);
    }
    $("revenu").addEventListener("input", moyen);
    moyen();

    // 2. Taux légaux au 31 décembre de chaque année
    const enVigueur = (vals, a) => vals.filter(([d]) => d <= `${a}-12-31`).at(-1)?.[1] ?? null;
    const debut = 1945;
    const ansT = Array.from({ length: dernier - debut + 1 }, (_, i) => debut + i);
    lineChart($("graphe-taux"), { annees: ansT, fmt: pct, height: 260, series: [
      { nom: "Impôt sur le revenu, taux marginal supérieur", cls: "c1", valeurs: ansT.map((a) => (ir[a] ? haut(a) : null)) },
      { nom: "Impôt sur les sociétés, taux normal", cls: "c2", valeurs: ansT.map((a) => enVigueur(b.taux.is_normal?.valeurs ?? [], a)) },
      { nom: "TVA, taux normal", cls: "c3", valeurs: ansT.map((a) => enVigueur(b.taux.tva_normal?.valeurs ?? [], a)) },
    ] });

    // 3. Barème d'une année, avec l'impôt du revenu choisi
    $("annee").innerHTML = ans.slice().reverse().map((a) => `<option>${a}</option>`).join("");
    function bareme() {
      const a = Number($("annee").value), t = ir[a];
      const r = Math.max(0, Number($("revenu").value) || 0), x = prix[a] ? (r * prix[a]) / prix[anRef] : null;
      $("titre-bareme").textContent = `Barème des revenus ${a}, par part`;
      $("bareme").innerHTML = `<thead><tr><th style="text-align:left">Tranche de revenu par part</th><th>Taux marginal</th></tr></thead><tbody>` +
        t.map(([s, tx], i) => `<tr><td style="text-align:left">${i + 1 < t.length ? `de ${eur(s)} à ${eur(t[i + 1][0])}` : `au-delà de ${eur(s)}`}</td><td class="num">${pct(tx)}</td></tr>`).join("") + "</tbody>";
      $("note-bareme").textContent = (a < 2001 ? "Seuils convertis en euros (6,55957 francs pour 1 €" + (a < 1960 ? ", 100 anciens francs pour 1 franc" : "") + "). " : "") +
        (x ? `${eur(r)} de ${anRef} valent ${eur(x)} de ${a} : impôt ${eur(impot(t, x))} par part, taux moyen ${pct((100 * impot(t, x)) / x)}, taux marginal ${pct(tauxMarginal(t, x))}.` : "");
    }
    $("annee").addEventListener("change", bareme);
    $("revenu").addEventListener("input", bareme);
    bareme();
  }).catch(erreur);
})();
