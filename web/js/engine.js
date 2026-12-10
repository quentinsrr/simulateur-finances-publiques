// Script classique (pas de module ES) : fonctionne aussi en ouvrant index.html depuis le disque.
(() => {
  // Port exact de src/finsim/simulation/engine.py (mêmes règles, même ordre des opérations).
  // La parité est vérifiée par web/tests/engine.test.mjs sur tests/fixtures/golden.json.

  const DEFAUTS = Object.freeze({
    horizon: 5,
    inflation: 0.02,
    croissance_volume: 0.01,
    elasticite_fiscale: 1.0,
    gvt: 0.01,
    indexation_dotations: 0.0,
    taux_marginal: 0.03,
    encours_dette_initial: null,
    chocs: {},
    croissance_supplementaire: {},
  });

  function hypotheses(surcharges = {}) {
    return { ...DEFAUTS, chocs: {}, croissance_supplementaire: {}, ...surcharges };
  }

  function reference(h) {
    return hypotheses({ horizon: h.horizon, encours_dette_initial: h.encours_dette_initial });
  }

  function tauxIndexation(indexation, h) {
    switch (indexation) {
      case "fiscal": return (1 + h.inflation) * (1 + h.croissance_volume * h.elasticite_fiscale) - 1;
      case "inflation": return h.inflation;
      case "personnel": return h.inflation + h.gvt;
      case "dotations": return h.indexation_dotations;
      case "constant":
      case "dette": return 0.0;
      default: throw new Error(`indexation inconnue : ${indexation}`);
    }
  }

  function projeter(baseline, anneeBase, h) {
    const lignes = baseline.lignes;
    const codes = lignes.map((l) => l.code);
    const encours = h.encours_dette_initial ?? baseline.encours_dette ?? null;
    const detteConnue = encours !== null && encours !== undefined;
    const dette0 = detteConnue ? Number(encours) : 0.0;

    const series = {};
    const niveaux = {};
    for (const l of lignes) {
      series[l.code] = [Number(l.montant)];
      niveaux[l.code] = Number(l.montant);
    }
    const recettes = [], depenses = [], solde = [], epargne = [], dette = [];

    const totaliser = (t) => {
      let rec = 0.0, dep = 0.0, recF = 0.0, depF = 0.0;
      for (const l of lignes) {
        const v = series[l.code][t];
        if (l.sens === "recette") {
          rec += v;
          if (l.section === "fonctionnement") recF += v;
        } else {
          dep += v;
          if (l.section === "fonctionnement") depF += v;
        }
      }
      recettes.push(rec); depenses.push(dep); solde.push(rec - dep); epargne.push(recF - depF);
    };

    totaliser(0);
    dette.push(dette0);
    for (let t = 1; t <= h.horizon; t++) {
      for (const l of lignes) {
        const choc = h.chocs[l.code] ?? 0.0;
        let v;
        if (l.indexation === "dette") {
          v = Number(l.montant) * (1 + choc) + h.taux_marginal * (dette[t - 1] - dette0);
        } else {
          const g = tauxIndexation(l.indexation, h) + (h.croissance_supplementaire[l.code] ?? 0.0);
          niveaux[l.code] = niveaux[l.code] * (1 + g);
          v = niveaux[l.code] * (1 + choc);
        }
        series[l.code].push(v);
      }
      totaliser(t);
      dette.push(dette[t - 1] - solde[t]);
    }

    const leviers = new Set([...Object.keys(h.chocs), ...Object.keys(h.croissance_supplementaire)]);
    return {
      annees: Array.from({ length: h.horizon + 1 }, (_, t) => anneeBase + t),
      nature: ["reel", ...Array(h.horizon).fill("projection")],
      lignes: series,
      totaux: {
        recettes, depenses, solde, epargne_brute: epargne, dette,
        capacite_desendettement: dette.map((d, i) => (detteConnue && epargne[i] > 0 ? d / epargne[i] : null)),
      },
      dette_connue: detteConnue,
      leviers_ignores: [...leviers].filter((c) => !codes.includes(c)).sort(),
    };
  }

  function comparer(baseline, anneeBase, h) {
    const ref = projeter(baseline, anneeBase, reference(h));
    const sc = projeter(baseline, anneeBase, h);
    const ecarts = {};
    for (const k of Object.keys(ref.totaux)) {
      ecarts[k] = ref.totaux[k].map((a, i) => {
        const b = sc.totaux[k][i];
        return a === null || b === null ? null : b - a;
      });
    }
    return { reference: ref, scenario: sc, ecarts };
  }

  globalThis.FinsimEngine = { DEFAUTS, hypotheses, reference, tauxIndexation, projeter, comparer };
})();
