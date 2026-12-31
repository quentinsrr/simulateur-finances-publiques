// Page « D'où vient l'argent, où va-t-il » : recettes -> APU -> fonctions -> sous-fonctions.
(() => {
  const { COFOG, RECETTES, NATURES, DIVISIONS, sousFonctions } = globalThis.FinsimLabels;
  const { getJSON, apuHelpers, formateur, erreur, controles, nf, repartition, programmeDesControles } = globalThis.FinsimCommun;
  const { sankey } = globalThis.FinsimSankey;
  const { treemap } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const ouvertes = new Set(["GF10", "GF07"]);
  let apu, h, etat = {};

  /** Recettes ventilées, avec « autres » par différence : la somme vaut exactement TR. */
  function recettes(a) {
    const c = (k) => h.compte(k, a);
    const r = {
      D211REC: c("D211REC"),
      AUTRES_PROD: c("D2REC") - c("D211REC"),
      D51A_C1REC: c("D51A_C1REC"),
      D51B_C2REC: c("D51B_C2REC"),
      AUTRES_D5: c("D5REC") - c("D51A_C1REC") - c("D51B_C2REC"),
      D61REC: c("D61REC"),
      P11_P12_P131: c("P11_P12_P131"),
    };
    r.AUTRES_REC = c("TR") - Object.values(r).reduce((s, v) => s + v, 0);
    r.DEFICIT = Math.max(0, -c("B9"));
    return r;
  }

  function natures(a) {
    const r = {};
    for (const k of Object.keys(NATURES)) if (k !== "AUTRES_DEP") r[k] = h.compte(k, a);
    r.AUTRES_DEP = h.compte("TE", a) - Object.values(r).reduce((s, v) => s + v, 0);
    return r;
  }

  function rendre(a, unite) {
    etat = { a, unite };
    const fmt = formateur(unite, a, h);
    const mode = document.querySelector('input[name="mode"]:checked').value;
    const te = h.compte("TE", a), tr = h.compte("TR", a), b9 = h.compte("B9", a);
    const retraites = h.dep("S13", "GF1002", a) + h.dep("S13", "GF1003", a);

    $("kpis").innerHTML = [
      ["Dépenses publiques", te, `${nf((te / h.pib(a)) * 100, 1)} % du PIB`],
      ["Recettes publiques", tr, `${nf((tr / h.pib(a)) * 100, 1)} % du PIB`],
      [b9 < 0 ? "Déficit" : "Excédent", Math.abs(b9), `${nf((Math.abs(b9) / h.pib(a)) * 100, 1)} % du PIB`],
      ["Retraites (vieillesse + réversion)", retraites, `${nf((retraites / te) * 100, 0)} € sur 100 € de dépense`],
    ].map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t} ${a}</div><div class="kpi-v">${fmt(v)}</div><div class="kpi-n">${n}</div></div>`).join("");

    const nodes = [], links = [];
    const rec = recettes(a);
    for (const [k, v] of Object.entries(rec)) {
      nodes.push({ id: k, label: RECETTES[k], col: 0, cls: k === "DEFICIT" ? "def" : "rec" });
      links.push({ source: k, target: "APU", value: v, cls: k === "DEFICIT" ? "def" : "rec" });
    }
    nodes.push({ id: "APU", label: "Administrations publiques", col: 1, cls: "hub" });

    if (mode === "nature") {
      $("titre-sankey").textContent = `Recettes → administrations publiques → nature des dépenses (${a})`;
      $("aide-sankey").textContent = "Survolez un ruban pour le détail.";
      const nat = Object.entries(natures(a)).sort((x, y) => y[1] - x[1]);
      for (const [k, v] of nat) {
        nodes.push({ id: k, label: NATURES[k], col: 2, cls: "dep" });
        links.push({ source: "APU", target: k, value: v, cls: "dep" });
      }
    } else {
      $("titre-sankey").textContent = `Recettes → administrations publiques → politiques publiques (${a})`;
      $("aide-sankey").textContent = "Survolez un ruban pour le détail. Cliquez sur une politique publique pour déplier ou replier ses sous-postes.";
      const divs = DIVISIONS.map((d) => [d, h.dep("S13", d, a)]).sort((x, y) => y[1] - x[1]);
      for (const [d, v] of divs) {
        nodes.push({ id: d, label: COFOG[d], col: 2, cls: "dep", clickable: true, title: `${COFOG[d]}${ouvertes.has(d) ? " (dépliée)" : ""}` });
        links.push({ source: "APU", target: d, value: v, cls: "dep" });
        if (!ouvertes.has(d)) continue;
        const subs = sousFonctions(d).map((s) => [s, h.dep("S13", s, a)]).sort((x, y) => y[1] - x[1]);
        for (const [s, sv] of subs) {
          nodes.push({ id: s, label: COFOG[s], col: 3, cls: "dep2", title: apu.libelles[s] });
          links.push({ source: d, target: s, value: sv, cls: "dep2" });
        }
      }
    }
    sankey($("sankey"), {
      nodes, links, format: fmt, height: window.innerWidth < 760 ? 640 : 620,
      onNodeClick: (id) => { ouvertes.has(id) ? ouvertes.delete(id) : ouvertes.add(id); rendre(etat.a, etat.unite); },
    });

    // Ma part : 100 €, total réel, par habitant, jours de salaire ou mes impôts répartis
    const total = h.dep("S13", "TOTAL", a);
    $("titre-100").textContent = "Ma part de la dépense publique";
    repartition($("cent"), { annee: a, total, recettes: h.compte("TR", a) || null, pop: h.pop(a),
      postes: DIVISIONS.map((d) => ({ lib: COFOG[d], v: h.dep("S13", d, a), href: `fonction.html?f=${d}&annee=${a}&unite=${unite}` })) });

    // Rectangles proportionnels : 6 premières politiques en couleur, les autres en gris
    const COUL = ["c1", "c2", "c3", "c4", "c5", "c6"];
    const divs = DIVISIONS.map((d) => ({ d, v: h.dep("S13", d, a) })).sort((x, y) => y.v - x.v);
    const RETRAITES = new Set(["GF1002", "GF1003"]);
    treemap($("carte-dep"), { total, fmt: (v) => `${nf(v / 1e3, v >= 1e4 ? 0 : 1)} Md€`, accent: RETRAITES,
      groupes: divs.map(({ d, v }, i) => ({ lib: COFOG[d], v, cls: COUL[i] ?? "gris", href: `fonction.html?f=${d}&annee=${a}&unite=${unite}`,
        enfants: sousFonctions(d).map((c) => ({ lib: COFOG[c], v: h.dep("S13", c, a), cle: c })) })) });
    const ret = h.dep("S13", "GF1002", a) + h.dep("S13", "GF1003", a);
    $("retraites-resume").textContent = `Retraites (vieillesse et réversion) : ${nf(ret / 1e3, 0)} Md€ en ${a}, soit ${nf((ret / total) * 100, 1)} % de toute la dépense publique et ${nf((ret / h.dep("S13", "GF10", a)) * 100, 0)} % de la protection sociale.`;
    // Cotisations retraite « imputées » des fonctionnaires : comptées dans la rémunération des
    // agents, donc dans le poste où ils travaillent (enseignement, défense, police…), pas ici.
    const imp = apu.impots?.S13?.D612?.[a];
    $("retraites-imputees").innerHTML = imp ? `À savoir : chaque poste inclut aussi la cotisation retraite employeur de ses agents publics (cotisations dites « imputées » : <b>${nf(imp / 1e3, 0)} Md€</b> en ${a}, surtout pour les pensions des fonctionnaires de l'État). L'enseignement, par exemple, en porte une part importante. Ce n'est pas un décaissement : la même somme est inscrite en dépense dans le poste et en recette (cotisation imputée), alors que les pensions réellement versées sont dans le cadre encadré.` : "";

    const dette = h.dep("S13", "GF0107", a);
    $("lecture").innerHTML = [
      `Les rubans de gauche montrent d'où viennent les ressources ; le <b>déficit</b> (${fmt(Math.max(0, -b9))}) est la part financée par l'emprunt.`,
      `La <b>protection sociale</b> (retraites, maladie, famille, chômage…) est le premier poste : ${nf((h.dep("S13", "GF10", a) / total) * 100, 0)} % de la dépense.`,
      `Les <b>intérêts de la dette</b> représentent ${fmt(dette)}, rangés dans « Services généraux et dette ».`,
      "Montants <b>consolidés</b> : un transfert entre administrations (de l'État vers une commune, par exemple) n'est compté qu'une fois, quand l'argent est dépensé.",
      "« Prestations en nature » : soins et médicaments remboursés aux ménages par l'Assurance maladie.",
    ].map((t) => `<li>${t}</li>`).join("");

    // Tableau
    const row = (code, lvl) => {
      const v = h.dep("S13", code, a);
      return `<tr class="lvl${lvl}"><th scope="row">${lvl ? "" : `<a href="fonction.html?f=${code}&annee=${a}&unite=${unite}">`}${COFOG[code]}${lvl ? "" : "</a>"}</th><td>${fmt(v)}</td><td>${nf((v / total) * 100, 1)} %</td></tr>`;
    };
    $("table").innerHTML = "<thead><tr><th>Politique publique (COFOG)</th><th>Montant</th><th>Part</th></tr></thead><tbody>" +
      DIVISIONS.map((d) => row(d, 0) + sousFonctions(d).map((s) => row(s, 1)).join("")).join("") +
      `<tr class="total"><th scope="row">Total</th><td>${fmt(total)}</td><td>100 %</td></tr></tbody>`;
  }

  getJSON("data/apu.json").then((d) => {
    apu = d; h = apuHelpers(apu, programmeDesControles());
    document.querySelectorAll('input[name="mode"]').forEach((r) => r.addEventListener("change", () => rendre(etat.a, etat.unite)));
    controles(apu, rendre);
  }).catch(erreur);
})();
