// Page « Règles économiques » : règles communes (data/regles_economiques.json) appliquées à
// chaque prélèvement (impots.json, Insee) et à chaque grande dépense publique (apu.json).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fr = (a, b, d = 2) => (a === b ? nf(a, d) : `${nf(a, d)} à ${nf(b, d)}`);

  Promise.all([getJSON("data/regles_economiques.json"), getJSON("data/impots.json"), getJSON("data/apu.json")]).then(([R, imp, apu]) => {
    const s = R.semi_elasticite_solde;
    $("s").textContent = `${fr(s.min, s.max)} pour la France`;
    // rendement net de 1 € statique : conserve × (1 − s × m), bornes par coins
    const net = (f) => { const v = []; for (const k of f.conserve) for (const m of f.multiplicateur) for (const e of [s.min, s.max]) v.push(k * (1 - e * m)); const mil = ((f.conserve[0] + f.conserve[1]) / 2) * (1 - ((s.min + s.max) / 2) * ((f.multiplicateur[0] + f.multiplicateur[1]) / 2)); return [Math.min(...v), mil, Math.max(...v)]; };
    const aRelire = (f) => (f.verifie === false ? ' <span class="hint">(à relire)</span>' : "");
    $("familles").innerHTML = `<thead><tr><th style="text-align:left">Famille</th><th>Part conservée après réactions</th><th>Multiplicateur à 5 ans</th><th>1 € statique vaut, net</th><th style="text-align:left">Sources</th></tr></thead><tbody>` +
      Object.entries(R.familles).map(([, f]) => { const n = net(f); return `<tr><td style="text-align:left;white-space:normal;min-width:14em">${esc(f.libelle)}</td><td class="num">${fr(f.conserve[0], f.conserve[1])}</td><td class="num">${fr(f.multiplicateur[0], f.multiplicateur[1])}</td><td class="num"><b>${nf(n[1], 2)}</b><br><span class="hint">${nf(n[0], 2)} à ${nf(n[2], 2)}</span></td><td style="text-align:left;white-space:normal;min-width:20em" class="hint">Comportements : ${esc(f.source_comportement)}<br>Activité : ${esc(f.source_multiplicateur)}${aRelire(f)}</td></tr>`; }).join("") + "</tbody>";

    // Prélèvements : famille par motif (règles communes), à défaut par catégorie Insee
    const classer = (t) => { const x = t.toLowerCase(); for (const [k, ms] of Object.entries({ ...R.classement_prelevements }).concat(Object.entries(R.classement))) if (k !== "non_affecte" && ms.some((m) => x.includes(m))) return k; return null; };
    const parCat = (cat) => (/cotisation/i.test(cat) ? "cotisations" : /D211|D212|D214/.test(cat) ? "tva_accises" : /D29/.test(cat) ? "impots_entreprises" : /D91/.test(cat) ? "impots_capital" : "impots_menages");
    const an = imp.insee.annees.at(-1);
    const L = imp.insee.lignes.filter((l) => l.niv === 1 && (l.v[an] ?? 0) >= 1).sort((a, b) => b.v[an] - a.v[an]);
    $("titre-prel").textContent = `Chaque prélèvement : ce que rapporte 1 Md€ de hausse (montants ${an})`;
    $("prel").innerHTML = `<thead><tr><th style="text-align:left">Prélèvement</th><th>Perçu ${an}</th><th style="text-align:left">Famille</th><th>Recette nette pour 1 Md€</th></tr></thead><tbody>` +
      L.map((l) => { const k = classer(l.lib) ?? parCat(l.cat), f = R.familles[k], n = net(f); return `<tr><td style="text-align:left;white-space:normal;min-width:16em">${esc(l.lib.replace(/\s*\(\*+\)/, ""))}</td><td class="num">${nf(l.v[an], 1)} Md€</td><td style="text-align:left" class="hint">${esc(f.libelle)}</td><td class="num"><b>${nf(n[1], 2)} Md€</b> <span class="hint">(${nf(n[0], 2)} à ${nf(n[2], 2)})</span></td></tr>`; }).join("") + "</tbody>";

    // Dépenses par nature (comptes des administrations publiques)
    const M = apu.comptes.MIO_EUR, val = (k) => { const v = M[k]?.S13 ?? M[k]; const a = Object.keys(v ?? {}).sort().at(-1); return [v?.[a], a]; };
    const DEP = [["D62PAY", "Prestations sociales en espèces (retraites, allocations…)", "transferts"], ["D1PAY", "Rémunération des agents publics", "masse_salariale"], ["D632PAY", "Prestations en nature achetées (soins de ville, médicaments, aides au logement…)", "transferts"], ["P2", "Consommations intermédiaires (fonctionnement)", "fonctionnement"], ["P5", "Investissement public", "investissement"], ["D7PAY", "Autres transferts courants (dont contribution à l'UE, associations)", "fonctionnement"], ["D3PAY", "Subventions aux entreprises", "fonctionnement"], ["D9PAY", "Transferts en capital", "investissement"]];
    $("dep").innerHTML = `<thead><tr><th style="text-align:left">Dépense</th><th>Montant</th><th style="text-align:left">Famille</th><th>Gain net pour 1 Md€ d'économie</th></tr></thead><tbody>` +
      DEP.map(([k, lib, fk]) => { const [v, a] = val(k), f = R.familles[fk], n = net(f); return `<tr><td style="text-align:left;white-space:normal;min-width:16em">${esc(lib)}</td><td class="num">${v == null ? "–" : `${nf(v / 1000, 1)} Md€ (${a})`}</td><td style="text-align:left" class="hint">${esc(f.libelle)}</td><td class="num"><b>${nf(n[1], 2)} Md€</b> <span class="hint">(${nf(n[0], 2)} à ${nf(n[2], 2)})</span></td></tr>`; }).join("") + "</tbody>";

    $("risques").innerHTML = R.risques_juridiques.map((r) => `<li>${esc(r.raison)} <a href="${esc(r.source)}" rel="noopener" target="_blank">[source]</a></li>`).join("");
  }).catch(erreur);
})();
