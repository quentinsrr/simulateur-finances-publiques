// Page « L'essentiel » : une tuile par grand chiffre, avec lien vers la page détaillée.
(() => {
  const { getJSON, apuHelpers, erreur, nf, repartition } = globalThis.FinsimCommun;
  const { COFOG } = globalThis.FinsimLabels;
  const $ = (id) => document.getElementById(id);
  const der = (s) => Object.keys(s ?? {}).filter((a) => s[a] != null).sort().pop();
  const md = (v) => `${nf(v / 1000, 0)} Md€`;
  const pct = (v, d = 1) => `${nf(v, d)} %`;

  Promise.all([getJSON("data/apu.json"), getJSON("data/europe.json").catch(() => null), getJSON("data/protection_sociale.json").catch(() => null), getJSON("data/index.json").catch(() => null)])
    .then(([apu, eu, ps, idx]) => {
      const h = apuHelpers(apu);
      const C = apu.comptes.MIO_EUR;
      const aT = der(C.TE), aD = der(apu.dette.S13.MIO_EUR);
      const pib = (a) => h.pib(a);
      const parHab = (v, a) => (h.pop(a) ? ` · ${nf((v * 1e6) / h.pop(a), 0)} € par habitant` : "");
      const po = apu.impots?.S13?.D2_D5_D91_D61_M_D995 ?? {}, aP = der(po);
      const tm = Object.entries(eu?.taux_10ans_mensuel_fr ?? {}).sort().pop();
      const tuiles = [
        ["Dépense publique", aT, md(C.TE[aT]), `${pct((C.TE[aT] / pib(aT)) * 100)} du PIB${parHab(C.TE[aT], aT)}`, "argent.html"],
        ["Prélèvements obligatoires", aP, md(po[aP]), `${pct((po[aP] / pib(aP)) * 100)} du PIB (impôts et cotisations)`, "impots.html"],
        ["Déficit public", aT, md(-C.B9[aT]), `${pct((-C.B9[aT] / pib(aT)) * 100)} du PIB · seuil de Maastricht : 3 %`, "dette.html"],
        ["Dette publique", `fin ${aD}`, md(apu.dette.S13.MIO_EUR[aD]), `${pct((apu.dette.S13.MIO_EUR[aD] / pib(aD)) * 100)} du PIB${parHab(apu.dette.S13.MIO_EUR[aD], aD)}`, "dette.html"],
        ["Charge d'intérêts", aT, md(C.D41PAY[aT]), `${pct((C.D41PAY[aT] / C.TE[aT]) * 100)} de la dépense publique`, "dette.html"],
        tm ? ["Taux d'emprunt à 10 ans", tm[0], pct(tm[1], 2), "nouvelles émissions de l'État (Eurostat)", "dette-simulateur.html"] : null,
        ps ? (() => { const a = der(ps.totaux["E11-0"]); return ["Prestations sociales", a, md(ps.totaux["E11-0"][a]), `dont retraites et réversion : ${md(ps.totaux["E11-2"]?.[a] ?? 0)}`, "protection-sociale.html"]; })() : null,
        ["Rémunération des agents publics", aT, md(C.D1PAY[aT]), `${pct((C.D1PAY[aT] / C.TE[aT]) * 100)} de la dépense publique`, "qui-depense.html"],
      ].filter(Boolean);
      $("kpis").innerHTML = tuiles.map(([t, a, v, n, href]) =>
        `<a class="kpi kpi-lien" href="${href}"><div class="kpi-t">${t} · ${a}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></a>`).join("");
      if (idx?.genere_le) $("genere").textContent = `rechargées le ${new Date(idx.genere_le).toLocaleDateString("fr-FR")}`;

      // Sur 100 € : divisions COFOG, ensemble des administrations, dernière année complète
      const dep = apu.depenses.S13.MIO_EUR, a = der(dep.TOTAL);
      const fns = Object.keys(dep).filter((c) => /^GF\d\d$/.test(c) && dep[c][a]).sort((x, y) => dep[y][a] - dep[x][a]);
      $("titre-cent").textContent = `Sur 100 € de dépense publique (${a})`;
      $("titre-cent").textContent = "Ma part de la dépense publique";
      repartition($("cent"), { annee: a, total: dep.TOTAL[a], recettes: h.compte("TR", a) || null, pop: h.pop(a),
        postes: fns.map((c) => ({ lib: COFOG[c] ?? c, v: dep[c][a], href: `fonction.html?f=${c}&annee=${a}` })) });

      // France et zone euro, mêmes définitions
      if (eu) {
        const L = [["TE", "Dépense publique (% PIB)"], ["TR", "Recettes publiques (% PIB)"], ["B9", "Solde public (% PIB)"], ["GD", "Dette publique (% PIB)"], ["D41PAY", "Intérêts (% PIB)"], ["TAUX10", "Taux à 10 ans (%)"], ["OLDDEP1", "Ratio de dépendance des âgés"]];
        const an = der(eu.valeurs.TE?.FR);
        $("titre-eu").textContent = `La France et la zone euro (${an})`;
        $("eu").innerHTML = "<thead><tr><th>Indicateur</th><th>France</th><th>Zone euro</th><th>Allemagne</th></tr></thead><tbody>" +
          L.filter(([k]) => eu.valeurs[k]).map(([k, lib]) => {
            const v = (g) => { const s = eu.valeurs[k][g] ?? {}; const x = s[an] ?? s[der(s)]; return x == null ? "–" : nf(x, 1); };
            return `<tr><th scope="row">${lib}</th><td><b>${v("FR")}</b></td><td>${v("EA20")}</td><td>${v("DE")}</td></tr>`;
          }).join("") + "</tbody>";
      }
    }).catch(erreur);
})();
