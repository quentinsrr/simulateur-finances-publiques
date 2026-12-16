// Page « Carte des départements » (OFGL) : choroplèthe séquentielle à une teinte, 5 classes par quantiles.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  // Contours sans code propre dans les données : l'Alsace est une seule collectivité depuis 2021
  const ALIAS = { 67: "67A", 68: "67A" };
  let ALIAS_COURANT = ALIAS;
  const OPAC = [0.14, 0.32, 0.52, 0.74, 1];
  let prix = null; // indice de prix du PIB (Insee), pour lire une évolution en euros courants
  let dep, carte, choisi = params.get("dep");
  let croise = null; // recoupements DREES et CNAF (data/croisements.json), facultatif
  const ECART_FORT = 0.3; // écart OFGL / DREES au-delà duquel la ligne est signalée

  // RSA versé par les CAF (CNAF) : ce que l'État paie à la place du département recentralisé
  function rsaCnaf(c, a) {
    const m = croise?.valeurs.cnaf_rsa_montant?.[a]?.[c], f = croise?.valeurs.cnaf_rsa_foyers?.[a]?.[c];
    return m == null ? "" : `${nf(m / 1e6, 0)} M€ de RSA versés par les CAF en ${a}${f ? ` à ${nf(f, 0)} foyers` : ""} (CNAF)`;
  }
  // Indicateur DREES comparable au poste OFGL affiché, pour l'année affichée
  const drees = (ag, a) => niveau === "departements" ? croise?.valeurs[croise.correspondances[ag]]?.[a] ?? null : null;

  // Montant résiduel : la collectivité n'exerce plus (ou pas) la compétence. Cas du RSA, versé par
  // l'État en Seine-Saint-Denis (depuis 2022), dans les Pyrénées-Orientales, l'Ariège et en outre-mer
  // (recentralisation) ; cas des compétences transférées à la Métropole de Lyon. Un « 0 € » ferait
  // croire à une dépense nulle et fausserait médiane, classement et total : on l'écarte et on le dit.
  const SEUIL_RESIDUEL = 0.05; // moins de 5 % de la médiane, en euros par habitant
  function residuels(serie) {
    const xs = Object.values(serie).map((x) => x[0]).filter((x) => x != null).sort((p, q) => p - q);
    const med = xs[Math.floor(xs.length / 2)];
    if (!(med > 0)) return new Set();
    return new Set(Object.keys(serie).filter((c) => serie[c][0] != null && serie[c][0] < med * SEUIL_RESIDUEL));
  }
  const sans = (serie, exclus) => Object.fromEntries(Object.entries(serie).filter(([c]) => !exclus.has(c)));
  const motifExclusion = (ag) => /RSA/.test(ag) ? "RSA versé par l'État (recentralisation)" : "compétence exercée par une autre collectivité (montant résiduel)";

  function rendre() {
    const ag = $("agregat").value, a = $("annee").value, evol = $("mode").value === "evol";
    const brut0 = dep.valeurs[ag]?.[a] ?? {};
    const a0 = Object.keys(dep.valeurs[ag] ?? {}).sort()[0];
    const base0 = dep.valeurs[ag]?.[a0] ?? {};
    const exclus = residuels(brut0), exclusBase = residuels(base0);
    // Absent de ce poste mais présent ailleurs la même année : même motif (ex. RSA recentralisé)
    for (const serie of Object.values(dep.valeurs)) {
      for (const c of Object.keys(serie[a] ?? {})) if (!(c in brut0) && Object.keys(brut0).length) exclus.add(c);
    }
    const brut = sans(brut0, exclus), base = sans(base0, exclusBase);
    // En mode évolution, la 1re colonne devient la variation du montant par habitant depuis a0 (%)
    const v = !evol ? brut : Object.fromEntries(Object.entries(brut).filter(([c]) => base[c]?.[0]).map(([c, x]) => [c, [((x[0] - base[c][0]) / Math.abs(base[c][0])) * 100, x[1], x[2]]]));
    const codes = Object.keys(v).filter((c) => v[c][0] !== null);
    const tri = codes.map((c) => v[c][0]).sort((x, y) => x - y);
    const q = (p) => tri[Math.min(tri.length - 1, Math.floor(p * tri.length))];
    const seuils = [q(0.2), q(0.4), q(0.6), q(0.8)];
    const classe = (x) => seuils.filter((s) => x >= s).length;
    const eur = evol ? (x) => `${x >= 0 ? "+" : ""}${nf(x, 1)} %` : (x) => `${nf(x, 0)} €`;
    const med = q(0.5), tot = codes.reduce((t, c) => t + v[c][1], 0), pop = codes.reduce((t, c) => t + (v[c][2] ?? 0), 0);

    $("kpis").innerHTML = [
      [`Médiane des ${NIVEAUX[niveau].lib}`, eur(med) + (evol ? "" : " /hab"), evol ? `par habitant depuis ${a0}${prix?.[a] && prix?.[a0] ? ` · prix du PIB : ${eur((prix[a] / prix[a0] - 1) * 100)}` : ""}` : `${codes.length} ${NIVEAUX[niveau].lib}`],
      ["Écart", `${eur(tri[0])} à ${eur(tri[tri.length - 1])}`, "par habitant, min. et max."],
      evol
        ? (() => { const t0 = codes.reduce((t, c) => t + (base[c]?.[1] ?? 0), 0); return [`Total des ${NIVEAUX[niveau].lib}`, eur((tot / t0 - 1) * 100), `de ${nf(t0 / 1e9, 1)} à ${nf(tot / 1e9, 1)} Md€ (euros courants)`]; })()
        : ["Total", `${nf(tot / 1e9, 1)} Md€`, pop ? `soit ${nf(tot / pop, 0)} € par habitant en moyenne` : ""],
    ].concat(choisi && !v[choisi] && exclus.has(choisi) && /RSA/.test(ag) && rsaCnaf(choisi, a) ? [[dep.noms[choisi], `${nf(croise.valeurs.cnaf_rsa_montant[a][choisi] / 1e6, 0)} M€`, `versés par l'État via les CAF (CNAF), hors classement`]] : [])
      .concat(choisi && v[choisi] ? [[dep.noms[choisi], eur(v[choisi][0]) + (evol ? "" : " /hab"), `rang ${tri.length - tri.indexOf(v[choisi][0])} sur ${tri.length} · ${nf(v[choisi][1] / 1e6, 0)} M€`]] : [])
      .map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t} · ${a}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    $("titre-carte").textContent = evol ? `${ag} : évolution par habitant de ${a0} à ${a}` : `${ag}, ${a}, en euros par habitant`;
    const bornes = [tri[0], ...seuils, tri[tri.length - 1]];
    const DIV = [["var(--c1)", 1], ["var(--c1)", 0.45], ["var(--text-secondary)", 0.35], ["var(--c2)", 0.45], ["var(--c2)", 1]];
    const seuilsDiv = [-10, -2, 2, 10];
    const remplir = (x) => {
      if (!evol) return `fill="var(--c1)" fill-opacity="${OPAC[classe(x)]}"`;
      const [c, o] = DIV[seuilsDiv.filter((s) => x >= s).length];
      return `fill="${c}" fill-opacity="${o}"`;
    };
    $("legende").innerHTML = evol
      ? ["moins de −10 %", "−10 à −2 %", "stable (±2 %)", "+2 à +10 %", "plus de +10 %"].map((l, i) => `<span><i class="key" style="background:${DIV[i][0]};opacity:${DIV[i][1]}"></i>${l}</span>`).join("")
      : OPAC.map((o, i) => `<span><i class="key" style="background:var(--c1);opacity:${o}"></i>${eur(bornes[i])} – ${eur(bornes[i + 1])}</span>`).join("");
    const chemins = Object.entries(carte.chemins).map(([c0, p]) => {
      const c = v[c0] ? c0 : ALIAS_COURANT[c0] ?? c0;
      const x = v[c]?.[0];
      const ecarte = exclus.has(c) || (evol && exclusBase.has(c));
      const lib = `${c === c0 ? p.nom : dep.noms[c]} (${c0}) : ${ecarte ? motifExclusion(ag) : x == null ? "non disponible" : eur(x) + (evol ? ` par habitant depuis ${a0}` : " par habitant")}`;
      const style = x == null ? 'fill="url(#hach)"' : remplir(x);
      return `<path d="${p.d}" ${style} class="dep${c === choisi ? " choisi" : ""}" data-c="${c}" tabindex="0" role="img" aria-label="${lib}"><title>${lib}</title></path>`;
    }).join("");
    $("carte").innerHTML = `<svg viewBox="${carte.viewBox}" class="carte" role="group" aria-label="Carte de ${ag} par ${niveau === "regions" ? "région" : "département"}, ${a}">` +
      `<defs><pattern id="hach" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--surface-1)"/><line x1="0" y1="0" x2="0" y2="5" stroke="var(--text-secondary)" stroke-width="1"/></pattern></defs>${chemins}</svg>`;
    $("carte").querySelectorAll("path").forEach((p) => p.addEventListener("click", () => { choisi = p.dataset.c; rendre(); }));

    const ecartes = [...new Set([...exclus, ...(evol ? exclusBase : [])])].filter((c) => dep.noms[c]);
    $("exclus").hidden = !ecartes.length;
    $("exclus").textContent = ecartes.length ? `Hachurés et hors classement : ${ecartes.map((c) => `${dep.noms[c]} (${c})`).join(", ")}, ${motifExclusion(ag)}. Leur montant est nul ou résiduel (moins de 5 % de la médiane par habitant) : le compter fausserait médiane, classement et comparaison.` : "";
    $("titre-table").textContent = `Classement, ${a}`;
    const dr = evol ? null : drees(ag, a);
    const celluleDrees = (c) => {
      if (!dr) return "";
      const y = dr[c];
      if (y == null) return "<td>—</td>";
      const ecart = v[c][0] ? y / v[c][0] - 1 : null;
      const fort = ecart != null && Math.abs(ecart) > ECART_FORT;
      return `<td${fort ? ` class="ecart" title="Écart de ${nf(ecart * 100, 0)} % avec l'OFGL"` : ""}>${nf(y, 0)}${fort ? " ⚠" : ""}</td>`;
    };
    const horsClassement = ecartes.map((c) => {
      const info = /RSA/.test(ag) ? rsaCnaf(c, a) : "";
      return `<tr class="hors"><td>—</td><th scope="row">${dep.noms[c]} (${c})</th><td colspan="${dr ? 3 : 2}">${motifExclusion(ag)}${info ? ` : ${info}` : ""}</td></tr>`;
    }).join("");
    $("table").innerHTML = `<thead><tr><th>Rang</th><th>${niveau === "regions" ? "Région" : "Département"}</th><th>${evol ? `Évolution depuis ${a0}` : "€ / hab"}</th><th>Montant (M€)</th>${dr ? `<th title="${croise.indicateurs[croise.correspondances[ag]].lib}, DREES">DREES € / hab</th>` : ""}</tr></thead><tbody>` +
      codes.sort((x, y) => v[y][0] - v[x][0]).map((c, i) => `<tr${c === choisi ? ' class="accent"' : ""}><td>${i + 1}</td><th scope="row">${dep.noms[c]} (${c})</th><td>${evol ? eur(v[c][0]) : nf(v[c][0], 0)}</td><td>${nf(v[c][1] / 1e6, 0)}</td>${celluleDrees(c)}</tr>`).join("") + horsClassement + "</tbody>";
    $("note-croise").hidden = !dr && !(/RSA/.test(ag) && ecartes.length);
    $("note-croise").textContent = dr
      ? `Recoupement : la colonne DREES reprend l'enquête Aide sociale (${croise.indicateurs[croise.correspondances[ag]].lib}), indépendante des comptes OFGL. Les deux sources concordent d'habitude à quelques pour cent près (dépenses brutes un peu plus larges pour le RSA) ; ⚠ signale un écart de plus de ${ECART_FORT * 100} %.`
      : /RSA/.test(ag) ? "Montants versés par l'État : CNAF, allocataires par prestation et par département (data.caf.fr), somme des 12 mois de l'année." : "";
    params.set("agregat", ag); params.set("annee", a); params.set("mode", $("mode").value);
    if (choisi) params.set("dep", choisi); else params.delete("dep");
    history.replaceState(null, "", `?${params}`);
  }

  // Deux niveaux : départements (par défaut) et régions, mêmes agrégats OFGL et même rendu
  const NIVEAUX = {
    departements: { lib: "départements", alias: ALIAS, note: "Hachuré : donnée non disponible. La Corse, la Martinique et la Guyane sont des collectivités uniques, hors de ce jeu. La métropole de Lyon figure dans le tableau ; la carte colore le Rhône. Les deux départements alsaciens affichent la Collectivité européenne d'Alsace." },
    regions: { lib: "régions", alias: {}, note: "Hachuré : donnée non disponible (Mayotte est une collectivité unique, comptée avec les départements). Depuis 2018, les régions sont financées surtout par une part de TVA, la TICPE et les cartes grises." },
  };
  let jeux = {};
  let niveau = params.get("niveau") === "regions" ? "regions" : "departements";

  function choisirNiveau() {
    ({ dep, carte } = jeux[niveau]);
    ALIAS_COURANT = NIVEAUX[niveau].alias;
    document.querySelector("h1").textContent = `Carte des ${NIVEAUX[niveau].lib}`;
    document.getElementById("note-carte").textContent = NIVEAUX[niveau].note;
    const ags = Object.keys(dep.valeurs).sort((x, y) => x.localeCompare(y, "fr"));
    const avant = $("agregat").value || params.get("agregat");
    $("agregat").replaceChildren(...ags.map((x) => new Option(x, x)));
    $("agregat").value = ags.includes(avant) ? avant : "Dépenses totales hors remb";
    const annees = Object.keys(dep.valeurs[ags[0]]).sort().reverse();
    const anneeAvant = $("annee").value || params.get("annee");
    $("annee").replaceChildren(...annees.map((x) => new Option(x, x)));
    if (annees.includes(anneeAvant)) $("annee").value = anneeAvant;
    $("liste-dep").replaceChildren(...Object.entries(dep.noms).map(([c, n]) => new Option(`${n} (${c})`)));
    if (choisi && !dep.noms[choisi]) choisi = null;
    params.set("niveau", niveau);
  }

  Promise.all([getJSON("data/departements.json"), getJSON("data/carte_departements.json"), getJSON("data/macro.json").catch(() => null),
    getJSON("data/regions.json").catch(() => null), getJSON("data/carte_regions.json").catch(() => null), getJSON("data/croisements.json").catch(() => null)]).then(([d, c, m, r, cr, x]) => {
    prix = m?.prix_pib ?? null;
    croise = x;
    jeux = { departements: { dep: d, carte: c } };
    if (r && cr) jeux.regions = { dep: r, carte: cr };
    else { $("niveau").closest("label").hidden = true; niveau = "departements"; }
    $("niveau").value = niveau;
    choisirNiveau();
    $("niveau").addEventListener("change", () => { niveau = $("niveau").value; choisi = null; choisirNiveau(); rendre(); });
    $("cherche").addEventListener("change", (e) => {
      const m = e.target.value.match(/\(([0-9AB]+)\)$/) || [null, Object.keys(dep.noms).find((c) => c === e.target.value.trim() || dep.noms[c].toLowerCase() === e.target.value.trim().toLowerCase())];
      if (m[1]) { choisi = m[1]; rendre(); }
    });
    if (params.get("mode") === "evol") $("mode").value = "evol";
    $("mode").addEventListener("change", rendre);
    $("agregat").addEventListener("change", rendre); $("annee").addEventListener("change", rendre);
    rendre();
  }).catch(erreur);
})();
