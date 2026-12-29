// Page « Logement », section carte : loyers d'annonce (Carte des loyers), prix de vente (DVF) et
// rendement locatif brut ; revenus et pauvreté (Filosofi) et effort d'achat, par département puis par ville du département choisi.
// Données : data/loyers.json et data/prix.json (France, départements), data/loyers/<dep>.json et
// data/prix/<dep>.json (communes, à la demande), data/carte_departements.json (tracés).
// Classes de couleur : js/menages-calc.js.
(() => {
  const { getJSON, erreur, nf, suivre } = globalThis.FinsimCommun;
  const { lineChart } = globalThis.FinsimCharts;
  const { seuils, classe } = globalThis.FinsimMenages;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const OPAC = [0.14, 0.32, 0.52, 0.74, 1];
  // divergent : baisse forte, baisse, stable, hausse, hausse forte
  const DIV = [["var(--c1)", 1], ["var(--c1)", 0.45], ["var(--text-secondary)", 0.3], ["var(--c2)", 0.45], ["var(--c2)", 1]];
  const signe = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");
  const pct = (v, d = 1) => (v == null ? "–" : `${signe(v)}${nf(Math.abs(v), d)} %`);
  const kpi = ([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const norm = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // rendement locatif brut (%) : loyer mensuel au m² × 12 / prix de vente au m²
  // effort d'achat : prix d'un logement de SURF m² en années de niveau de vie médian
  const SURF = 70;
  const rdt = (loyer, prix) => (loyer && prix ? (1200 * loyer) / prix : null);

  Promise.all([getJSON("data/loyers.json"), getJSON("data/prix.json"), getJSON("data/carte_departements.json"), getJSON("data/revenus.json").catch(() => null), getJSON("data/foncier.json").catch(() => null), getJSON("data/caf.json").catch(() => null), getJSON("data/chomage.json").catch(() => null), getJSON("data/emploi.json").catch(() => null)]).then(([L, P, carte, R, T, A, C, M]) => {
    const nom = (c) => carte.chemins[c]?.nom ?? c;
    const communs = L.editions.filter((e) => P.annees.includes(e));
    const serieRdt = (l, p) => Object.fromEntries(communs.map((e) => [e, rdt(l?.[e], p?.[e])]).filter(([, v]) => v != null));
    // Chaque indicateur : éditions, séries France et départements, communes d'un département
    const IND = {
      loyer: {
        lib: "Loyer d'annonce", eds: L.editions, unite: (v) => `${nf(v, 1)} €/m²`, uniteAxe: (v) => `${nf(v, 0)} €`, nLib: "Annonces",
        fr: (t) => L.france[t], dep: (c, t) => L.departements[c]?.[t], fichiers: ["loyers"],
        communes: ([l]) => l.communes.map((c) => ({ code: c[0], nom: c[1], s: { appartement: aligne(c[2], l.editions), maison: aligne(c[3], l.editions) }, n: c[4] })),
      },
      prix: {
        lib: "Prix de vente", eds: P.annees, unite: (v) => `${nf(v, 0)} €/m²`, uniteAxe: (v) => `${nf(v, 0)} €`, nLib: "Ventes",
        fr: (t) => P.france[t], dep: (c, t) => P.departements[c]?.[t], fichiers: ["prix"],
        communes: ([p]) => p.communes.map((c) => ({ code: c[0], nom: c[1], s: { appartement: aligne(c[2], p.annees), maison: aligne(c[3], p.annees) }, n: c[4] })),
      },
      rendement: {
        lib: "Rendement locatif brut", eds: communs, unite: (v) => `${nf(v, 1)} %`, uniteAxe: (v) => `${nf(v, 1)} %`, nLib: "Ventes", points: true,
        fr: (t) => serieRdt(L.france[t], P.france[t]), dep: (c, t) => serieRdt(L.departements[c]?.[t], P.departements[c]?.[t]), fichiers: ["loyers", "prix"],
        communes: ([l, p]) => {
          const loy = new Map(IND.loyer.communes([l]).map((c) => [c.code, c]));
          return IND.prix.communes([p]).filter((c) => loy.has(c.code)).map((c) => ({ ...c, s: Object.fromEntries(["appartement", "maison"].map((t) => [t, serieRdt(loy.get(c.code).s[t], c.s[t])])) }));
        },
      },
    };
    // Filosofi : un seul millésime, sans distinction appartement / maison
    if (R) {
      const a = R.annee, k = (m) => R.mesures.indexOf(m) + 1;
      const deux = (v) => ({ appartement: v, maison: v });
      const un = (v) => (v == null ? {} : { [a]: v });
      const revenus = (m) => ([r, g]) => r.communes.map((c) => ({ code: c[0], nom: g.chemins?.[c[0]]?.nom ?? c[0], s: deux(un(c[k(m)])), n: null }));
      IND.revenu = {
        lib: "Niveau de vie médian", eds: [a], unite: (v) => `${nf(v, 0)} €/an`, uniteAxe: (v) => `${nf(v, 0)} €`, sansType: true, haut: "Le plus aisé", bas: "Le moins aisé",
        fr: () => un(R.france.mediane), dep: (c) => un(R.departements[c]?.mediane), fichiers: ["revenus", "contours"], communes: revenus("mediane"),
      };
      IND.pauvrete = {
        lib: "Taux de pauvreté", eds: [a], unite: (v) => `${nf(v, 1)} %`, uniteAxe: (v) => `${nf(v, 0)} %`, sansType: true, haut: "Le plus touché", bas: "Le moins touché",
        fr: () => un(R.france.pauvrete), dep: (c) => un(R.departements[c]?.pauvrete), fichiers: ["revenus", "contours"], communes: revenus("pauvrete"),
      };
      const eff = (prix, rev) => (prix && rev ? (prix * SURF) / rev : null);
      if (P.annees.includes(a)) IND.effort = {
        lib: `Prix d'un ${SURF} m² en années de revenu`, eds: [a], unite: (v) => `${nf(v, 1)} ans`, uniteAxe: (v) => `${nf(v, 0)} ans`, haut: "Le moins accessible", bas: "Le plus accessible", nLib: "Ventes",
        fr: (t) => un(eff(P.france[t]?.[a], R.france.mediane)), dep: (c, t) => un(eff(P.departements[c]?.[t]?.[a], R.departements[c]?.mediane)), fichiers: ["prix", "revenus"],
        communes: ([p, r]) => {
          const rev = new Map(r.communes.map((c) => [c[0], c[k("mediane")]]));
          return IND.prix.communes([p]).filter((c) => rev.get(c.code)).map((c) => ({ ...c, s: Object.fromEntries(["appartement", "maison"].map((t) => [t, un(eff(c.s[t][a], rev.get(c.code)))])) }));
        },
      };
    } else for (const o of [...$("l-ind").options]) if (["revenu", "pauvrete", "effort"].includes(o.value)) o.remove();
    // séries annuelles en %, sans type de logement, évolution en points : taxe foncière et TEOM
    // (REI, 2021 et suivantes), foyers allocataires Caf pour 100 habitants
    const taux = (D, f, i, lib, haut, bas, d = 2) => ({
      lib, eds: D.annees, unite: (v) => `${nf(v, d)} %`, uniteAxe: (v) => `${nf(v, 0)} %`, sansType: true, points: true, haut, bas,
      fr: () => D.france[i], dep: (c) => D.departements[c]?.[i], fichiers: [f, "contours"],
      communes: ([x, g]) => x.communes.map((c) => { const v = aligne(c[1 + Object.keys(D.france).indexOf(i)], x.annees); return { code: c[0], nom: g.chemins?.[c[0]]?.nom ?? c[0], s: { appartement: v, maison: v }, n: null }; }),
    });
    const retirer = (vs) => { for (const o of [...$("l-ind").options]) if (vs.includes(o.value)) o.remove(); };
    if (T) {
      IND.tfb = taux(T, "foncier", "tfb", "Taux de taxe foncière (bâti)", "Le plus taxé", "Le moins taxé");
      IND.teom = taux(T, "foncier", "teom", "Taux de taxe d'ordures ménagères", "Le plus taxé", "Le moins taxé");
    } else retirer(["tfb", "teom"]);
    if (A) {
      IND.al = taux(A, "caf", "al", "Foyers aidés pour le logement, pour 100 habitants", "Le plus aidé", "Le moins aidé", 1);
      IND.rsa = taux(A, "caf", "rsa", "Foyers au RSA, pour 100 habitants", "Le plus touché", "Le moins touché", 1);
      IND.ppa = taux(A, "caf", "ppa", "Foyers à la prime d'activité, pour 100 habitants", "Le plus touché", "Le moins touché", 1);
    } else retirer(["al", "rsa", "ppa"]);
    // chômage : département seulement (pas de taux par commune)
    if (C) IND.chomage = { ...taux({ ...C, france: { c: C.france }, departements: Object.fromEntries(Object.entries(C.departements).map(([k, v]) => [k, { c: v }])) }, null, "c", "Taux de chômage", "Le plus touché", "Le moins touché", 1), fichiers: [], communes: () => [], sansCommunes: true };
    else retirer(["chomage"]);
    // emploi salarié privé (Urssaf) : effectifs au lieu de travail, évolution en %
    if (M) IND.emploi = {
      lib: "Emplois salariés privés", eds: M.annees, unite: (v) => nf(v, 0), uniteAxe: (v) => nf(v, 0), sansType: true, haut: "Le plus d'emplois", bas: "Le moins d'emplois",
      fr: () => M.france, dep: (c) => M.departements[c], fichiers: ["emploi", "contours"],
      communes: ([x, g]) => x.communes.map((c) => { const v = aligne(c[1], x.annees); return { code: c[0], nom: g.chemins?.[c[0]]?.nom ?? c[0], s: { appartement: v, maison: v }, n: null }; }),
    };
    else retirer(["emploi"]);
    function aligne(valeurs, eds) { return Object.fromEntries(eds.map((e, i) => [e, valeurs[i]]).filter(([, v]) => v != null)); }
    const cache = {};
    const fichier = (f, d) => (cache[`${f}/${d}`] ??= getJSON(`data/${f}/${d}.json`).catch(() => ({ communes: [], editions: [], annees: [] })));

    let choisi = params.get("dep"), ville = params.get("ville");
    if (IND[params.get("ind")]) $("l-ind").value = params.get("ind");
    if (params.get("type") === "maison") $("l-type").value = "maison";
    if (params.get("lmode") === "evol") $("l-mode").value = "evol";
    if (params.get("fixe") === "1") $("l-fixe").checked = true;
    let edVoulue = params.get("edition"), deVoulue = params.get("depuis");

    function preparer() {
      const I = IND[$("l-ind").value];
      const seule = I.eds.length < 2;
      if (seule) $("l-mode").value = "niveau";
      $("l-mode").disabled = seule;
      $("l-type").disabled = !!I.sansType;
      $("l-edition").max = I.eds.length - 1;
      $("l-edition").value = Math.max(0, I.eds.indexOf(edVoulue ?? I.eds.at(-1)));
      if (!I.eds.includes(edVoulue)) $("l-edition").value = I.eds.length - 1;
      const de = I.eds.slice(0, -1).includes(deVoulue) ? deVoulue : I.eds.includes("2022") && I.eds[0] !== "2022" ? "2022" : I.eds[0];
      $("l-depuis").innerHTML = I.eds.slice(0, -1).map((e) => `<option${e === de ? " selected" : ""}>${e}</option>`).join("");
    }

    const etat = () => {
      const I = IND[$("l-ind").value];
      return { I, ind: $("l-ind").value, t: $("l-type").value, evol: $("l-mode").value === "evol", ed: I.eds[+$("l-edition").value], de: $("l-depuis").value };
    };
    // évolution : en % pour loyers et prix, en points pour le rendement
    const ecart = (I, s, de, a) => (s?.[de] == null || s?.[a] == null ? null : I.points ? s[a] - s[de] : (s[a] / s[de] - 1) * 100);
    const depuis = (I, s, de, ed) => (I.eds.length < 2 ? "" : ` ; ${fmtEcart(I, ecart(I, s, de, ed))} depuis ${de}`);
    const fmtEcart = (I, v) => (v == null ? "–" : I.points ? `${signe(v)}${nf(Math.abs(v), 1)} pt` : pct(v));

    // classes de couleur adaptées aux valeurs : quintiles (niveau) ou écarts symétriques
    // autour de zéro, par tiers de l'écart absolu (évolution)
    function echelle(pool, evol, I) {
      const b = pool.filter((x) => x != null);
      if (!b.length) return { remplir: () => 'fill="url(#l-hach)"', legende: "" };
      if (!evol) {
        const s = seuils(b, 5), bornes = [Math.min(...b), ...s, Math.max(...b)];
        return {
          remplir: (x) => `fill="var(--c1)" fill-opacity="${OPAC[classe(x, s)]}"`,
          legende: OPAC.map((o, i) => `<span><i class="key" style="background:var(--c1);opacity:${o}"></i>${I.unite(bornes[i])} – ${I.unite(bornes[i + 1])}</span>`).join(""),
        };
      }
      const [t1, t2] = seuils(b.map(Math.abs), 3);
      const s = [-t2, -t1, t1, t2], f = (x) => fmtEcart(I, x);
      return {
        remplir: (x) => { const [c, o] = DIV[classe(x, s)]; return `fill="${c}" fill-opacity="${o}"`; },
        legende: [`moins de ${f(-t2)}`, `${f(-t2)} à ${f(-t1)}`, `${f(-t1)} à ${f(t1)}`, `${f(t1)} à ${f(t2)}`, `plus de ${f(t2)}`]
          .map((l, i) => `<span><i class="key" style="background:${DIV[i][0]};opacity:${DIV[i][1]}"></i>${l}</span>`).join(""),
      };
    }

    // Paris et petite couronne agrandis à gauche, au-dessus des outre-mer (trop petits pour
    // être cliqués sur la carte de France)
    const IDF = ["75", "92", "93", "94"];
    function encartIdf(svg) {
      const ps = IDF.map((c) => svg.querySelector(`path[data-c="${c}"]`)).filter(Boolean);
      if (!ps.length) return;
      const bb = ps.map((p) => p.getBBox()).reduce((a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), x2: Math.max(a.x2, b.x + b.width), y2: Math.max(a.y2, b.y + b.height) }), { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity });
      if (!(bb.x2 > bb.x)) return;
      const L = 150, k = L / (bb.x2 - bb.x), H = (bb.y2 - bb.y) * k, x0 = 4, y0 = 430 - H;
      const ns = "http://www.w3.org/2000/svg", g = document.createElementNS(ns, "g");
      g.setAttribute("class", "encart-idf");
      g.innerHTML = `<rect x="${x0 - 2}" y="${y0 - 16}" width="${L + 4}" height="${H + 18}" rx="4" fill="none" stroke="var(--border, #ccc)" stroke-width="0.8"/><text x="${x0}" y="${y0 - 5}" font-size="10" fill="var(--text-secondary)">Paris et petite couronne</text>`;
      const gg = document.createElementNS(ns, "g");
      gg.setAttribute("transform", `translate(${x0} ${y0}) scale(${k}) translate(${-bb.x} ${-bb.y})`);
      for (const p of ps) {
        const q = p.cloneNode(true);
        q.setAttribute("vector-effect", "non-scaling-stroke");
        q.style.strokeWidth = "0.8";
        gg.append(q);
      }
      g.append(gg);
      svg.append(g);
    }

    function rendre() {
      if ($("l-mode").value === "evol" && etat().ed <= $("l-depuis").value) $("l-edition").value = etat().I.eds.length - 1;
      const { I, ind, t, evol, ed, de } = etat();
      edVoulue = ed; deVoulue = de;
      $("l-depuis-lab").hidden = !evol;
      $("l-edition-lib").textContent = ed;
      const codes = Object.keys(carte.chemins);
      const valeur = (c, e) => { const s = I.dep(c, t); return evol ? (e > de ? ecart(I, s, de, e) : null) : s?.[e] ?? null; };
      const v = Object.fromEntries(codes.map((c) => [c, valeur(c, ed)]));
      // échelle adaptée à l'édition, ou commune à toutes les éditions (curseur comparable)
      const pool = $("l-fixe").checked ? codes.flatMap((c) => I.eds.map((e) => valeur(c, e))) : Object.values(v);
      const fmt = (x) => (evol ? `${fmtEcart(I, x)} depuis ${de}` : I.unite(x));
      const { remplir, legende } = echelle(pool, evol, I);
      $("l-legende").innerHTML = legende;
      $("l-carte").innerHTML = `<svg viewBox="${carte.viewBox}" class="carte" role="group" aria-label="Carte, ${I.lib.toLowerCase()} par département, ${ed}">` +
        `<defs><pattern id="l-hach" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--surface-1)"/><line x1="0" y1="0" x2="0" y2="5" stroke="var(--text-secondary)" stroke-width="1"/></pattern></defs>` +
        Object.entries(carte.chemins).map(([c, p]) => {
          const x = v[c], lib = `${p.nom} (${c}) : ${x == null ? "non disponible" : fmt(x)}`;
          return `<path d="${p.d}" ${x == null ? 'fill="url(#l-hach)"' : remplir(x)} class="dep${c === choisi ? " choisi" : ""}" data-c="${c}" tabindex="0" role="img" aria-label="${esc(lib)}"><title>${esc(lib)}</title></path>`;
        }).join("") + "</svg>";
      encartIdf($("l-carte").querySelector("svg"));
      $("l-carte").querySelectorAll("path").forEach((p) => {
        const ouvrir = () => { choisi = p.dataset.c; ville = null; rendre(); suivre("carte_logement", { ind, dep: choisi }); };
        p.addEventListener("click", ouvrir);
        p.addEventListener("keydown", (e) => { if (e.key === "Enter") ouvrir(); });
      });

      const F = I.fr(t), tri = Object.entries(v).filter(([, x]) => x != null).sort((a, b) => b[1] - a[1]);
      const typeLib = I.sansType ? "ménages" : t === "maison" ? "maisons" : "appartements";
      $("titre-loyers").textContent = `${I.lib}${I.sansType ? "" : ` des ${typeLib}`}${evol ? ` : évolution de ${de} à ${ed}` : ` par département, ${ed}`}`;
      const haut = evol ? "Plus forte hausse" : I.haut ?? (ind === "rendement" ? "Le plus rentable" : "Le plus cher");
      const bas = evol ? "Plus faible hausse" : I.bas ?? (ind === "rendement" ? "Le moins rentable" : "Le moins cher");
      $("l-kpis").innerHTML = (tri.length ? [
        ["France", F?.[ed] == null ? "–" : I.unite(F[ed]), `${I.sansType ? "" : `${typeLib}, `}${ed}${depuis(I, F, de, ed)}`],
        [haut, nom(tri[0][0]), fmt(tri[0][1])],
        [bas, nom(tri.at(-1)[0]), fmt(tri.at(-1)[1])],
      ] : []).concat(choisi && I.dep(choisi, t)?.[ed] != null ? [[nom(choisi), I.unite(I.dep(choisi, t)[ed]), `${depuis(I, I.dep(choisi, t), de, ed).slice(3)}${I.eds.length < 2 ? "" : " ; "}rang ${tri.findIndex(([c]) => c === choisi) + 1} sur ${tri.length}`]] : []).map(kpi).join("");
      for (const [k, x] of [["ind", ind], ["type", t], ["lmode", evol ? "evol" : "niveau"], ["edition", ed], ["depuis", de], ["fixe", $("l-fixe").checked ? "1" : "0"]]) params.set(k, x);
      if (choisi) params.set("dep", choisi); else params.delete("dep");
      if (ville) params.set("ville", ville); else params.delete("ville");
      history.replaceState(null, "", `?${params}#loyers`);
      if (choisi) detail(); else $("l-detail").hidden = true;
    }

    // carte des communes du département, mêmes classes de couleur que la carte de France
    async function carteVilles(dep, liste, I, t, ed, de) {
      const geo = await fichier("contours", dep);
      if (dep !== choisi || !geo.chemins) { $("l-carte-villes").innerHTML = ""; $("l-legende-villes").innerHTML = ""; return; }
      const evol = $("l-mode").value === "evol";
      const val = new Map(liste.map((c) => [c.code, evol ? (ed > de ? ecart(I, c.s[t], de, ed) : null) : c.s[t][ed] ?? null]));
      const { remplir, legende } = echelle([...val.values()], evol, I);
      $("l-legende-villes").innerHTML = legende;
      $("l-carte-villes").innerHTML = `<svg viewBox="${geo.viewBox}" class="carte" role="group" aria-label="Carte des communes, ${esc(nom(dep))}">` +
        `<defs><pattern id="l-hach-v" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--surface-1)"/><line x1="0" y1="0" x2="0" y2="5" stroke="var(--text-secondary)" stroke-width="0.6"/></pattern></defs>` +
        Object.entries(geo.chemins).map(([c, p]) => {
          const x = val.get(c), lib = `${p.nom} : ${x == null ? "pas de donnée" : evol ? `${fmtEcart(I, x)} depuis ${de}` : I.unite(x)}`;
          return `<path d="${p.d}" ${x == null ? 'fill="url(#l-hach-v)"' : remplir(x)} class="dep commune${c === ville ? " choisi" : ""}" data-code="${c}"${x == null ? "" : ' tabindex="0"'} role="img" aria-label="${esc(lib)}"><title>${esc(lib)}</title></path>`;
        }).join("") + "</svg>";
      $("l-carte-villes").querySelectorAll("path[tabindex]").forEach((p) => {
        const choisir = () => { ville = p.dataset.code; rendre(); };
        p.addEventListener("click", choisir);
        p.addEventListener("keydown", (e) => { if (e.key === "Enter") choisir(); });
      });
    }

    async function detail() {
      const dep = choisi, { I, t, ed, de } = etat();
      const donnees = await Promise.all(I.fichiers.map((f) => fichier(f, dep)));
      if (dep !== choisi || I !== etat().I) return;
      const liste = I.communes(donnees);
      $("l-detail").hidden = false;
      $("l-titre-dep").textContent = `${nom(dep)} (${dep}) : ${I.lib.toLowerCase()}${I.sansType ? "" : ` des ${t === "maison" ? "maisons" : "appartements"}`} par ville`;
      const q = norm($("l-cherche").value.trim());
      const trouve = liste.filter((c) => !q || norm(c.nom).includes(q)).sort((a, b) => (I.nLib ? b.n - a.n : (b.s[t][ed] ?? -1) - (a.s[t][ed] ?? -1)));
      const vues = trouve.slice(0, 80);
      $("l-compte").textContent = I.sansCommunes ? "pas de taux par commune : le chômage localisé n'est publié que par département et par zone d'emploi" : liste.length ? `${trouve.length} commune${trouve.length > 1 ? "s" : ""}${trouve.length > vues.length ? `, les ${vues.length} ${!I.nLib ? "aux valeurs les plus hautes" : `qui comptent le plus ${I.nLib === "Ventes" ? "de ventes" : "d'annonces"}`}` : ""}` : ["57", "67", "68"].includes(dep) && I.nLib === "Ventes" ? "Alsace-Moselle : les ventes relèvent du livre foncier et ne sont pas publiées dans DVF" : "aucune donnée pour ce département";
      const peu = (c) => (I.nLib === "Ventes" ? c.n < 10 : c.n < 5);
      $("l-table").innerHTML = `<thead><tr><th style="text-align:left">Commune</th><th>${ed}</th>${I.eds.length < 2 ? "" : `<th>Depuis ${de}</th>`}${I.nLib ? `<th title="${I.nLib === "Ventes" ? "Ventes de logements, dernière année" : "Annonces d'appartements, dernière édition"}">${I.nLib}</th>` : ""}</tr></thead><tbody>` +
        vues.map((c) => `<tr data-code="${c.code}" tabindex="0" style="cursor:pointer"${c.code === ville ? ' class="actif"' : ""}><th scope="row">${esc(c.nom)}</th><td>${c.s[t][ed] == null ? "–" : I.unite(c.s[t][ed])}</td>${I.eds.length < 2 ? "" : `<td>${fmtEcart(I, ed > de ? ecart(I, c.s[t], de, ed) : null)}</td>`}${I.nLib ? `<td>${nf(c.n, 0)}${peu(c) ? ` <span class="hint" title="Peu ${I.nLib === "Ventes" ? "de ventes : prix médian fragile" : "d'annonces : loyer estimé surtout d'après les communes voisines"}">fragile</span>` : ""}</td>` : ""}</tr>`).join("") + "</tbody>";
      $("l-table").querySelectorAll("tr[data-code]").forEach((tr) => {
        const choisir = () => { ville = tr.dataset.code; rendre(); };
        tr.addEventListener("click", choisir);
        tr.addEventListener("keydown", (e) => { if (e.key === "Enter") choisir(); });
      });
      for (const id of ["l-carte-villes", "l-legende-villes", "l-table"]) $(id).hidden = !!I.sansCommunes;
      if (!I.sansCommunes) carteVilles(dep, liste, I, t, ed, de);
      const sel = liste.find((c) => c.code === ville) ?? vues[0];
      if (I.sansCommunes) {
        lineChart($("l-graphe"), { annees: I.eds, fmt: I.uniteAxe, zero: false, height: 220, series: [
          { nom: nom(dep), cls: "c1", valeurs: I.eds.map((e) => I.dep(dep, t)?.[e] ?? null) },
          { nom: "France", cls: "c6", valeurs: I.eds.map((e) => I.fr(t)?.[e] ?? null) },
        ] });
      } else if (sel) {
        lineChart($("l-graphe"), { annees: I.eds, fmt: I.uniteAxe, zero: false, height: 220, series: [
          { nom: sel.nom, cls: "c2", valeurs: I.eds.map((e) => sel.s[t][e] ?? null) },
          { nom: nom(dep), cls: "c1", valeurs: I.eds.map((e) => I.dep(dep, t)?.[e] ?? null) },
          { nom: "France", cls: "c6", valeurs: I.eds.map((e) => I.fr(t)?.[e] ?? null) },
        ] });
      } else $("l-graphe").innerHTML = "";
    }

    $("l-ind").addEventListener("change", () => { preparer(); rendre(); });
    for (const id of ["l-type", "l-mode", "l-depuis", "l-fixe"]) $(id).addEventListener("change", rendre);
    $("l-edition").addEventListener("input", rendre);
    $("l-cherche").addEventListener("input", () => detail());
    preparer();
    rendre();
  }).catch(erreur);
})();
