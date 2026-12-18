// Page « Logement », section loyers : carte des départements et villes du département choisi.
// Données : data/loyers.json (France, départements), data/loyers/<dep>.json (communes, à la
// demande), data/carte_departements.json (tracés). Classes de couleur : js/menages-calc.js.
(() => {
  const { getJSON, erreur, nf, suivre } = globalThis.FinsimCommun;
  const { lineChart } = globalThis.FinsimCharts;
  const { seuils, classe } = globalThis.FinsimMenages;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const OPAC = [0.14, 0.32, 0.52, 0.74, 1];
  // divergent : baisse forte, baisse, stable, hausse, hausse forte
  const DIV = [["var(--c1)", 1], ["var(--c1)", 0.45], ["var(--text-secondary)", 0.3], ["var(--c2)", 0.45], ["var(--c2)", 1]];
  const m2 = (v) => (v == null ? "–" : `${nf(v, 1)} €/m²`);
  const pct = (v, d = 1) => (v == null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(Math.abs(v), d)} %`);
  const evo = (s, de, a) => (s?.[de] && s?.[a] ? (s[a] / s[de] - 1) * 100 : null);
  const kpi = ([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  Promise.all([getJSON("data/loyers.json"), getJSON("data/carte_departements.json")]).then(([L, carte]) => {
    const eds = L.editions, D = L.departements;
    const nom = (c) => carte.chemins[c]?.nom ?? c;
    const communes = {};
    let choisi = D[params.get("dep")] ? params.get("dep") : null, ville = params.get("ville");

    $("l-edition").max = eds.length - 1;
    $("l-edition").value = Math.max(0, eds.indexOf(params.get("edition") ?? eds.at(-1)));
    $("l-depuis").innerHTML = eds.slice(0, -1).map((e) => `<option${e === (params.get("depuis") ?? "2022") ? " selected" : ""}>${e}</option>`).join("");
    if (params.get("type") === "maison") $("l-type").value = "maison";
    if (params.get("lmode") === "evol") $("l-mode").value = "evol";
    if (params.get("fixe") === "1") $("l-fixe").checked = true;

    // valeur affichée d'une série {édition: loyer} : niveau, ou évolution depuis « de »
    const valeur = (s, ed, evol, de) => (evol ? (ed > de ? evo(s, de, ed) : null) : s?.[ed] ?? null);

    function etat() {
      const t = $("l-type").value, evol = $("l-mode").value === "evol";
      const ed = eds[+$("l-edition").value], de = $("l-depuis").value;
      return { t, evol, ed, de };
    }

    function rendre() {
      // en évolution, l'édition affichée doit suivre l'année de départ
      if ($("l-mode").value === "evol" && eds[+$("l-edition").value] <= $("l-depuis").value) $("l-edition").value = eds.length - 1;
      const { t, evol, ed, de } = etat();
      $("l-depuis-lab").hidden = !evol;
      $("l-edition-lib").textContent = ed;
      const v = Object.fromEntries(Object.keys(D).map((c) => [c, valeur(D[c][t], ed, evol, de)]));
      // échelle adaptée à l'édition, ou commune à toutes les éditions (curseur comparable)
      const pool = $("l-fixe").checked ? Object.keys(D).flatMap((c) => eds.map((e) => valeur(D[c][t], e, evol, de))) : Object.values(v);
      let remplir, legende;
      if (!evol) {
        const s = seuils(pool, 5), b = pool.filter((x) => x != null);
        const bornes = [Math.min(...b), ...s, Math.max(...b)];
        remplir = (x) => `fill="var(--c1)" fill-opacity="${OPAC[classe(x, s)]}"`;
        legende = OPAC.map((o, i) => `<span><i class="key" style="background:var(--c1);opacity:${o}"></i>${nf(bornes[i], 1)} – ${nf(bornes[i + 1], 1)} €/m²</span>`).join("");
      } else {
        // seuils symétriques autour de zéro, sur l'écart absolu (tiers des départements)
        const [t1, t2] = seuils(pool.filter((x) => x != null).map(Math.abs), 3);
        const s = [-t2, -t1, t1, t2];
        remplir = (x) => { const [c, o] = DIV[classe(x, s)]; return `fill="${c}" fill-opacity="${o}"`; };
        legende = [`moins de ${pct(-t2)}`, `${pct(-t2)} à ${pct(-t1)}`, `${pct(-t1)} à ${pct(t1)}`, `${pct(t1)} à ${pct(t2)}`, `plus de ${pct(t2)}`]
          .map((l, i) => `<span><i class="key" style="background:${DIV[i][0]};opacity:${DIV[i][1]}"></i>${l}</span>`).join("");
      }
      $("l-legende").innerHTML = legende;
      const fmt = (x) => (evol ? `${pct(x)} depuis ${de}` : m2(x));
      $("l-carte").innerHTML = `<svg viewBox="${carte.viewBox}" class="carte" role="group" aria-label="Carte des loyers par département, ${ed}">` +
        `<defs><pattern id="l-hach" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--surface-1)"/><line x1="0" y1="0" x2="0" y2="5" stroke="var(--text-secondary)" stroke-width="1"/></pattern></defs>` +
        Object.entries(carte.chemins).map(([c, p]) => {
          const x = v[c], lib = `${p.nom} (${c}) : ${x == null ? "non disponible" : fmt(x)}`;
          return `<path d="${p.d}" ${x == null ? 'fill="url(#l-hach)"' : remplir(x)} class="dep${c === choisi ? " choisi" : ""}" data-c="${c}" tabindex="0" role="img" aria-label="${esc(lib)}"><title>${esc(lib)}</title></path>`;
        }).join("") + "</svg>";
      $("l-carte").querySelectorAll("path").forEach((p) => {
        const ouvrir = () => { if (D[p.dataset.c]) { choisi = p.dataset.c; ville = null; rendre(); suivre("loyers_departement", { dep: choisi }); } };
        p.addEventListener("click", ouvrir);
        p.addEventListener("keydown", (e) => { if (e.key === "Enter") ouvrir(); });
      });

      const F = L.france[t], tri = Object.entries(v).filter(([, x]) => x != null).sort((a, b) => b[1] - a[1]);
      const typeLib = t === "maison" ? "maisons" : "appartements";
      $("titre-loyers").textContent = evol ? `Loyers des ${typeLib} : évolution de ${de} à ${ed}` : `Loyers des ${typeLib} par département, ${ed}`;
      $("l-kpis").innerHTML = [
        ["France", m2(F[ed]), `${typeLib}, ${ed} ; ${pct(evo(F, de, ed))} depuis ${de}`],
        [evol ? "Plus forte hausse" : "Le plus cher", `${nom(tri[0][0])}`, fmt(tri[0][1])],
        [evol ? "Plus faible hausse" : "Le moins cher", `${nom(tri.at(-1)[0])}`, fmt(tri.at(-1)[1])],
      ].concat(choisi ? [[nom(choisi), m2(D[choisi][t][ed]), `${pct(evo(D[choisi][t], de, ed))} depuis ${de} ; rang ${tri.findIndex(([c]) => c === choisi) + 1} sur ${tri.length}`]] : []).map(kpi).join("");
      for (const [k, x] of [["type", t], ["lmode", evol ? "evol" : "niveau"], ["edition", ed], ["depuis", de], ["fixe", $("l-fixe").checked ? "1" : "0"]]) params.set(k, x);
      if (choisi) params.set("dep", choisi); else params.delete("dep");
      if (ville) params.set("ville", ville); else params.delete("ville");
      history.replaceState(null, "", `?${params}#loyers`);
      if (choisi) detail(); else $("l-detail").hidden = true;
    }

    async function detail() {
      const dep = choisi;
      communes[dep] ??= await getJSON(`data/loyers/${dep}.json`);
      if (dep !== choisi) return;
      const { t, ed, de } = etat(), i = t === "maison" ? 3 : 2;
      const iEd = eds.indexOf(ed), iDe = eds.indexOf(de);
      const liste = communes[dep].communes.map((c) => ({ code: c[0], nom: c[1], s: c[i], n: c[4] }));
      $("l-detail").hidden = false;
      $("l-titre-dep").textContent = `${nom(dep)} (${dep}) : loyers des ${t === "maison" ? "maisons" : "appartements"} par ville`;
      const q = $("l-cherche").value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const trouve = liste.filter((c) => !q || c.nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q)).sort((a, b) => b.n - a.n);
      const vues = trouve.slice(0, 80);
      $("l-compte").textContent = `${trouve.length} commune${trouve.length > 1 ? "s" : ""}${trouve.length > vues.length ? `, les ${vues.length} qui comptent le plus d'annonces` : ""}`;
      const ev = (c) => (c.s[iDe] && c.s[iEd] && iEd > iDe ? (c.s[iEd] / c.s[iDe] - 1) * 100 : null);
      $("l-table").innerHTML = `<thead><tr><th style="text-align:left">Commune</th><th>${ed}</th><th>Depuis ${de}</th><th title="Annonces d'appartements dans la commune, dernière édition">Annonces</th></tr></thead><tbody>` +
        vues.map((c) => `<tr data-code="${c.code}" tabindex="0" style="cursor:pointer"${c.code === ville ? ' class="actif"' : ""}><th scope="row">${esc(c.nom)}</th><td>${m2(c.s[iEd])}</td><td>${pct(ev(c))}</td><td>${c.n < 5 ? `${c.n} <span class="hint" title="Peu d'annonces : loyer estimé surtout d'après les communes voisines">estimé</span>` : nf(c.n, 0)}</td></tr>`).join("") + "</tbody>";
      $("l-table").querySelectorAll("tr[data-code]").forEach((tr) => {
        const choisir = () => { ville = tr.dataset.code; rendre(); };
        tr.addEventListener("click", choisir);
        tr.addEventListener("keydown", (e) => { if (e.key === "Enter") choisir(); });
      });
      const sel = liste.find((c) => c.code === ville) ?? vues[0];
      if (sel) {
        lineChart($("l-graphe"), { annees: eds, fmt: (x) => `${nf(x, 0)} €`, zero: false, height: 220, series: [
          { nom: sel.nom, cls: "c2", valeurs: sel.s },
          { nom: nom(dep), cls: "c1", valeurs: eds.map((e) => D[dep][t][e] ?? null) },
          { nom: "France", cls: "c6", valeurs: eds.map((e) => L.france[t][e] ?? null) },
        ] });
      }
    }

    for (const id of ["l-type", "l-mode", "l-depuis", "l-fixe"]) $(id).addEventListener("change", rendre);
    $("l-edition").addEventListener("input", rendre);
    $("l-cherche").addEventListener("input", () => detail());
    rendre();
  }).catch(erreur);
})();
