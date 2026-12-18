// Page « Inflation du quotidien » : data/inflation.json (Insee : indices par poste et par type de
// ménage, prix moyens, indice de référence des loyers) ; calculs dans js/inflation-calc.js.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { lineChart, barChart } = globalThis.FinsimCharts;
  const { glissement, cumul, derniere, glissementTrim, moisAvant } = globalThis.FinsimInflation;
  const $ = (id) => document.getElementById(id);
  const pct = (v, d = 1) => (v == null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(Math.abs(v), d)} %`);
  const pctAxe = (v) => `${nf(v, 0)} %`;
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const moisFr = (p) => `${MOIS[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}`;
  const kpi = ([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`;
  const params = new URLSearchParams(location.search);
  const opts = (vals, sel, lib = (v) => v) => vals.map((v) => `<option value="${v}"${String(v) === String(sel) ? " selected" : ""}>${lib(v)}</option>`).join("");
  const majURL = (k, v) => { params.set(k, v); history.replaceState(null, "", `?${params}`); };

  getJSON("data/inflation.json").then((d) => {
    const R = d.regroupements, ens = R["4018"].mensuel, mDer = derniere(ens);
    const pq = R.PREMIERQUINTILE?.mensuel ?? {};
    const prixGaz = d.prix["3863"]?.mensuel ?? {};
    $("kpis").innerHTML = [
      [`Inflation sur un an`, pct(glissement(ens, mDer)), `${moisFr(mDer)}, ensemble hors tabac`],
      ["20 % les plus modestes", pct(glissement(pq, mDer)), "indice de revalorisation du SMIC"],
      ["Alimentation", pct(glissement(R["4000"].mensuel, mDer)), `sur un an ; ${pct(cumul(R["4000"].mensuel, "2021-01", mDer), 0)} depuis janvier 2021`],
      ["Énergie", pct(glissement(R["4007"].mensuel, mDer)), `sur un an ; ${pct(cumul(R["4007"].mensuel, "2021-01", mDer), 0)} depuis janvier 2021`],
      ["Gazole", `${nf(prixGaz[mDer] ?? prixGaz[derniere(prixGaz)], 2)} €/l`, `${moisFr(derniere(prixGaz))} ; ${nf(prixGaz[moisAvant(derniere(prixGaz), 12)], 2)} € un an plus tôt`],
    ].map(kpi).join("");

    // 1. Postes : hausse cumulée depuis une année de base
    const postes = Object.entries(d.postes).filter(([c]) => c !== "00");
    const ansP = Object.keys(d.postes["00"].indice).sort(), anFin = ansP.at(-1);
    const anPond = Object.keys(d.postes["00"].pond).sort().filter((a) => a <= String(+anFin + 1)).at(-1);
    $("base").innerHTML = opts(ansP.slice(0, -1), params.get("depuis") ?? "2019");
    function rendrePostes() {
      const base = $("base").value;
      const lignes = postes.map(([c, p]) => ({ c, lib: p.lib, v: cumul(p.indice, base, anFin), w: (p.pond[anPond] ?? 0) / 100 }))
        .filter((x) => x.v != null && c2niveau(x.c)).sort((a, b) => b.v - a.v);
      const tout = cumul(d.postes["00"].indice, base, anFin);
      $("titre-postes").textContent = `Ce qui a le plus augmenté de ${base} à ${anFin} (ensemble : ${pct(tout, 0)})`;
      $("fin-postes").textContent = `jusqu'en ${anFin}, dernière moyenne annuelle connue`;
      barChart($("graphe-postes"), {
        libelles: lignes.map((x) => `${x.lib} (${nf(x.w, 1)} %)`), marge: 300,
        fmt: (v) => pct(v, 0), couleurs: (i) => (lignes[i].v >= tout ? "var(--c2)" : "var(--c1)"),
        series: [{ nom: `Hausse des prix ${base}-${anFin}`, cls: "c1", valeurs: lignes.map((x) => x.v) }],
      });
      majURL("depuis", base);
    }
    // postes affichés : grandes fonctions et sous-postes alimentaires et énergétiques choisis
    const c2niveau = (c) => c.length === 2 || ["0111", "0112", "0113", "0114", "0115", "0116", "0117", "0118", "0122", "0230", "041", "044", "0451", "0452", "0453", "0711", "0722", "073"].includes(c);
    $("base").addEventListener("change", rendrePostes);
    rendrePostes();

    // 2. Glissements mensuels
    const moisTous = Object.keys(ens).sort().filter((m) => glissement(ens, m) != null);
    const ansMois = [...new Set(moisTous.map((m) => m.slice(0, 4)))];
    $("debut-mois").innerHTML = opts(ansMois, params.get("mois") ?? "2019");
    function rendreMois() {
      const a0 = $("debut-mois").value, mois = moisTous.filter((m) => m >= `${a0}-01`);
      const s = (serie) => mois.map((m) => glissement(serie, m));
      lineChart($("graphe-mois"), { annees: mois, fmt: pctAxe, height: 300, series: [
        { nom: "Ensemble hors tabac", cls: "c1", valeurs: s(ens) },
        { nom: "20 % les plus modestes", cls: "c4", valeurs: s(pq) },
        { nom: "Alimentation", cls: "c2", valeurs: s(R["4000"].mensuel) },
        { nom: "Énergie", cls: "c3", valeurs: s(R["4007"].mensuel) },
      ] });
      majURL("mois", a0);
    }
    $("debut-mois").addEventListener("change", rendreMois);
    rendreMois();

    // 3. Types de ménages
    const M = Object.entries(d.menages), ansM = Object.keys(M[0][1].indice).sort(), anM = ansM.at(-1);
    $("base-menages").innerHTML = opts(ansM.slice(0, -1), params.get("menages") ?? "2019");
    function rendreMenages() {
      const base = $("base-menages").value;
      const lignes = M.map(([k, m]) => ({ k, lib: m.lib, v: cumul(m.indice, base, anM) })).filter((x) => x.v != null);
      const vs = lignes.map((x) => x.v), min = Math.min(...vs), max = Math.max(...vs);
      $("titre-menages").textContent = `Tous les ménages subissent-ils la même inflation ? De ${base} à ${anM} : de ${pct(min, 1)} à ${pct(max, 1)} selon le type de ménage`;
      barChart($("graphe-menages"), {
        libelles: lignes.map((x) => x.lib), marge: 260, fmt: (v) => pct(v, 1),
        couleurs: (i) => (lignes[i].k.startsWith("D") || lignes[i].k === "INF-D1" ? "var(--c1)" : "var(--c2)"),
        series: [{ nom: `Hausse des prix ${base}-${anM}`, cls: "c1", valeurs: lignes.map((x) => x.v) }],
      });
      const bas = lignes.find((x) => x.k === "INF-D1"), haut = lignes.find((x) => x.k === "D9-PLUS");
      $("note-menages").textContent = `France métropolitaine, indices de l'Insee pondérés par le panier de consommation de chaque type de ménage (disponibles depuis 2010). En bleu, les déciles de niveau de vie : ${bas && haut ? `${pct(bas.v, 1)} pour les 10 % les plus modestes contre ${pct(haut.v, 1)} pour les 10 % les plus aisés. ` : ""}Les écarts moyens sont faibles, mais ils cachent des situations très différentes d'un ménage à l'autre (chauffage, trajets en voiture, tabac).`;
      majURL("menages", base);
    }
    $("base-menages").addEventListener("change", rendreMenages);
    rendreMenages();

    // 4. Prix concrets
    const P = Object.entries(d.prix).sort((a, b) => a[1].lib.localeCompare(b[1].lib, "fr"));
    $("produit").innerHTML = P.map(([k, p]) => `<option value="${k}">${p.lib} (${p.unite})</option>`).join("");
    $("produit").value = d.prix[params.get("produit")] ? params.get("produit") : "3863";
    const eur = (v) => `${nf(v, v >= 100 ? 0 : 2)} €`;
    function rendrePrix() {
      const k = $("produit").value, p = d.prix[k], cst = $("constants").checked;
      const mois = Object.keys(p.mensuel).sort(), dernierM = mois.at(-1);
      const ref = ens[derniere(ens)];
      const val = (m) => (cst ? (ens[m] ? (p.mensuel[m] * ref) / ens[m] : null) : p.mensuel[m]);
      lineChart($("graphe-prix"), { annees: mois, fmt: eur, zero: false, height: 260, series: [
        { nom: `${p.lib} (${p.unite})${cst ? ", euros constants" : ""}`, cls: "c1", valeurs: mois.map(val) },
      ] });
      // tableau : tous les produits, dernier mois, un an avant, 2019, 2000
      const point = (q, m) => q.mensuel[m];
      $("table-prix").innerHTML = `<thead><tr><th style="text-align:left">Produit</th><th>${moisFr(dernierM)}</th><th>Un an avant</th><th>Sur un an</th><th>Depuis janvier 2019</th><th>Depuis janvier 2000</th></tr></thead><tbody>` +
        P.map(([kk, q]) => {
          const m = derniere(q.mensuel), un = moisAvant(m, 12);
          return `<tr${kk === k ? ' class="actif"' : ""}><th scope="row">${q.lib} <span class="hint">${q.unite}</span></th><td>${eur(point(q, m))}</td><td>${point(q, un) == null ? "–" : eur(point(q, un))}</td><td>${pct(cumul(q.mensuel, un, m))}</td><td>${pct(cumul(q.mensuel, "2019-01", m), 0)}</td><td>${pct(cumul(q.mensuel, "2000-01", m), 0)}</td></tr>`;
        }).join("") + `<tr><th scope="row"><b>Pour comparer : ensemble des prix hors tabac</b></th><td></td><td></td><td>${pct(glissement(ens, mDer))}</td><td>${pct(cumul(ens, "2019-01", mDer), 0)}</td><td>${pct(cumul(ens, "2000-01", mDer), 0)}</td></tr></tbody>`;
      majURL("produit", k);
    }
    $("produit").addEventListener("change", rendrePrix);
    $("constants").addEventListener("change", rendrePrix);
    rendrePrix();

    // 5. Budget des ménages
    const pondTot = d.postes["00"].pond[anPond];
    const budget = postes.filter(([c]) => c.length === 2).map(([, p]) => ({ lib: p.lib, w: (100 * (p.pond[anPond] ?? 0)) / pondTot })).sort((a, b) => b.w - a.w);
    $("titre-budget").textContent = `Où va le budget des ménages en ${anPond}`;
    barChart($("graphe-budget"), {
      libelles: budget.map((x) => x.lib), marge: 300, fmt: (v) => `${nf(v, 1)} %`,
      series: [{ nom: `Part de la consommation ${anPond}`, cls: "c1", valeurs: budget.map((x) => x.w) }],
    });

    // 6. Indice de référence des loyers
    const T = Object.keys(d.irl).sort().filter((t) => glissementTrim(d.irl, t) != null);
    const tDer = T.at(-1);
    $("titre-irl").textContent = `Loyers : l'indice de référence augmente de ${pct(glissementTrim(d.irl, tDer), 2)} sur un an (${tDer.replace("-Q", ", trimestre ")})`;
    lineChart($("graphe-irl"), { annees: T, fmt: pctAxe, height: 220, series: [
      { nom: "Indice de référence des loyers, sur un an", cls: "c1", valeurs: T.map((t) => glissementTrim(d.irl, t)) },
    ], refs: [{ v: 3.5, lib: "Plafond 3,5 % (T3 2022 à T1 2024)" }] });
  }).catch(erreur);
})();
