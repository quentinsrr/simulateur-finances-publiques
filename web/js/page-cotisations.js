// Page « Cotisations et superbrut » : du coût total au net, selon le statut (moteur Urssaf).
(() => {
  const { erreur, nf, getJSON } = globalThis.FinsimCommun;
  const { COFOG } = globalThis.FinsimLabels;
  let apu = null;
  getJSON("data/apu.json").then((d) => { apu = d; }).catch(() => {});
  const { sankey } = globalThis.FinsimSankey;
  const { graphique } = globalThis.FinsimCharts;
  const { evaluer } = globalThis.FinsimUrssaf;
  const $ = (id) => document.getElementById(id);
  const S = "salarié . cotisations . ";
  const I = "dirigeant . indépendant . cotisations et contributions . ";
  const AE = "dirigeant . auto-entrepreneur . cotisations et contributions";
  const R = `${AE} . cotisations . répartition . `;

  // Branches de la protection sociale : où vont les cotisations (couleur fixe par branche)
  const BRANCHES = [
    ["retraite", "Retraite", "c1"], ["maladie", "Maladie, maternité, invalidité", "c3"], ["famille", "Famille", "c4"],
    ["chomage", "Chômage", "c5"], ["atmp", "Accidents du travail", "c6"], ["csg", "CSG-CRDS (dette sociale, santé, autonomie…)", "c2"],
    ["autres", "Autres (logement, formation, apprentissage…)", "dep"],
  ];

  const STATUTS = {
    noncadre: { lib: "Salarié non-cadre", type: "salarie", cadre: "non" },
    cadre: { lib: "Salarié cadre", type: "salarie", cadre: "oui" },
    sas: { lib: "Président de SAS / SASU (assimilé salarié)", type: "sas" },
    ei: { lib: "Indépendant (entreprise individuelle, gérant majoritaire de SARL)", type: "ei" },
    microS: { lib: "Micro-entrepreneur, prestations de services (BIC)", type: "micro", nature: "'commerciale'", sv: "'service'" },
    microV: { lib: "Micro-entrepreneur, vente de marchandises", type: "micro", nature: "'commerciale'", sv: "'vente'" },
    microL: { lib: "Micro-entrepreneur, profession libérale (BNC)", type: "micro", nature: "'libérale'" },
  };
  const EFFECTIFS = { 5: "Moins de 11 salariés", 20: "11 à 49 salariés", 100: "50 à 249 salariés", 300: "250 salariés et plus" };

  // [règle, branche, côté] ; « exo » = allègements patronaux (réduction générale…)
  const LIGNES_SAL = [
    [`${S}vieillesse . employeur`, "retraite", "emp"], [`${S}retraite complémentaire-CEG-CET . employeur`, "retraite", "emp"],
    [`${S}maladie . employeur`, "maladie", "emp"], [`${S}prévoyances . employeur`, "maladie", "emp"],
    [`${S}allocations familiales`, "famille", "emp"], [`${S}assurance chômage`, "chomage", "emp"],
    [`${S}APEC . employeur`, "chomage", "emp"], [`${S}ATMP`, "atmp", "emp"], [`${S}autres employeur`, "autres", "emp"],
    [`${S}vieillesse . salarié`, "retraite", "sal"], [`${S}retraite complémentaire-CEG-CET . salarié`, "retraite", "sal"],
    [`${S}maladie . salarié`, "maladie", "sal"], [`${S}prévoyances . salarié`, "maladie", "sal"],
    [`${S}APEC . salarié`, "chomage", "sal"], [`${S}CSG-CRDS`, "csg", "sal"],
  ];
  const LIB_SAL = {
    [`${S}vieillesse . employeur`]: "Retraite de base (Sécurité sociale)", [`${S}retraite complémentaire-CEG-CET . employeur`]: "Retraite complémentaire Agirc-Arrco",
    [`${S}maladie . employeur`]: "Maladie, maternité, invalidité, décès", [`${S}prévoyances . employeur`]: "Prévoyance et mutuelle obligatoires",
    [`${S}allocations familiales`]: "Allocations familiales", [`${S}assurance chômage`]: "Assurance chômage et AGS",
    [`${S}APEC . employeur`]: "APEC (cadres)", [`${S}ATMP`]: "Accidents du travail et maladies professionnelles",
    [`${S}autres employeur`]: "Autres : FNAL, solidarité autonomie, formation, apprentissage, transport…",
    [`${S}vieillesse . salarié`]: "Retraite de base (Sécurité sociale)", [`${S}retraite complémentaire-CEG-CET . salarié`]: "Retraite complémentaire Agirc-Arrco",
    [`${S}maladie . salarié`]: "Maladie (Alsace-Moselle)", [`${S}prévoyances . salarié`]: "Prévoyance et mutuelle obligatoires",
    [`${S}APEC . salarié`]: "APEC (cadres)", [`${S}CSG-CRDS`]: "CSG et CRDS",
  };
  const LIGNES_EI = [
    [`${I}retraite de base`, "retraite", "Retraite de base"], [`${I}retraite complémentaire`, "retraite", "Retraite complémentaire"],
    [`${I}maladie`, "maladie", "Maladie-maternité"], [`${I}indemnités journalières maladie`, "maladie", "Indemnités journalières"],
    [`${I}invalidité et décès`, "maladie", "Invalidité-décès"], [`${I}allocations familiales`, "famille", "Allocations familiales"],
    [`${I}CSG-CRDS`, "csg", "CSG et CRDS"], [`${I}formation professionnelle`, "autres", "Formation professionnelle"],
  ];
  const LIGNES_MICRO = [
    [`${R}retraite de base`, "retraite", "Retraite de base"], [`${R}retraite complémentaire`, "retraite", "Retraite complémentaire"],
    [`${R}maladie-maternité`, "maladie", "Maladie-maternité"], [`${R}invalidité-décès`, "maladie", "Invalidité-décès"],
    [`${R}autres contributions`, "csg", "CSG-CRDS et autres contributions"], [`${R}formation professionnelle`, "autres", "Formation professionnelle"],
  ];

  const eur = (v) => `${nf(v, 0)} €`;
  const params = new URLSearchParams(location.search);

  // Foyer fiscal : barème de l'impôt sur le revenu (quotient familial, décote…)
  function foyer() {
    const f = {
      "impôt . méthode de calcul": "'barème standard'",
      "impôt . foyer fiscal . situation de famille": `'${$("famille").value}'`,
      "impôt . foyer fiscal . enfants à charge": String(Math.max(0, +$("enfants").value || 0)),
    };
    const autres = Math.max(0, +$("autres").value || 0);
    if (autres) f["impôt . foyer fiscal . revenu imposable . autres revenus imposables"] = `${autres} €/an`;
    return f;
  }

  function situation(st, montant, saisie, effectif, charges) {
    return { ...foyer(), ...situationStatut(st, montant, saisie, effectif, charges) };
  }

  function situationStatut(st, montant, saisie, effectif, charges) {
    if (st.type === "salarie" || st.type === "sas") {
      const base = st.type === "sas" ? { "entreprise . catégorie juridique": "'SAS'" }
        : { dirigeant: "non", "salarié . contrat . statut cadre": st.cadre, "entreprise . salariés . effectif": String(effectif) };
      const cle = { brut: "salarié . contrat . salaire brut", cout: "salarié . coût total employeur", net: "salarié . rémunération . net . à payer avant impôt" }[saisie];
      return { ...base, [cle]: `${montant} €/an` };
    }
    const base = { "entreprise . catégorie juridique": "'EI'", "entreprise . catégorie juridique . EI . auto-entrepreneur": st.type === "micro" ? "oui" : "non" };
    if (st.type === "micro") {
      return { ...base, "entreprise . activité . nature": st.nature, ...(st.sv ? { "entreprise . activités . service ou vente": st.sv } : {}), "entreprise . chiffre d'affaires": `${montant} €/an` };
    }
    return { ...base, "entreprise . activité . nature": "'commerciale'", "entreprise . chiffre d'affaires": `${montant} €/an`, "entreprise . charges": `${charges} €/an` };
  }

  /** Calcule un statut ; renvoie {cout, brut, net, lignes:[{lib, branche, cote, v}], allegements}. */
  async function calculer(st, montant, saisie = "brut", effectif = 20, charges = 0) {
    const sit = situation(st, montant, saisie, effectif, charges);
    if (st.type === "salarie" || st.type === "sas") {
      const regles = [...LIGNES_SAL.map((l) => l[0]), `${S}exonérations . employeur`, "salarié . coût total employeur", "salarié . contrat . salaire brut", "salarié . rémunération . net . à payer avant impôt", "impôt . montant", "impôt . taux d'imposition", "impôt . foyer fiscal . nombre de parts"];
      const v = await evaluer(sit, regles);
      return {
        cout: v["salarié . coût total employeur"], brut: v["salarié . contrat . salaire brut"], net: v["salarié . rémunération . net . à payer avant impôt"],
        allegements: v[`${S}exonérations . employeur`], ir: v["impôt . montant"], tauxIR: v["impôt . taux d'imposition"], parts: v["impôt . foyer fiscal . nombre de parts"], 
        lignes: LIGNES_SAL.map(([k, b, c]) => ({ lib: LIB_SAL[k], branche: b, cote: c, v: v[k] })).filter((l) => l.v > 0.5),
      };
    }
    if (st.type === "ei") {
      const regles = [...LIGNES_EI.map((l) => l[0]), `${I.slice(0, -3)}`, "dirigeant . rémunération . net", "dirigeant . rémunération . totale", "impôt . montant", "impôt . taux d'imposition", "impôt . foyer fiscal . nombre de parts"];
      const v = await evaluer(sit, regles);
      return {
        ir: v["impôt . montant"], tauxIR: v["impôt . taux d'imposition"], parts: v["impôt . foyer fiscal . nombre de parts"], cout: v["dirigeant . rémunération . totale"], brut: null, net: v["dirigeant . rémunération . net"], allegements: 0, ca: montant, charges,
        lignes: LIGNES_EI.map(([k, b, lib]) => ({ lib, branche: b, cote: "ind", v: v[k] })).filter((l) => l.v > 0.5),
      };
    }
    const regles = [...LIGNES_MICRO.map((l) => l[0]), AE, "dirigeant . rémunération . net", "impôt . montant", "impôt . taux d'imposition", "impôt . foyer fiscal . nombre de parts"];
    const v = await evaluer(sit, regles);
    const lignes = LIGNES_MICRO.map(([k, b, lib]) => ({ lib, branche: b, cote: "ind", v: v[k] }));
    const reste = v[AE] - lignes.reduce((t, l) => t + l.v, 0); // CFP, taxes pour frais de chambre
    if (reste > 0.5) lignes.push({ lib: "Formation (CFP) et frais de chambre consulaire", branche: "autres", cote: "ind", v: reste });
    return { ir: v["impôt . montant"], tauxIR: v["impôt . taux d'imposition"], parts: v["impôt . foyer fiscal . nombre de parts"], cout: montant, brut: null, net: montant - v[AE], allegements: 0, ca: montant, lignes: lignes.filter((l) => l.v > 0.5) };
  }

  function rendre(st, r) {
    const total = r.cout - r.net;
    const parBranche = Object.fromEntries(BRANCHES.map(([b]) => [b, r.lignes.filter((l) => l.branche === b).reduce((t, l) => t + l.v, 0)]));
    // allègements patronaux répartis au prorata des cotisations patronales (affichage des rubans)
    const emp = r.lignes.filter((l) => l.cote === "emp").reduce((t, l) => t + l.v, 0);
    if (r.allegements && emp) {
      for (const l of r.lignes.filter((x) => x.cote === "emp")) parBranche[l.branche] -= (l.v / emp) * r.allegements;
    }
    const salarie = st.type === "salarie" || st.type === "sas";
    const libCout = salarie ? "Superbrut (coût total employeur)" : st.type === "micro" ? "Chiffre d'affaires" : "Revenu avant cotisations (bénéfice)";
    const apres = r.net - r.ir;
    $("kpis").innerHTML = [
      [libCout, eur(r.cout), `${eur(r.cout / 12)} par mois`],
      salarie ? ["Salaire brut", eur(r.brut), `${eur(r.brut / 12)} par mois`] : ["Cotisations et contributions", eur(total), `${eur(total / 12)} par mois`],
      ["Net avant impôt", eur(r.net), `${eur(r.net / 12)} par mois`],
      ["Impôt sur le revenu", eur(r.ir), `taux moyen ${nf(r.tauxIR, 1)} % · ${nf(r.parts, 1)} part${r.parts > 1 ? "s" : ""}`],
      ["Net après impôt", eur(apres), `${eur(apres / 12)} par mois`],
      ["Prélèvements totaux", `${nf(((r.cout - apres) / r.cout) * 100, 1)} %`, `cotisations ${nf((total / r.cout) * 100, 1)} % + impôt ${nf((r.ir / r.cout) * 100, 1)} % · ${nf((apres / r.cout) * 100, 1)} % vous reviennent`],
    ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    const nodes = [{ id: "cout", label: libCout, col: 0, cls: "c1" }, { id: "net", label: "Net après impôt", col: 1, cls: "dep" }];
    const links = [{ source: "cout", target: "net", value: apres, cls: "dep2" }];
    if (r.ir > 0.5) { nodes.push({ id: "ir", label: "Impôt sur le revenu", col: 1, cls: "c2" }); links.push({ source: "cout", target: "ir", value: r.ir, cls: "c2" }); }
    for (const [b, lib, cls] of BRANCHES) {
      if (parBranche[b] > 0.5) { nodes.push({ id: b, label: lib, col: 1, cls }); links.push({ source: "cout", target: b, value: parBranche[b], cls }); }
    }
    $("titre-sankey").textContent = `Où va chaque euro : ${st.lib}`;
    sankey($("sankey"), { nodes, links, format: eur, height: 460, labelLeft: window.innerWidth < 760 ? 120 : 260, labelRight: 330 });

    const base = salarie ? r.brut : r.cout;
    const libBase = salarie ? "du brut" : st.type === "micro" ? "du CA" : "du revenu";
    const tr = (l) => `<tr><th scope="row">${l.lib}</th>` + (salarie
      ? `<td>${l.cote === "emp" ? eur(l.v) : ""}</td><td>${l.cote === "sal" ? eur(l.v) : ""}</td>`
      : `<td>${eur(l.v)}</td>`) + `<td>${nf((l.v / base) * 100, 2)} %</td></tr>`;
    let html = `<thead><tr><th>Cotisation (par an)</th>${salarie ? "<th>Part employeur</th><th>Part salarié</th>" : "<th>Montant</th>"}<th>en % ${libBase}</th></tr></thead><tbody>`;
    html += r.lignes.map(tr).join("");
    if (r.allegements) html += `<tr class="accent"><th scope="row">Allègements de cotisations patronales (réduction générale…)</th><td>−${eur(r.allegements)}</td><td></td><td>−${nf((r.allegements / base) * 100, 2)} %</td></tr>`;
    const tEmp = r.lignes.filter((l) => l.cote === "emp").reduce((t, l) => t + l.v, 0) - (r.allegements ?? 0);
    const tSal = r.lignes.filter((l) => l.cote === "sal").reduce((t, l) => t + l.v, 0);
    html += salarie
      ? `<tr class="lvl0"><th scope="row">Total</th><td>${eur(tEmp)}</td><td>${eur(tSal)}</td><td>${nf(((tEmp + tSal) / base) * 100, 1)} %</td></tr>`
      : `<tr class="lvl0"><th scope="row">Total</th><td>${eur(total)}</td><td>${nf((total / base) * 100, 1)} %</td></tr>`;
    $("table").innerHTML = `${html}</tbody>`;
    financer(r.cout - apres);
    $("note-statut").textContent = {
      salarie: "Superbrut = brut + cotisations patronales − allègements. C'est ce que coûte réellement l'emploi à l'entreprise.",
      sas: "Le président de SAS est « assimilé salarié » : mêmes cotisations qu'un salarié, sans l'assurance chômage.",
      ei: "Indépendant : les cotisations sont calculées sur le bénéfice (chiffre d'affaires moins charges), régularisées l'année suivante.",
      micro: "Micro-entrepreneur : cotisations forfaitaires sur le chiffre d'affaires encaissé. Les frais professionnels ne sont pas déductibles : le « net » affiché est avant frais.",
    }[st.type];
  }

  // Répartit les prélèvements selon la structure de la dépense publique (COFOG, toutes administrations)
  function financer(total) {
    const box = $("finance");
    const dep = apu?.depenses?.S13?.MIO_EUR;
    if (!dep?.TOTAL) { box.hidden = true; return; }
    const a = Object.keys(dep.TOTAL).sort().pop();
    const fns = Object.keys(dep).filter((c) => /^GF\d\d$/.test(c) && dep[c][a]).sort((x, y) => dep[y][a] - dep[x][a]);
    const parts = fns.map((c) => (total * dep[c][a]) / dep.TOTAL[a]);
    box.hidden = false;
    $("titre-finance").textContent = `Vos ${eur(total)} de prélèvements, répartis comme la dépense publique de ${a}`;
    graphique($("finance-barres"), { libelles: fns.map((c) => COFOG[c] ?? c), fmt: eur, series: [{ nom: "Montant", cls: "c1", valeurs: parts }] });
  }

  async function lancer() {
    const st = STATUTS[$("statut").value];
    const montant = Math.max(0, +$("montant").value || 0);
    const saisie = $("saisie").value, effectif = +$("effectif").value, charges = +$("charges").value || 0;
    const salarie = st.type === "salarie" || st.type === "sas";
    $("bloc-saisie").hidden = !salarie; $("bloc-effectif").hidden = st.type !== "salarie"; $("bloc-charges").hidden = st.type !== "ei";
    $("lib-montant").textContent = salarie ? "Montant annuel (€)" : "Chiffre d'affaires annuel (€)";
    $("etat").textContent = "Calcul en cours (moteur Urssaf)…";
    const q = new URLSearchParams({ statut: $("statut").value, montant, saisie, effectif, charges, famille: $("famille").value, enfants: $("enfants").value, autres: $("autres").value });
    history.replaceState(null, "", `?${q}`);
    try {
      const montantAnnuel = salarie && $("periode").value === "mois" ? montant * 12 : montant;
      rendre(st, await calculer(st, montantAnnuel, saisie, effectif, charges));
      $("etat").textContent = "";
    } catch (e) {
      $("etat").textContent = `Calcul impossible : ${e.message}. Ce simulateur interroge l'API publique de l'Urssaf et nécessite une connexion.`;
    }
  }

  async function comparer() {
    const env = Math.max(1000, +$("enveloppe").value || 0);
    $("etat-comp").textContent = "Calcul des 7 statuts…";
    try {
      const res = await Promise.all(Object.entries(STATUTS).map(async ([k, st]) => {
        const r = await calculer(st, env, "cout", 20, 0);
        return [st.lib, r.net - r.ir, k];
      }));
      res.sort((a, b) => b[1] - a[1]);
      $("titre-comp").textContent = `Pour ${eur(env)} par an dépensés par l'entreprise (ou encaissés sans frais), revenu net après impôt (même foyer fiscal)`;
      graphique($("comp"), {
        camembert: false, // statuts comparés, pas des parts d'un tout
        libelles: res.map((x) => x[0]), fmt: (v) => `${eur(v)} (${nf((v / env) * 100, 0)} %)`,
        series: [{ nom: "Revenu net", cls: "c1", valeurs: res.map((x) => x[1]) }],
      });
      $("etat-comp").textContent = "";
    } catch (e) {
      $("etat-comp").textContent = `Comparaison impossible : ${e.message}`;
    }
  }

  // Initialisation
  $("statut").replaceChildren(...Object.entries(STATUTS).map(([k, s]) => new Option(s.lib, k)));
  $("effectif").replaceChildren(...Object.entries(EFFECTIFS).map(([k, l]) => new Option(l, k)));
  for (const k of ["statut", "montant", "saisie", "effectif", "charges", "famille", "enfants", "autres"]) if (params.has(k)) $(k).value = params.get(k);
  let minuteur;
  const differe = () => { clearTimeout(minuteur); minuteur = setTimeout(lancer, 400); };
  for (const k of ["statut", "saisie", "effectif", "periode", "famille"]) $(k).addEventListener("change", lancer);
  for (const k of ["montant", "charges", "enfants", "autres"]) $(k).addEventListener("input", differe);
  $("go-comp").addEventListener("click", comparer);
  window.addEventListener("resize", () => clearTimeout(minuteur));
  lancer().catch(erreur);
  comparer().catch(erreur);
})();
