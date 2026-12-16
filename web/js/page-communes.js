// Page « Ma commune » : fiches OFGL par département (data/communes/<dep>.json, chargées à la demande),
// taux DGFiP (REI) et médianes par strate de population (data/communes/strates.json).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const params = new URLSearchParams(location.search);
  const AGR = [
    ["Recettes de fonctionnement", "Recettes de fonctionnement"], ["Dépenses de fonctionnement", "Dépenses de fonctionnement"],
    ["Frais de personnel", "dont frais de personnel"], ["Impôts locaux", "Impôts locaux perçus"],
    ["Dotation globale de fonctionnement", "Dotation de l'État (DGF)"], ["Epargne brute", "Épargne brute"],
    ["Dépenses d'équipement", "Investissement (équipement)"], ["Encours de dette", "Dette"], ["Annuité de la dette", "Remboursements et intérêts"],
  ];
  const TAUX = [["TFB", "Taxe foncière (bâti)"], ["TFNB", "Taxe foncière (non bâti)"], ["TEOM", "Ordures ménagères (TEOM)"], ["CFE", "Cotisation foncière des entreprises"], ["TH", "Taxe d'habitation (résidences secondaires)"]];
  const STRATES = [[100000, "100 000 et plus"], [50000, "50 000 à 100 000"], [10000, "10 000 à 50 000"], [2000, "2 000 à 10 000"], [500, "500 à 2 000"], [0, "moins de 500"]];
  const strate = (p) => STRATES.find(([b]) => p >= b)[1];
  const cache = {};
  let strates, epci, noms, dep, choisi;
  const eur = (x) => (x == null ? "–" : `${nf(x, 0)} €`);
  const ecart = (x, m) => (x == null || m == null || !m ? "" : `<span class="hint">${x >= m ? "+" : "−"}${nf(Math.abs((x / m - 1) * 100), 0)} %</span>`);
  const ans = (c) => (c ? c.annees : []);

  function fiche(code, d) {
    const c = d.communes[code];
    if (!c) return;
    choisi = code;
    const [a0, a1] = ans(d), st = strate(c.pop ?? 0), med = strates.medianes[st] ?? {};
    const v = (agr, a = a1, i = 0) => c.v[agr]?.[a]?.[i] ?? null;
    const ad = (x = v("Encours de dette", a1, 1), e = v("Epargne brute", a1, 1)) => (e > 0 ? x / e : null);
    const ansDes = ad();
    $("kpis").innerHTML = [
      [`${esc(c.nom)}`, `${nf(c.pop ?? 0, 0)} hab.`, `strate « ${st} » : ${nf(strates.effectifs[st] ?? 0, 0)} communes`],
      ["Dette par habitant", eur(v("Encours de dette")), `médiane de la strate : ${eur(med["Encours de dette"])}`],
      ["Années pour rembourser", ansDes == null ? "épargne négative" : `${nf(ansDes, 1)} ans${ansDes > 12 ? " ⚠" : ""}`, "dette ÷ épargne brute ; tendu au-delà de 12 ans"],
      ["Taxe foncière (bâti)", c.t?.TFB ? `${nf(c.t.TFB[d.annees_taux.at(-1)] ?? 0, 2)} %` : "–", `médiane de la strate : ${med["taux:TFB"] != null ? `${nf(med["taux:TFB"], 2)} %` : "–"}`],
    ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");
    $("titre-fin").textContent = `Finances de ${c.nom}, en euros par habitant`;
    $("fin").innerHTML = `<thead><tr><th style="text-align:left">Poste</th><th>${a0}</th><th>${a1}</th><th>Médiane de la strate ${a1}</th><th>Total ${a1}</th></tr></thead><tbody>` +
      AGR.map(([k, lib]) => `<tr><td style="text-align:left">${lib}</td><td class="num">${eur(v(k, a0))}</td><td class="num">${eur(v(k))} ${ecart(v(k), med[k])}</td><td class="num">${eur(med[k])}</td><td class="num">${v(k, a1, 1) == null ? "–" : `${nf(v(k, a1, 1) / 1e6, 1)} M€`}</td></tr>`).join("") + "</tbody>";
    const e = epci?.[c.epci];
    $("note-fin").innerHTML = e ? `Intercommunalité : <b>${esc(e.nom)}</b> (${nf(e.pop ?? 0, 0)} hab.) : dette ${eur(e.v["Encours de dette"]?.[a1]?.[0])} par habitant, investissement ${eur(e.v["Dépenses d'équipement"]?.[a1]?.[0])}, épargne brute ${eur(e.v["Epargne brute"]?.[a1]?.[0])}. À ajouter à ceux de la commune pour le coût total par habitant.` : "";
    const [t0, t1] = [d.annees_taux[0], d.annees_taux.at(-1)];
    $("titre-taux").textContent = `Taux d'impôts locaux à ${c.nom}`;
    $("taux").innerHTML = `<thead><tr><th style="text-align:left">Impôt</th><th>${t0}</th><th>${t1}</th><th>Médiane strate</th></tr></thead><tbody>` +
      TAUX.map(([k, lib]) => { const x0 = c.t?.[k]?.[t0], x1 = c.t?.[k]?.[t1], m = med[`taux:${k}`]; return `<tr><td style="text-align:left">${lib}</td><td class="num">${x0 == null ? "–" : `${nf(x0, 2)} %`}</td><td class="num">${x1 == null ? "–" : `${nf(x1, 2)} %`} ${ecart(x1, m)}</td><td class="num">${m == null ? "–" : `${nf(m, 2)} %`}</td></tr>`; }).join("") + "</tbody>";
    const ai = d.annees_ir ?? [], [i0, i1] = [ai[0], ai.at(-1)], ir = c.ir ?? {};
    const LIR = [[0, "Foyers fiscaux", (x) => nf(x, 0), null], [1, "Revenu fiscal de référence moyen", eur, "ir:rfr"], [2, "Impôt sur le revenu moyen", eur, "ir:impot"], [3, "Part des foyers imposés", (x) => `${nf(x, 1)} %`, "ir:imposes"]];
    $("titre-ir").textContent = `Impôt sur le revenu des habitants de ${c.nom}`;
    $("ir").innerHTML = ai.length ? `<thead><tr><th style="text-align:left">Par foyer</th><th>Revenus ${i0}</th><th>Revenus ${i1}</th><th>Médiane strate</th></tr></thead><tbody>` +
      LIR.map(([i, lib, f, k]) => { const x0 = ir[i0]?.[i], x1 = ir[i1]?.[i], m = k ? med[k] : null; return `<tr><td style="text-align:left">${lib}</td><td class="num">${x0 == null ? "–" : f(x0)}</td><td class="num">${x1 == null ? "–" : f(x1)} ${k ? ecart(x1, m) : ""}</td><td class="num">${m == null ? "–" : f(m)}</td></tr>`; }).join("") + "</tbody>" : "";
    $("commune").value = c.nom;
    params.set("dep", dep); params.set("commune", code); history.replaceState(null, "", `?${params}`);
  }

  function tableDep(d) {
    const a1 = ans(d)[1], tri = $("tri").value;
    const lignes = Object.entries(d.communes).map(([code, c]) => ({ code, c, pop: c.pop ?? 0, dette: c.v["Encours de dette"]?.[a1]?.[0], eq: c.v["Dépenses d'équipement"]?.[a1]?.[0], eb: c.v["Epargne brute"]?.[a1]?.[0], tfb: c.t?.TFB?.[d.annees_taux.at(-1)] }));
    lignes.sort((p, q) => (q[tri] ?? -Infinity) - (p[tri] ?? -Infinity));
    $("titre-dep").textContent = `Les ${lignes.length} communes : ${noms[dep] ?? dep}, ${a1}`;
    $("table-dep").innerHTML = `<thead><tr><th style="text-align:left">Commune</th><th>Habitants</th><th>Dette €/hab</th><th>Investissement €/hab</th><th>Épargne brute €/hab</th><th>Taxe foncière bâti</th></tr></thead><tbody>` +
      lignes.slice(0, 600).map((l) => `<tr data-c="${l.code}" style="cursor:pointer"><td style="text-align:left">${esc(l.c.nom)}</td><td class="num">${nf(l.pop, 0)}</td><td class="num">${eur(l.dette)}</td><td class="num">${eur(l.eq)}</td><td class="num">${eur(l.eb)}</td><td class="num">${l.tfb == null ? "–" : `${nf(l.tfb, 2)} %`}</td></tr>`).join("") + "</tbody>";
    $("table-dep").querySelectorAll("tr[data-c]").forEach((tr) => tr.addEventListener("click", () => { fiche(tr.dataset.c, d); scrollTo({ top: 0, behavior: "smooth" }); }));
  }

  async function chargerDep(code, commune) {
    dep = code;
    const d = (cache[code] ??= await getJSON(`data/communes/${code}.json`));
    $("liste-communes").innerHTML = Object.entries(d.communes).map(([k, c]) => `<option value="${esc(c.nom)}">${k}</option>`).join("");
    tableDep(d);
    const plusGrande = Object.entries(d.communes).sort((p, q) => (q[1].pop ?? 0) - (p[1].pop ?? 0))[0]?.[0];
    fiche(d.communes[commune] ? commune : plusGrande, d);
  }

  Promise.all([getJSON("data/communes/strates.json"), getJSON("data/epci.json").catch(() => null), getJSON("data/departements.json").catch(() => null)]).then(async ([s, e, dp]) => {
    strates = s; epci = e?.epci; noms = dp?.noms ?? {};
    const deps = Object.keys(noms).length ? Object.keys(noms) : ["75"];
    const tous = [...new Set([...deps, "75", "2A", "2B", "972", "973"])].sort();
    $("dep").innerHTML = tous.map((c) => `<option value="${c}">${c} ${esc(noms[c] ?? "")}</option>`).join("");
    $("tri").innerHTML = [["pop", "Habitants"], ["dette", "Dette par habitant"], ["eq", "Investissement par habitant"], ["eb", "Épargne brute par habitant"], ["tfb", "Taxe foncière (bâti)"]].map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
    const d0 = params.get("dep") ?? "75";
    $("dep").value = tous.includes(d0) ? d0 : "75";
    $("dep").addEventListener("change", () => chargerDep($("dep").value).catch(erreur));
    $("tri").addEventListener("change", () => tableDep(cache[dep]));
    $("commune").addEventListener("change", () => {
      const q = $("commune").value.trim().toLowerCase(), d = cache[dep];
      const hit = Object.entries(d.communes).find(([k, c]) => k === q || c.nom.toLowerCase() === q) ?? Object.entries(d.communes).find(([, c]) => c.nom.toLowerCase().startsWith(q));
      if (hit) fiche(hit[0], d);
    });
    await chargerDep($("dep").value, params.get("commune"));
  }).catch(erreur);
})();
