// Page « Santé : qui paie quoi ? » (DREES, comptes de la santé au format SHA).
(() => {
  const { getJSON, apuHelpers, formateur, erreur, nf, avantApres, programmeDesControles } = globalThis.FinsimCommun;
  const { sankey } = globalThis.FinsimSankey;
  const { lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);

  // Financeurs (feuilles de la nomenclature HF), couleur fixe par financeur
  // Financeurs : regroupements de codes HF. Les contrats collectifs obligatoires (HF_122, depuis
  // la généralisation de 2016) sont réunis aux complémentaires (HF_21) : sinon la série des
  // complémentaires chute artificiellement de moitié en 2016.
  const FIN = [
    [["HF_121"], "Assurance maladie obligatoire", "c3"],
    [["HF_11"], "État et collectivités", "c1"],
    [["HF_21", "HF_122"], "Complémentaires santé", "c4"],
    [["HF_3"], "Ménages (reste à charge)", "c2"],
    [["HF_23"], "Entreprises (médecine du travail)", "c6"],
  ];
  const HC = {
    HC_1: "Soins curatifs", HC_11: "Hospitalisation complète", HC_12: "Hospitalisation de jour",
    HC_13: "Consultations et soins de ville", HC_14: "Soins curatifs à domicile",
    HC_2: "Réadaptation", HC_21: "Réadaptation en hospitalisation", HC_22: "Réadaptation de jour",
    HC_23: "Réadaptation en ville", HC_24: "Réadaptation à domicile",
    HC_3: "Soins de longue durée", HC_31: "Longue durée en établissement (Ehpad…)", HC_32: "Longue durée de jour",
    HC_33: "Longue durée en ville", HC_34: "Longue durée à domicile (Ssiad…)",
    HC_4: "Services auxiliaires", HC_41: "Analyses de laboratoire", HC_42: "Imagerie médicale", HC_43: "Transport de patients",
    HC_5: "Biens médicaux", HC_51: "Médicaments", HC_52: "Optique, audioprothèses, appareils",
    HC_6: "Prévention", HC_61: "Information et éducation à la santé", HC_62: "Vaccination", HC_63: "Dépistage",
    HC_64: "Suivi de l'état de santé", HC_65: "Surveillance épidémiologique", HC_66: "Préparation aux urgences sanitaires",
    HC_7: "Gestion du système de santé", HC_71: "Administration de la santé", HC_72: "Gestion du financement (caisses…)",
  };
  const NIV1 = ["HC_1", "HC_2", "HC_3", "HC_4", "HC_5", "HC_6", "HC_7"];
  const sous = (c) => Object.keys(HC).filter((k) => k.startsWith(c) && k.length === c.length + 1);

  let sa, h, programme;
  // Avec un programme : la variation du poste santé (GF07) porte sur les financeurs publics
  // (assurance maladie obligatoire, État et collectivités), au prorata, dans chaque type de soins.
  const PUBLICS = ["HF_121", "HF_11"];
  const params = new URLSearchParams(location.search);

  function rendre(a, unite) {
    const fmt = formateur(unite, a, h);
    const v = sa.valeurs[a];
    const brut = (k, hc) => v?.[k]?.[hc] ?? 0;
    const pts = programme?.()?.postes.GF07 ?? 0;
    const pub = PUBLICS.reduce((t, k) => t + brut(k, "HC_0"), 0);
    const f = pts && pub > 0 && h.pib(a) ? Math.max(0, 1 + pts * h.pib(a) / 100 / pub) : 1;
    const cell = (k, hc) => k === "HF_0" ? brut(k, hc) + (f - 1) * PUBLICS.reduce((t, p) => t + brut(p, hc), 0)
      : PUBLICS.includes(k) ? brut(k, hc) * f : brut(k, hc);
    const val = (hf, hc) => [].concat(hf).reduce((t, k) => t + cell(k, hc), 0);
    const total = val("HF_0", "HC_0");
    const part = (hf) => (val(hf, "HC_0") / total) * 100;
    $("kpis").innerHTML = [
      ["Dépense courante de santé", fmt(total), h.pib(a) ? `${nf((total / h.pib(a)) * 100, 1)} % du PIB` : ""],
      ["Assurance maladie obligatoire", `${nf(part("HF_121"), 1)} %`, fmt(val("HF_121", "HC_0"))],
      ["Complémentaires santé", `${nf(part(["HF_21", "HF_122"]), 1)} %`, fmt(val(["HF_21", "HF_122"], "HC_0"))],
      ["Reste à charge des ménages", `${nf(part("HF_3"), 1)} %`, h.pop(a) ? `${nf((val("HF_3", "HC_0") * 1e6) / h.pop(a), 0)} € par habitant et par an` : fmt(val("HF_3", "HC_0"))],
    ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t} · ${a}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    const nodes = [], links = [];
    for (const [hf, lib, cls] of FIN) {
      if (!val(hf, "HC_0")) continue;
      nodes.push({ id: hf.join("+"), label: lib, col: 0, cls });
      for (const c of NIV1) links.push({ source: hf.join("+"), target: c, value: val(hf, c), cls });
    }
    for (const c of NIV1.slice().sort((x, y) => val("HF_0", y) - val("HF_0", x))) {
      nodes.push({ id: c, label: HC[c], col: 1, cls: "dep" });
      for (const s of sous(c).sort((x, y) => val("HF_0", y) - val("HF_0", x))) {
        nodes.push({ id: s, label: HC[s], col: 2, cls: "dep2", title: sa.libelles_hc[s] });
        links.push({ source: c, target: s, value: val("HF_0", s), cls: "dep2" });
      }
    }
    $("titre-sankey").textContent = `Qui paie, pour quels soins (${a})`;
    $("aide").textContent = "Rubans : des financeurs vers les grandes fonctions de soins, puis vers le détail. Survolez pour les montants et les parts.";
    $("legende").innerHTML = FIN.slice(0, 4).map(([, l, c]) => `<span><i class="key ${c}"></i>${l}</span>`).join("");
    sankey($("sankey"), { nodes, links, format: fmt, height: 620, labelLeft: window.innerWidth < 760 ? 120 : 250 });

    $("titre-table").textContent = `Qui paie chaque type de soins (${a}), en % de la dépense du poste`;
    $("table").innerHTML = `<thead><tr><th>Soins</th><th>Total</th>${FIN.slice(0, 4).map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>` +
      NIV1.slice().sort((x, y) => val("HF_0", y) - val("HF_0", x)).flatMap((c) => [c, ...sous(c)]).map((c) => {
        const t = val("HF_0", c);
        if (!t) return "";
        return `<tr class="${c.length === 4 ? "lvl0" : "lvl1"}"><th scope="row">${HC[c]}</th><td>${fmt(t)}</td>` +
          FIN.slice(0, 4).map(([hf]) => `<td>${nf((val(hf, c) / t) * 100, 0)} %</td>`).join("") + "</tr>";
      }).join("") + "</tbody>";
    params.set("annee", a); params.set("unite", unite);
    history.replaceState(null, "", `?${params}`);
  }

  function historique() {
    const annees = Object.keys(sa.valeurs).sort();
    const box = $("histo");
    box.replaceChildren();
    $("titre-histo").textContent = `Qui finance la santé, ${annees[0]}–${annees[annees.length - 1]}`;
    for (const [hf, lib] of FIN.slice(0, 4)) {
      const valeurs = annees.map((a) => {
        const t = sa.valeurs[a]?.HF_0?.HC_0;
        return t ? (hf.reduce((x, k) => x + (sa.valeurs[a]?.[k]?.HC_0 ?? 0), 0) / t) * 100 : null;
      });
      const cell = document.createElement("div");
      cell.className = "multiple";
      cell.innerHTML = `<div class="multiple-head"><span>${lib}</span><b>${nf(valeurs[valeurs.length - 1], 1)} %</b></div><div class="chart-box"></div>`;
      box.append(cell);
      lineChart(cell.querySelector(".chart-box"), {
        annees: annees.map(Number), nReel: annees.length, height: 150,
        series: [{ nom: lib, cls: "c1", valeurs }], fmt: (x) => `${nf(x, 0)} %`,
      });
    }
  }

  Promise.all([getJSON("data/sante.json"), getJSON("data/apu.json")]).then(([d, apu]) => {
    sa = d; h = apuHelpers(apu);
    const annees = Object.keys(sa.valeurs).sort();
    const selA = $("annee"), selU = $("unite");
    selA.replaceChildren(...annees.slice().reverse().map((x) => new Option(x, x)));
    if (annees.includes(params.get("annee"))) selA.value = params.get("annee");
    if (params.get("unite")) selU.value = params.get("unite");
    programme = programmeDesControles();
    const go = () => avantApres(() => rendre(selA.value, selU.value));
    selA.addEventListener("change", go); selU.addEventListener("change", go);
    globalThis.FinsimCommun.surLargeur(() => { go(); historique(); });
    go(); historique();
  }).catch(erreur);
})();
