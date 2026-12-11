// Page « Carte des départements » (OFGL) : choroplèthe séquentielle à une teinte, 5 classes par quantiles.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  // Contours sans code propre dans les données : l'Alsace est une seule collectivité depuis 2021
  const ALIAS = { 67: "67A", 68: "67A" };
  const OPAC = [0.14, 0.32, 0.52, 0.74, 1];
  let dep, carte, choisi = params.get("dep");

  function rendre() {
    const ag = $("agregat").value, a = $("annee").value;
    const v = dep.valeurs[ag]?.[a] ?? {};
    const codes = Object.keys(v).filter((c) => v[c][0] !== null);
    const tri = codes.map((c) => v[c][0]).sort((x, y) => x - y);
    const q = (p) => tri[Math.min(tri.length - 1, Math.floor(p * tri.length))];
    const seuils = [q(0.2), q(0.4), q(0.6), q(0.8)];
    const classe = (x) => seuils.filter((s) => x >= s).length;
    const eur = (x) => `${nf(x, 0)} €`;
    const med = q(0.5), tot = codes.reduce((t, c) => t + v[c][1], 0), pop = codes.reduce((t, c) => t + (v[c][2] ?? 0), 0);

    $("kpis").innerHTML = [
      ["Médiane des départements", eur(med) + " /hab", `${codes.length} départements`],
      ["Écart", `${eur(tri[0])} à ${eur(tri[tri.length - 1])}`, "par habitant, min. et max."],
      ["Total", `${nf(tot / 1e9, 1)} Md€`, pop ? `soit ${eur(tot / pop)} par habitant en moyenne` : ""],
    ].concat(choisi && v[choisi] ? [[dep.noms[choisi], eur(v[choisi][0]) + " /hab", `rang ${tri.length - tri.indexOf(v[choisi][0])} sur ${tri.length} · ${nf(v[choisi][1] / 1e6, 0)} M€`]] : [])
      .map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t} · ${a}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

    $("titre-carte").textContent = `${ag}, ${a}, en euros par habitant`;
    const bornes = [tri[0], ...seuils, tri[tri.length - 1]];
    $("legende").innerHTML = OPAC.map((o, i) => `<span><i class="key" style="background:var(--c1);opacity:${o}"></i>${eur(bornes[i])} – ${eur(bornes[i + 1])}</span>`).join("");
    const chemins = Object.entries(carte.chemins).map(([c0, p]) => {
      const c = v[c0] ? c0 : ALIAS[c0] ?? c0;
      const x = v[c]?.[0];
      const lib = `${c === c0 ? p.nom : dep.noms[c]} (${c0}) : ${x == null ? "non disponible" : eur(x) + " par habitant"}`;
      const style = x == null ? 'fill="url(#hach)"' : `fill="var(--c1)" fill-opacity="${OPAC[classe(x)]}"`;
      return `<path d="${p.d}" ${style} class="dep${c === choisi ? " choisi" : ""}" data-c="${c}" tabindex="0" role="img" aria-label="${lib}"><title>${lib}</title></path>`;
    }).join("");
    $("carte").innerHTML = `<svg viewBox="${carte.viewBox}" class="carte" role="group" aria-label="Carte de ${ag} par département, ${a}">` +
      `<defs><pattern id="hach" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="var(--surface-1)"/><line x1="0" y1="0" x2="0" y2="5" stroke="var(--text-secondary)" stroke-width="1"/></pattern></defs>${chemins}</svg>`;
    $("carte").querySelectorAll("path").forEach((p) => p.addEventListener("click", () => { choisi = p.dataset.c; rendre(); }));

    $("titre-table").textContent = `Classement, ${a}`;
    $("table").innerHTML = `<thead><tr><th>Rang</th><th>Département</th><th>€ / hab</th><th>Montant (M€)</th></tr></thead><tbody>` +
      codes.sort((x, y) => v[y][0] - v[x][0]).map((c, i) => `<tr${c === choisi ? ' class="accent"' : ""}><td>${i + 1}</td><th scope="row">${dep.noms[c]} (${c})</th><td>${nf(v[c][0], 0)}</td><td>${nf(v[c][1] / 1e6, 0)}</td></tr>`).join("") + "</tbody>";
    params.set("agregat", ag); params.set("annee", a);
    if (choisi) params.set("dep", choisi); else params.delete("dep");
    history.replaceState(null, "", `?${params}`);
  }

  Promise.all([getJSON("data/departements.json"), getJSON("data/carte_departements.json")]).then(([d, c]) => {
    dep = d; carte = c;
    const ags = Object.keys(dep.valeurs).sort((x, y) => x.localeCompare(y, "fr"));
    $("agregat").replaceChildren(...ags.map((x) => new Option(x, x)));
    $("agregat").value = ags.includes(params.get("agregat")) ? params.get("agregat") : "Dépenses totales hors remb";
    const annees = Object.keys(dep.valeurs[ags[0]]).sort().reverse();
    $("annee").replaceChildren(...annees.map((x) => new Option(x, x)));
    if (annees.includes(params.get("annee"))) $("annee").value = params.get("annee");
    $("liste-dep").replaceChildren(...Object.entries(dep.noms).map(([c, n]) => new Option(`${n} (${c})`)));
    $("cherche").addEventListener("change", (e) => {
      const m = e.target.value.match(/\(([0-9AB]+)\)$/) || [null, Object.keys(dep.noms).find((c) => c === e.target.value.trim() || dep.noms[c].toLowerCase() === e.target.value.trim().toLowerCase())];
      if (m[1]) { choisi = m[1]; rendre(); }
    });
    $("agregat").addEventListener("change", rendre); $("annee").addEventListener("change", rendre);
    rendre();
  }).catch(erreur);
})();
