(() => {
  const { comparer, hypotheses, tauxIndexation } = globalThis.FinsimEngine;
  const { barChart, formatEuros, lineChart } = globalThis.FinsimCharts;

  // Application : charge les JSON pré-calculés, pilote le moteur, met à jour la vue.
  // L'état (périmètre, année, hypothèses) est sérialisé dans l'URL pour partager un scénario.

  const $ = (id) => document.getElementById(id);
  const pct = (v, d = 1) => `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: d })} %`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const MACRO = [
    { k: "inflation", lib: "Inflation", min: -0.02, max: 0.08, step: 0.0025 },
    { k: "croissance_volume", lib: "Croissance en volume", min: -0.05, max: 0.05, step: 0.0025 },
    { k: "elasticite_fiscale", lib: "Élasticité des recettes fiscales", min: 0, max: 2, step: 0.1, brut: true },
    { k: "gvt", lib: "GVT (masse salariale)", min: -0.02, max: 0.04, step: 0.0025 },
    { k: "indexation_dotations", lib: "Indexation des dotations de l'État", min: -0.05, max: 0.05, step: 0.0025 },
    { k: "taux_marginal", lib: "Taux de la dette nouvelle", min: 0, max: 0.08, step: 0.0025 },
  ];

  const etat = { index: null, presets: {}, doc: null, perimetre: null, annee: null, preset: "tendanciel", h: hypotheses() };

  // Depuis le disque (file://), Firefox interdit fetch : on lit alors data/bundle.js,
  // qui expose les mêmes JSON dans window.FINSIM_DATA. En HTTP, fetch suffit.
  async function getJSON(path) {
    const b = globalThis.FINSIM_DATA;
    if (b && path in b) return b[path];
    const r = await fetch(path);
    if (!r.ok) throw new Error(`${path} : HTTP ${r.status}`);
    return r.json();
  }

  function lireURL() {
    try { return JSON.parse(decodeURIComponent(location.hash.slice(1)) || "{}"); } catch { return {}; }
  }
  function ecrireURL() {
    const { perimetre: p, annee: a, preset, h } = etat;
    history.replaceState(null, "", `#${encodeURIComponent(JSON.stringify({ p, a, preset, h }))}`);
  }

  async function init() {
    [etat.index, etat.presets] = await Promise.all([getJSON("data/index.json"), getJSON("data/presets.json")]);
    $("genere").textContent = `Données générées le ${new Date(etat.index.genere_le).toLocaleDateString("fr-FR")}.`;

    const sel = $("perimetre");
    const groupes = { etat: "État", region: "Régions", departement: "Départements", epci: "Intercommunalités (EPCI)", bloc_communal: "Blocs communaux (EPCI + communes)", commune: "Communes" };
    for (const [type, lib] of Object.entries(groupes)) {
      const items = etat.index.perimetres.filter((p) => p.type === type);
      if (!items.length) continue;
      const og = document.createElement("optgroup");
      og.label = lib;
      for (const p of items) og.append(new Option(p.libelle, p.id));
      sel.append(og);
    }
    for (const [k, p] of Object.entries(etat.presets)) $("preset").append(new Option(p.libelle, k));

    const url = lireURL();
    etat.preset = url.preset in etat.presets ? url.preset : "tendanciel";
    etat.h = url.h ? hypotheses(url.h) : hypotheses(etat.presets[etat.preset].hypotheses);
    await choisirPerimetre(url.p && etat.index.perimetres.some((p) => p.id === url.p) ? url.p : etat.index.perimetres[0].id, url.a);

    sel.addEventListener("change", () => choisirPerimetre(sel.value));
    $("annee").addEventListener("change", () => { etat.annee = $("annee").value; construireLeviers(); rendre(); });
    $("preset").addEventListener("change", () => {
      etat.preset = $("preset").value;
      etat.h = hypotheses({ ...etat.presets[etat.preset].hypotheses, horizon: etat.h.horizon, encours_dette_initial: etat.h.encours_dette_initial });
      synchroniserControles(); rendre();
    });
    $("horizon").addEventListener("input", () => { etat.h = { ...etat.h, horizon: Number($("horizon").value) }; rendre(); });
    $("encours").addEventListener("input", () => {
      const v = $("encours").value;
      etat.h = { ...etat.h, encours_dette_initial: v === "" ? null : Math.max(0, Number(v)) };
      rendre();
    });
    $("reset").addEventListener("click", () => { etat.h = { ...etat.h, chocs: {}, croissance_supplementaire: {} }; synchroniserControles(); rendre(); });
    globalThis.FinsimCommun.surLargeur(() => rendre());
    construireMacro();
    synchroniserControles();
    rendre();
  }

  async function choisirPerimetre(id, anneeVoulue) {
    etat.perimetre = id;
    etat.doc = await getJSON(`data/perimetres/${id}.json`);
    $("perimetre").value = id;
    const annees = Object.keys(etat.doc.baselines).sort();
    $("annee").replaceChildren(...annees.map((a) => new Option(a, a)));
    etat.annee = annees.includes(String(anneeVoulue)) ? String(anneeVoulue) : annees[annees.length - 1];
    $("annee").value = etat.annee;
    const [src, ds] = etat.doc.source.split(":");
    const urls = { ofgl: "https://data.ofgl.fr/explore/?q=", "data.economie": "https://data.economie.gouv.fr/explore/dataset/" };
    $("source").innerHTML = `Source : <a href="${urls[src] ?? "#"}${encodeURIComponent(ds.split("+")[0])}" target="_blank" rel="noopener">${esc(src)} · ${esc(ds)}</a>, extrait le ${new Date(etat.doc.extrait_le).toLocaleDateString("fr-FR")}`;
    construireLeviers();
    if (etat.annee) rendre();
  }

  function curseur(parent, { id, lib, min, max, step, valeur, format, onInput }) {
    const lab = document.createElement("label");
    lab.className = "slider";
    lab.innerHTML = `<span>${esc(lib)}</span><output></output>`;
    const input = Object.assign(document.createElement("input"), { type: "range", min, max, step, id });
    input.value = valeur;
    const out = lab.querySelector("output");
    out.textContent = format(Number(valeur));
    input.addEventListener("input", () => { out.textContent = format(Number(input.value)); onInput(Number(input.value)); });
    lab.append(input);
    parent.append(lab);
  }

  function construireMacro() {
    const box = $("macro");
    box.replaceChildren();
    for (const m of MACRO) {
      curseur(box, {
        id: `m-${m.k}`, lib: m.lib, min: m.min, max: m.max, step: m.step, valeur: etat.h[m.k],
        format: m.brut ? (v) => v.toLocaleString("fr-FR") : (v) => pct(v, 2),
        onInput: (v) => { etat.h = { ...etat.h, [m.k]: v }; rendre(); },
      });
    }
  }

  function construireLeviers() {
    const box = $("leviers");
    box.replaceChildren();
    const base = etat.doc.baselines[etat.annee];
    for (const sens of ["recette", "depense"]) {
      const h3 = document.createElement("h3");
      h3.textContent = sens === "recette" ? "Recettes" : "Dépenses";
      box.append(h3);
      for (const l of base.lignes.filter((x) => x.sens === sens)) {
        curseur(box, {
          id: `l-${l.code}`, lib: l.libelle, min: -0.3, max: 0.3, step: 0.01, valeur: etat.h.chocs[l.code] ?? 0,
          format: (v) => (v > 0 ? "+" : "") + pct(v, 0),
          onInput: (v) => {
            const chocs = { ...etat.h.chocs };
            if (v === 0) delete chocs[l.code]; else chocs[l.code] = v;
            etat.h = { ...etat.h, chocs };
            rendre();
          },
        });
      }
    }
  }

  function synchroniserControles() {
    $("preset").value = etat.preset;
    $("preset-desc").textContent = etat.presets[etat.preset].description;
    $("horizon").value = etat.h.horizon;
    $("encours").value = etat.h.encours_dette_initial ?? "";
    for (const m of MACRO) {
      const i = $(`m-${m.k}`);
      if (i) { i.value = etat.h[m.k]; i.dispatchEvent(new Event("input")); }
    }
    construireLeviers();
  }

  function kpi(titre, ref, sc, { fmt = formatEuros, mieuxSiHaut = true, note = "" } = {}) {
    const ecart = sc !== null && ref !== null ? sc - ref : null;
    const signe = ecart === null || Math.abs(ecart) < 1e-6 ? "" : (ecart > 0) === mieuxSiHaut ? "up" : "down";
    return `<div class="kpi"><div class="kpi-t">${titre}</div><div class="kpi-v">${fmt(sc)}</div>
      <div class="kpi-d ${signe}">${ecart === null ? "–" : `${ecart > 0 ? "+" : ""}${fmt(ecart)} vs référence`}</div>
      <div class="kpi-n">${note}</div></div>`;
  }

  function rendre() {
    if (!etat.doc || !etat.annee) return;
    const base = etat.doc.baselines[etat.annee];
    const anneeBase = Number(etat.annee);
    const { reference: ref, scenario: sc } = comparer(base, anneeBase, etat.h);
    const fin = sc.annees.length - 1;
    const anFin = sc.annees[fin];
    const famille = etat.doc.perimetre.famille;
    const pop = etat.doc.perimetre.population;
    $("horizon-out").textContent = `${etat.h.horizon} ans (jusqu'à ${anFin})`;

    const ans = (n) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ans`;
    $("kpis").innerHTML = [
      kpi(`Solde ${anFin}`, ref.totaux.solde[fin], sc.totaux.solde[fin], { note: `réel ${etat.annee} : ${formatEuros(sc.totaux.solde[0])}` }),
      kpi(sc.dette_connue ? `Dette fin ${anFin}` : `Dette additionnelle ${anFin}`, ref.totaux.dette[fin], sc.totaux.dette[fin], { mieuxSiHaut: false, note: pop ? `${formatEuros(sc.totaux.dette[fin] / pop)} par habitant` : "" }),
      famille === "collectivite"
        ? kpi(`Épargne brute ${anFin}`, ref.totaux.epargne_brute[fin], sc.totaux.epargne_brute[fin], { note: `réel ${etat.annee} : ${formatEuros(sc.totaux.epargne_brute[0])}` })
        : kpi(`Recettes ${anFin}`, ref.totaux.recettes[fin], sc.totaux.recettes[fin]),
      sc.dette_connue && famille === "collectivite"
        ? kpi("Capacité de désendettement", ref.totaux.capacite_desendettement[fin], sc.totaux.capacite_desendettement[fin], { fmt: (v) => (v === null ? "épargne ≤ 0" : ans(v)), mieuxSiHaut: false, note: "dette / épargne brute (seuil d'alerte usuel : 12 ans)" })
        : kpi(`Dépenses ${anFin}`, ref.totaux.depenses[fin], sc.totaux.depenses[fin], { mieuxSiHaut: false }),
    ].join("");

    const serie = (k) => [
      { nom: "Référence", cls: "ref", valeurs: ref.totaux[k] },
      { nom: "Scénario", cls: "sc", valeurs: sc.totaux[k] },
    ];
    lineChart($("chart-solde"), { annees: sc.annees, nReel: 1, series: serie("solde") });
    $("titre-dette").textContent = sc.dette_connue ? "Encours de dette" : "Dette additionnelle cumulée (encours initial non renseigné)";
    lineChart($("chart-dette"), { annees: sc.annees, nReel: 1, series: serie("dette") });

    const lignes = base.lignes;
    $("titre-postes").textContent = `Répartition par poste : réel ${etat.annee} et scénario ${anFin}`;
    $("leg-base").textContent = `Réel ${etat.annee}`;
    $("leg-fin").textContent = `Scénario ${anFin}`;
    barChart($("chart-postes"), {
      libelles: lignes.map((l) => `${l.sens === "recette" ? "R" : "D"} · ${l.libelle}`),
      series: [
        { nom: `Réel ${etat.annee}`, cls: "ref", valeurs: lignes.map((l) => sc.lignes[l.code][0]) },
        { nom: `Scénario ${anFin}`, cls: "sc", valeurs: lignes.map((l) => sc.lignes[l.code][fin]) },
      ],
    });

    // Tableau détaillé
    const th = sc.annees.map((a, i) => `<th class="${i === 0 ? "reel" : "proj"}">${a}<br><small>${i === 0 ? "réel" : "projection"}</small></th>`).join("");
    const row = (lib, vals, cls = "") => `<tr class="${cls}"><th scope="row">${esc(lib)}</th>${vals.map((v) => `<td>${formatEuros(v)}</td>`).join("")}</tr>`;
    $("table").innerHTML = `<thead><tr><th></th>${th}</tr></thead><tbody>` +
      lignes.filter((l) => l.sens === "recette").map((l) => row(l.libelle, sc.lignes[l.code])).join("") +
      row("Total recettes", sc.totaux.recettes, "total") +
      lignes.filter((l) => l.sens === "depense").map((l) => row(l.libelle, sc.lignes[l.code])).join("") +
      row("Total dépenses", sc.totaux.depenses, "total") +
      row("Solde", sc.totaux.solde, "total") +
      (famille === "collectivite" ? row("Épargne brute", sc.totaux.epargne_brute) : "") +
      row(sc.dette_connue ? "Encours de dette" : "Dette additionnelle", sc.totaux.dette) + "</tbody>";

    rendreCommandePublique();
    rendreHypotheses(base, sc);
    ecrireURL();
  }

  function rendreCommandePublique() {
    const cp = etat.doc.commande_publique?.[etat.annee];
    $("cp-card").hidden = !cp;
    if (!cp) return;
    $("cp-titre").textContent = `Commande publique ${etat.annee} : ${formatEuros(cp.montant_total)} (${cp.nb_marches.toLocaleString("fr-FR")} marchés)`;
    $("cp-desc").textContent = "Donnée réelle (DECP consolidées) : marchés notifiés par les acheteurs du périmètre (SIREN). Montants déclarés, non contrôlés : pour un accord-cadre, c'est souvent le plafond, pas la dépense effective. Total dédoublonné par marché ; le classement des titulaires attribue à chacun le montant du marché.";
    $("cp-table").innerHTML = "<thead><tr><th>Principaux titulaires</th><th>Montant</th><th>Marchés</th></tr></thead><tbody>" +
      cp.top_titulaires.map((t) => `<tr><th scope="row">${esc(t.nom)}</th><td>${formatEuros(t.montant)}</td><td>${t.nb}</td></tr>`).join("") + "</tbody>";
  }

  function rendreHypotheses(base, sc) {
    const h = etat.h;
    const items = [
      `<li><span class="badge reel">réel</span> ${etat.annee} : comptes exécutés (${esc(etat.doc.source)}). Contrôle : solde recalculé ${formatEuros(base.controle.solde_recalcule)}, publié ${formatEuros(base.controle.solde_source)}.</li>`,
      `<li><span class="badge proj">projection</span> ${sc.annees[1]}–${sc.annees[sc.annees.length - 1]} : règles d'indexation ci-dessous, appliquées année après année.</li>`,
      `<li>Recettes fiscales : PIB nominal × élasticité = ${pct(tauxIndexation("fiscal", h), 2)}/an. Sans effet de comportement.</li>`,
      `<li>Masse salariale : inflation + GVT = ${pct(tauxIndexation("personnel", h), 2)}/an. Autres postes courants : inflation ${pct(h.inflation, 2)}/an. Concours de l'État : ${pct(h.indexation_dotations, 2)}/an. Investissement et recettes d'investissement : constants en valeur.</li>`,
      `<li>Charges d'intérêts : niveau réel + taux marginal ${pct(h.taux_marginal, 2)} × (dette − dette initiale).</li>`,
      `<li>Le besoin de financement est couvert par l'emprunt (fonds de roulement constant) : dette(t) = dette(t−1) − solde(t).</li>`,
      `<li>« Référence » = mêmes données, hypothèses par défaut, aucun levier. « Scénario » = vos réglages.</li>`,
    ];
    if (etat.doc.perimetre.type === "bloc_communal") items.push("<li>Bloc communal : EPCI et communes membres additionnés ; les flux croisés (attributions de compensation, etc.) ne sont pas neutralisés.</li>");
    if (base.encours_source) items.push(`<li><span class="badge reel">réel</span> Encours de dette initial : ${formatEuros(base.encours_dette)} (${esc(base.encours_source)}, État et opérateurs).</li>`);
    if (!sc.dette_connue) items.push("<li>Encours initial inconnu pour ce périmètre : la dette affichée est la dette <em>additionnelle</em>. Renseignez l'encours dans le panneau pour un stock complet.</li>");
    const chocs = Object.entries(h.chocs);
    if (chocs.length) items.push(`<li>Leviers actifs : ${chocs.map(([c, v]) => `${esc(base.lignes.find((l) => l.code === c)?.libelle ?? c)} ${v > 0 ? "+" : ""}${pct(v, 0)}`).join(" ; ")}.</li>`);
    $("hypotheses").innerHTML = items.join("");
  }

  init().catch((err) => {
    document.querySelector(".content").innerHTML = `<p class="error">Impossible de charger les données : ${esc(err.message)}. Lancez <code>finsim all</code> puis servez le dossier <code>web/</code>.</p>`;
  });
})();
