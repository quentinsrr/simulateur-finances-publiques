// Encadré « Combien touchent les retraités ? » : répartition des pensions par tranche de 100 €
// (DREES, échantillon interrégimes de retraités), page Retraites et prestations sociales.
(() => {
  const { getJSON, nf, surLargeur } = globalThis.FinsimCommun;
  const { barChart } = globalThis.FinsimCharts;
  const box = document.getElementById("pensions");
  if (!box) return;
  const q = (k) => box.querySelector(`[data-p="${k}"]`);
  const eur = (x) => `${nf(x, 0)} €`;
  let data, pensionEurostat = null, pensionsVersees = {};

  // Part des retraités sous un montant, en supposant une répartition uniforme dans la tranche
  function sous(s, montant, sexe) {
    let t = 0;
    s.bas.forEach((b, i) => {
      const p = s[sexe][i] ?? 0, h = s.bas[i + 1];
      if (h == null) return; // tranche ouverte : pas d'interpolation possible
      t += montant >= h ? p : montant > b ? (p * (montant - b)) / (h - b) : 0;
    });
    return t;
  }
  function quantile(s, sexe, cible) {
    let t = 0;
    for (let i = 0; i < s.bas.length; i++) {
      const p = s[sexe][i] ?? 0, b = s.bas[i], h = s.bas[i + 1];
      if (h == null) return null;
      if (t + p >= cible) return b + ((cible - t) / p) * (h - b);
      t += p;
    }
    return null;
  }

  function rendre() {
    const a = q("annee").value, cle = `${q("mesure").value}_${q("pension").value}_${q("champ").value}`;
    const s = data.editions[a]?.[cle];
    if (!s) return;
    const fh = q("sexe").value === "FH", ma = +q("ma").value || 0;
    const libs = s.bas.map((b, i) => (s.bas[i + 1] == null ? `${nf(b, 0)} € et plus` : `${nf(b, 0)} à ${nf(s.bas[i + 1], 0)} €`));
    const accent = ma ? Math.max(0, s.bas.findLastIndex((b) => ma >= b)) : null;
    // Rouge pour les plus petites pensions, bleu à partir de la médiane, mélange linéaire (OKLab)
    // entre les deux : rouge/bleu reste lisible pour les daltoniens, contrairement à rouge/vert.
    const mediane = quantile(s, "Ensemble", 50) ?? 1500;
    const teinte = (i) => { const milieu = s.bas[i + 1] == null ? s.bas[i] : (s.bas[i] + s.bas[i + 1]) / 2; return `color-mix(in oklab, var(--c1) ${Math.round(100 * Math.min(1, milieu / mediane))}%, #d0362a)`; };
    const graphe = box.querySelector("[data-graphe]");
    barChart(graphe, {
      libelles: libs, accent, fmt: (v) => `${nf(v, 1)} %`, couleurs: teinte,
      series: fh ? [{ nom: "Femmes", cls: "c1", valeurs: s.Femmes }, { nom: "Hommes", cls: "c2", valeurs: s.Hommes }] : [{ nom: "Ensemble", cls: "c1", valeurs: s.Ensemble }],
    });
    const med = (sx) => quantile(s, sx, 50);
    const k = [
      [`Pension médiane · fin ${a}`, med("Ensemble") ? eur(med("Ensemble")) : "–", `femmes ${eur(med("Femmes") ?? 0)}, hommes ${eur(med("Hommes") ?? 0)} ; la moitié touche moins`],
      [`Moins de 1 000 € · fin ${a}`, `${nf(sous(s, 1000, "Ensemble"), 1)} %`, `femmes ${nf(sous(s, 1000, "Femmes"), 1)} %, hommes ${nf(sous(s, 1000, "Hommes"), 1)} %`],
    ];
    if (ma) {
      const p = sous(s, ma, "Ensemble");
      k.push(["Ma pension", eur(ma), `${nf(p, 1)} % des retraités touchent moins, ${nf(100 - p, 1)} % plus (${libs[accent]} : ${nf(s.Ensemble[accent] ?? 0, 1)} %)`]);
    }
    if (pensionEurostat) k.push([`Pension moyenne · ${pensionEurostat.a}`, `${eur(pensionEurostat.v)} par mois`, "Eurostat, vieillesse et survie, avant prélèvements : repère récent"]);
    // Curseur vertical aligné sur les barres : de la 1re tranche (en haut) à la dernière (en bas)
    const g = graphe.__geo, svgEl = graphe.querySelector("svg"), echelle = svgEl ? svgEl.getBoundingClientRect().height / g.H : 1;
    const curseur = q("seuil"), col = box.querySelector(".curseur-vertical");
    col.style.paddingTop = `${g.haut * echelle - 8}px`;
    curseur.style.height = `${(g.n - 1) * g.groupe * echelle + 16}px`;
    const idx = Math.max(0, s.bas.indexOf(+curseur.value));
    svgEl?.querySelector(".ligne-seuil")?.remove();
    if (svgEl) {
      const y = g.haut + idx * g.groupe, ligne = document.createElementNS("http://www.w3.org/2000/svg", "line");
      Object.entries({ x1: 0, x2: svgEl.viewBox.baseVal.width, y1: y, y2: y, class: "ligne-seuil" }).forEach(([k, v]) => ligne.setAttribute(k, v));
      svgEl.append(ligne);
    }

    // Curseur : part des retraités et des montants au-dessus d'un seuil. Masse estimée au milieu de
    // chaque tranche (4 500 € pour la tranche ouverte, donc un minimum), puis rapportée aux pensions
    // effectivement versées l'année de l'édition (Eurostat, vieillesse et survie).
    const seuil = +q("seuil").value;
    box.querySelector("[data-seuil-val]").textContent = eur(seuil);
    const mil = (i) => (s.bas[i + 1] == null ? s.bas[i] : (s.bas[i] + s.bas[i + 1]) / 2);
    let pDessus = 0, mTot = 0, mDessus = 0;
    s.bas.forEach((b, i) => {
      const p = s.Ensemble[i] ?? 0, m = p * mil(i);
      mTot += m;
      if (b >= seuil) { pDessus += p; mDessus += m; }
    });
    const partMasse = mTot ? mDessus / mTot : 0;
    const versees = pensionsVersees[a];
    box.querySelector("[data-seuil-res]").textContent = `${nf(pDessus, 1)} % des retraités (fin ${a}) touchent plus de ${eur(seuil)} ; ils perçoivent environ ${nf(partMasse * 100, 0)} % de l'ensemble des pensions` +
      (versees ? `, soit près de ${nf((partMasse * versees) / 1e3, 0)} Md€ sur les ${nf(versees / 1e3, 0)} Md€ versés en ${a} (Eurostat).` : ".") +
      ` Les autres, ${nf(100 - pDessus, 1)} %, se partagent ${nf((1 - partMasse) * 100, 0)} %${versees ? `, soit ${nf(((1 - partMasse) * versees) / 1e3, 0)} Md€` : ""}.`;

    box.querySelector(".kpis").innerHTML = k.map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");
    box.querySelector("[data-note]").textContent =
      `Part des retraités par tranche de 100 € par mois, fin ${a}, ${q("mesure").value === "nette" ? "après CSG, CRDS et Casa" : "avant prélèvements"}. ` +
      `${q("pension").value === "totale" ? "Pension totale : droit direct, réversion et majoration pour enfants" : "Pension de droit direct, majoration pour trois enfants comprise, sans réversion"}, régimes de base et complémentaires. ` +
      "Les petites pensions sont souvent celles de personnes ayant surtout travaillé hors de France ou peu cotisé : ce n'est pas le revenu du ménage. " +
      `Source : ${data.source}. Vague la plus récente publiée : l'EIR est refait tous les quatre ans et la DREES l'utilise encore dans son panorama 2025 ; la vague fin 2024 sera reprise automatiquement dès sa mise en ligne. Curseur : montants estimés au milieu de chaque tranche (4 500 € pour la dernière, ce qui sous-estime un peu les plus hautes pensions), puis rapportés au total des pensions de vieillesse et de survie versées cette année-là (Eurostat, avant prélèvements) : un ordre de grandeur.`;
  }

  Promise.all([getJSON("data/pensions.json"), getJSON("data/europe.json").catch(() => null)]).then(([d, eu]) => {
    data = d;
    const annees = Object.keys(d.editions).sort().reverse();
    q("annee").replaceChildren(...annees.map((a) => new Option(`fin ${a}`, a)));
    const V = eu?.valeurs;
    const a = V && Object.keys(V.PENS_BEN?.FR ?? {}).sort().pop();
    if (a) {
      const dep = Object.keys(V).filter((k) => k.startsWith("PENS_EXP_")).reduce((t, k) => t + (V[k]?.FR?.[a] ?? 0), 0);
      for (const an of Object.keys(V.PENS_BEN?.FR ?? {})) {
        const t = Object.keys(V).filter((k) => k.startsWith("PENS_EXP_")).reduce((x, k) => x + (V[k]?.FR?.[an] ?? 0), 0);
        if (t) pensionsVersees[an] = t; // millions d'euros
      }
      if (dep && V.PENS_BEN.FR[a]) pensionEurostat = { a, v: (dep * 1e6) / V.PENS_BEN.FR[a] / 12 };
    }
    box.addEventListener("input", rendre);
    box.addEventListener("change", rendre);
    surLargeur(rendre);
    rendre();
  }).catch(() => { box.hidden = true; });
})();
