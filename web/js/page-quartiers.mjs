// Page « Prix immobiliers par quartier » : carte zoomable (MapLibre) des prix de vente au m² (DVF)
// par département, commune puis section cadastrale. Données : data/prix.json (départements),
// data/prix/<dep>.json (communes), data/sections/<dep>.json (sections), chargées à la demande ;
// contours : data/geo/*.json et tuiles du cadastre d'Etalab.
import * as maplibregl from "../vendor/maplibre-gl-6.22.0/maplibre-gl.mjs";

const { getJSON, erreur, nf, suivre } = globalThis.FinsimCommun;
const { seuils, classe } = globalThis.FinsimMenages;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const signe = (v) => (v > 0 ? "+" : v < 0 ? "−" : "");
const pct = (v) => (v == null ? "–" : `${signe(v)}${nf(Math.abs(v), 1)} %`);
const m2 = (v) => (v == null ? "–" : `${nf(v, 0)} €/m²`);
const depDe = (code) => (code.startsWith("97") ? code.slice(0, 3) : code.slice(0, 2));
// séquentiel (5 bleus) et divergent (baisse bleue, stable gris, hausse orange), lisibles sur fond clair
const SEQ = ["#dbe9fb", "#a9cbf3", "#6fa6e8", "#3a7fd6", "#1b55a8"];
const DIVG = ["#1b55a8", "#8fb5ea", "#d9d9d9", "#f2b27a", "#d0620f"];
const NIVEAUX = [
  { id: "dep", source: "deps", couche: null, de: 0, a: 7.5, lib: "départements" },
  { id: "com", source: "communes", couche: null, de: 7.5, a: 12.5, lib: "communes" },
  { id: "sec", source: "cadastre", couche: "sections", de: 12.5, a: 24, lib: "sections cadastrales" },
];
const EXPLORE = "https://explore.data.gouv.fr/fr/immobilier?onglet=carte&filtre=tous";

Promise.all([getJSON("data/prix.json"), getJSON("data/geo/departements.json")]).then(([P, geoDeps]) => {
  const ans = P.annees;
  const cache = { prix: {}, sections: {} };
  const charger = (dossier, dep) => (cache[dossier][dep] ??= getJSON(`data/${dossier}/${dep}.json`).catch(() => null));
  // valeurs : {niveau: Map(code -> {appartement: {an: v}, maison: {...}, n})}
  const vals = { dep: new Map(), com: new Map(), sec: new Map() };
  for (const [c, d] of Object.entries(P.departements)) vals.dep.set(c, { appartement: d.appartement, maison: d.maison, n: null });
  const serie = (arr) => Object.fromEntries(ans.map((a, i) => [a, arr[i]]).filter(([, v]) => v != null));

  $("q-annee").max = ans.length - 1;
  $("q-annee").value = Math.max(0, ans.indexOf(params.get("annee") ?? ans.at(-1)));
  $("q-depuis").innerHTML = ans.slice(0, -1).map((a) => `<option${a === (params.get("depuis") ?? ans[0]) ? " selected" : ""}>${a}</option>`).join("");
  if (params.get("type") === "maison") $("q-type").value = "maison";
  if (params.get("mode") === "evol") $("q-mode").value = "evol";
  const etat = () => {
    if ($("q-mode").value === "evol" && ans[+$("q-annee").value] <= $("q-depuis").value) $("q-annee").value = ans.length - 1;
    return { t: $("q-type").value, an: ans[+$("q-annee").value], evol: $("q-mode").value === "evol", de: $("q-depuis").value };
  };
  const valeur = (x, { t, an, evol, de }) => {
    const s = x?.[t];
    if (!s) return null;
    if (!evol) return s[an] ?? null;
    return s[de] && s[an] ? (s[an] / s[de] - 1) * 100 : null;
  };

  // sans WebGL2 (vieux navigateur, accélération désactivée), pas de carte : on le dit
  if (!document.createElement("canvas").getContext("webgl2")) {
    $("q-carte").innerHTML = `<p class="hint" style="padding:1rem">Cette carte a besoin de WebGL2, indisponible dans ce navigateur (ou accélération graphique désactivée). Les prix par département et par ville sont aussi sur la page <a href="logement.html#loyers">Logement</a>, en carte et en tableaux.</p>`;
    $("q-carte").style.height = "auto";
    $("q-carte").style.minHeight = "0";
    return;
  }
  const map = new maplibregl.Map({
    container: "q-carte",
    style: "https://tiles.openfreemap.org/styles/positron",
    center: [+(params.get("lng") ?? 2.4), +(params.get("lat") ?? 46.6)],
    zoom: +(params.get("z") ?? 5),
    minZoom: 4, maxZoom: 18,
    attributionControl: { compact: true, customAttribution: "Prix : DGFiP (DVF), Etalab · Cadastre : DINUM · Contours : Etalab" },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

  // remplissage : transparent sans valeur, sinon classe calculée sur la zone affichée
  let bornes = [];
  const couleur = () => {
    const pal = etat().evol ? DIVG : SEQ;
    const v = ["feature-state", "v"];
    const step = bornes.length === 4 ? ["step", v, pal[0], bornes[0], pal[1], bornes[1], pal[2], bornes[2], pal[3], bornes[3], pal[4]] : pal[2];
    return ["case", ["==", ["typeof", v], "number"], step, "rgba(0,0,0,0)"];
  };

  map.on("load", () => {
    const premierSymbole = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
    map.addSource("deps", { type: "geojson", data: geoDeps, promoteId: "code" });
    map.addSource("communes", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "code" });
    map.addSource("cadastre", { type: "vector", tiles: ["https://openmaptiles.data.gouv.fr/data/cadastre/{z}/{x}/{y}.pbf"], minzoom: 11, maxzoom: 16, promoteId: { sections: "id", parcelles: "id" } });
    for (const n of NIVEAUX) {
      const base = { source: n.source, ...(n.couche ? { "source-layer": n.couche } : {}), minzoom: n.de, maxzoom: n.a };
      map.addLayer({ id: `${n.id}-fill`, type: "fill", ...base, paint: { "fill-color": couleur(), "fill-opacity": 0.7 } }, premierSymbole);
      map.addLayer({ id: `${n.id}-line`, type: "line", ...base, paint: { "line-color": "#ffffff", "line-width": n.id === "dep" ? 0.8 : 0.5, "line-opacity": 0.8 } }, premierSymbole);
    }
    // remplissage invisible : sert seulement à retrouver la parcelle sous le clic
    map.addLayer({ id: "parcelles-fill", type: "fill", source: "cadastre", "source-layer": "parcelles", minzoom: 15, paint: { "fill-color": "#000", "fill-opacity": 0 } }, premierSymbole);
    map.addLayer({ id: "parcelles-line", type: "line", source: "cadastre", "source-layer": "parcelles", minzoom: 15, paint: { "line-color": "#555", "line-width": 0.3, "line-opacity": 0.6 } }, premierSymbole);
    map.addLayer({ id: "batiments", type: "fill", source: "cadastre", "source-layer": "batiments", minzoom: 15.5, paint: { "fill-color": "#444", "fill-opacity": 0.12 } }, premierSymbole);
    map.addLayer({ id: "sec-choisie", type: "line", source: "cadastre", "source-layer": "sections", minzoom: 12.5, filter: ["==", ["get", "id"], ""], paint: { "line-color": "#d0620f", "line-width": 2.5 } });
    for (const n of NIVEAUX) {
      map.on("click", `${n.id}-fill`, (e) => info(n, e.features[0], e.lngLat));
      map.on("mouseenter", `${n.id}-fill`, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", `${n.id}-fill`, () => { map.getCanvas().style.cursor = ""; });
    }
    map.on("moveend", majVue);
    map.on("sourcedata", (e) => { if ((e.sourceId === "cadastre" || e.sourceId === "communes") && e.isSourceLoaded) planifier(); });
    majVue();
  });

  // emprise [code, ouest, sud, est, nord] de chaque département, pour savoir quoi charger
  const emprises = geoDeps.features.map((f) => {
    const pts = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).flat(2);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [f.properties.code, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  const niveauActif = () => NIVEAUX.find((n) => map.getZoom() >= n.de && map.getZoom() < n.a);
  let communesChargees = false, minuteur;
  const planifier = () => { clearTimeout(minuteur); minuteur = setTimeout(majEtats, 150); };

  async function majVue() {
    const n = niveauActif();
    if (n.id !== "dep" && !communesChargees) {
      communesChargees = true;
      $("q-statut").textContent = "Chargement des contours des communes…";
      map.getSource("communes").setData(await getJSON("data/geo/communes.json"));
    }
    // départements visibles : emprise du département croisée avec celle de l'écran
    if (n.id !== "dep") {
      const b = map.getBounds(), [o, su, e, no] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
      const deps = new Set(emprises.filter(([, x0, y0, x1, y1]) => x0 <= e && x1 >= o && y0 <= no && y1 >= su).map(([c]) => c));
      if (deps.size > 12) deps.clear(); // trop large : on attend un zoom plus fort
      $("q-statut").textContent = deps.size ? "" : "Zoomez pour charger les prix des communes.";
      await Promise.all([...deps].map(async (d) => {
        const dossier = n.id === "sec" ? "sections" : "prix";
        const j = await charger(dossier, d);
        if (!j) return;
        if (n.id === "sec") for (const [code, x] of Object.entries(j.sections)) vals.sec.set(code, { appartement: serie(x[0]), maison: serie(x[1]), n: x[2] });
        else for (const x of j.communes) vals.com.set(x[0], { nom: x[1], appartement: serie(x[2]), maison: serie(x[3]), n: x[4] });
      }));
    }
    majEtats();
    const c = map.getCenter();
    params.set("lat", c.lat.toFixed(4)); params.set("lng", c.lng.toFixed(4)); params.set("z", map.getZoom().toFixed(2));
    history.replaceState(null, "", `?${params}`);
  }

  // états des entités chargées, puis classes adaptées à ce qui est affiché
  function majEtats() {
    const n = niveauActif(), e = etat();
    for (const m of NIVEAUX) {
      if (m.id !== "dep" && m.id !== n.id) continue;
      const opts = m.couche ? { sourceLayer: m.couche } : undefined;
      const feats = m.id === "dep" ? geoDeps.features.map((f) => ({ id: f.properties.code })) : map.querySourceFeatures(m.source, opts);
      for (const f of feats) {
        const id = f.id ?? f.properties?.code ?? f.properties?.id;
        if (id == null) continue;
        map.setFeatureState({ source: m.source, ...(m.couche ? { sourceLayer: m.couche } : {}), id }, { v: valeur(vals[m.id].get(String(id)), e) });
      }
    }
    const vus = map.queryRenderedFeatures({ layers: [`${n.id}-fill`] }).map((f) => valeur(vals[n.id].get(String(f.id)), e)).filter((v) => v != null);
    const uniques = [...new Set(vus)];
    if (e.evol) {
      const [t1, t2] = seuils(uniques.map(Math.abs), 3);
      bornes = t1 == null ? [] : [-t2, -t1, t1, t2];
    } else bornes = uniques.length >= 5 ? seuils(uniques, 5) : [];
    for (const m of NIVEAUX) map.setPaintProperty(`${m.id}-fill`, "fill-color", couleur());
    legende(n, e, uniques);
  }

  function legende(n, e, vs) {
    const pal = e.evol ? DIVG : SEQ, f = e.evol ? pct : m2;
    const typeLib = e.t === "maison" ? "maisons" : "appartements";
    $("q-titre").textContent = `Prix de vente des ${typeLib}${e.evol ? `, évolution de ${e.de} à ${e.an}` : `, ${e.an}`} : ${n.lib}`;
    $("q-annee-lib").textContent = e.an;
    $("q-depuis-lab").hidden = !e.evol;
    if (bornes.length !== 4) { $("q-legende").innerHTML = vs.length ? "" : `<span class="hint">Pas de prix pour la zone affichée.</span>`; return; }
    const b = e.evol ? [null, ...bornes, null] : [Math.min(...vs), ...bornes, Math.max(...vs)];
    const lib = (i) => (e.evol ? [`moins de ${f(bornes[0])}`, `${f(bornes[0])} à ${f(bornes[1])}`, `${f(bornes[1])} à ${f(bornes[2])}`, `${f(bornes[2])} à ${f(bornes[3])}`, `plus de ${f(bornes[3])}`][i] : `${f(b[i])} – ${f(b[i + 1])}`);
    $("q-legende").innerHTML = pal.map((c, i) => `<span><i class="key" style="background:${c}"></i>${lib(i)}</span>`).join("") + `<span class="hint">${vs.length} ${n.lib} à l'écran</span>`;
  }

  let popup;
  function info(n, f, lngLat) {
    const id = String(f.id ?? f.properties.code ?? f.properties.id);
    const x = vals[n.id].get(id), e = etat();
    const nom = n.id === "sec" ? `Section ${id.slice(-2).replace(/^0/, "")} (${id.slice(0, 5)})` : f.properties.nom ?? x?.nom ?? id;
    const ligne = (t, lib) => `<tr><th scope="row">${lib}</th>${ans.map((a) => `<td>${m2(x?.[t]?.[a])}</td>`).join("")}</tr>`;
    const lien = n.id === "sec" ? `${EXPLORE}&level=section&code=${id}` : n.id === "com" ? `${EXPLORE}&level=commune&code=${id}` : `${EXPLORE}&level=departement&code=${id}`;
    const parcelle = n.id === "sec" ? map.queryRenderedFeatures(map.project(lngLat), { layers: ["parcelles-fill"] })[0]?.properties?.id : null;
    popup?.remove();
    popup = new maplibregl.Popup({ maxWidth: "360px" }).setLngLat(lngLat).setHTML(
      `<b>${esc(nom)}</b><div class="table-wrap"><table class="mini"><thead><tr><th></th>${ans.map((a) => `<th>${a}</th>`).join("")}</tr></thead><tbody>${ligne("appartement", "Appartements")}${ligne("maison", "Maisons")}</tbody></table></div>` +
      `<p class="hint">${x?.n != null ? `${nf(x.n, 0)} ventes de logements sur la période. ` : ""}${e.evol ? `Évolution ${e.de}-${e.an} : ${pct(valeur(x, e))}.` : ""}</p>` +
      `<p><a href="${lien}" target="_blank" rel="noopener">Voir les ventes une par une</a>${parcelle ? ` · <a href="${EXPLORE}&level=parcelle&code=${parcelle}" target="_blank" rel="noopener">de la parcelle</a>` : ""} (explorateur DVF d'Etalab)</p>`,
    ).addTo(map);
    if (n.id === "sec") map.setFilter("sec-choisie", ["==", ["get", "id"], id]);
    suivre("quartier_clic", { niveau: n.id });
  }

  for (const id of ["q-type", "q-mode", "q-depuis"]) $(id).addEventListener("change", () => { majURL(); majEtats(); });
  $("q-annee").addEventListener("input", () => { majURL(); majEtats(); });
  function majURL() {
    const e = etat();
    for (const [k, v] of [["type", e.t], ["annee", e.an], ["mode", e.evol ? "evol" : "niveau"], ["depuis", e.de]]) params.set(k, v);
    history.replaceState(null, "", `?${params}`);
  }

  // recherche d'une adresse ou d'une commune (API Adresse de l'État)
  let attente;
  $("q-cherche").addEventListener("input", () => {
    clearTimeout(attente);
    const q = $("q-cherche").value.trim();
    if (q.length < 3) return;
    attente = setTimeout(async () => {
      const r = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q)}&limit=6`).then((x) => x.json()).catch(() => null);
      const fs = r?.features ?? [];
      $("q-suggestions").innerHTML = fs.map((f) => `<option value="${esc(f.properties.label)}"></option>`).join("");
      $("q-cherche").__res = fs;
    }, 250);
  });
  $("q-cherche").addEventListener("change", () => {
    const f = ($("q-cherche").__res ?? []).find((x) => x.properties.label === $("q-cherche").value) ?? $("q-cherche").__res?.[0];
    if (!f) return;
    const zoom = { municipality: 12, street: 15, housenumber: 16.5, locality: 14 }[f.properties.type] ?? 14;
    map.flyTo({ center: f.geometry.coordinates, zoom });
    suivre("quartier_recherche");
  });
  if (params.get("type") || params.get("mode")) majURL();
}).catch(erreur);
