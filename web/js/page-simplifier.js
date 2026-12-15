// Page « Simplifier et couper » : les chiffres de la note sont calculés à partir de data/impots.json.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const euros = (v) => v == null ? "–" : Math.abs(v) >= 1e9 ? `${nf(v / 1e9, 1)} Md€` : Math.abs(v) >= 1e6 ? `${nf(v / 1e6, 1)} M€` : `${nf(v / 1e3, 0)} k€`;
  const somme = (xs) => xs.reduce((s, x) => s + (x ?? 0), 0);
  const kpi = ([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`;

  getJSON("data/impots.json").then((d) => {
    const ins = d.insee, der = ins.annees[ins.annees.length - 1];
    const aff = d.affectees, an = aff.annee;
    const taxes = aff.taxes.filter((t) => t.m[an] > 0);
    const micro = taxes.filter((t) => t.m[an] < 10e6).sort((a, b) => a.m[an] - b.m[an]);
    const petites = taxes.filter((t) => t.m[an] < 50e6);
    const ni = d.niches, anN = ni.annee - 2;
    const chiffrees = ni.niches.filter((n) => n.m[anN] > 0).sort((a, b) => b.m[anN] - a.m[anN]);
    const coutNiches = somme(chiffrees.map((n) => n.m[anN]));
    const top10 = chiffrees.slice(0, 10);
    const halo = (d.hors_po ?? []).slice().sort((a, b) => b.montant - a.montant);
    const quasi = halo.filter((h) => h.nature === "quasi_prelevement");
    const recettesEtat = ins.lignes.find((l) => l.lib.startsWith("Impôt sur le revenu"))?.v[der];

    $("kpis").innerHTML = [
      [`Prélèvements obligatoires · ${der}`, `${nf(ins.po[der], 0)} Md€`, "impôts et cotisations sociales, au sens de l'Insee"],
      [`Taxes affectées de moins de 10 M€ · ${an}`, nf(micro.length, 0), `${euros(somme(micro.map((t) => t.m[an])))} à elles toutes`],
      [`Niches fiscales chiffrées · ${anN}`, euros(coutNiches), `${nf(chiffrees.length, 0)} niches ; ${nf(ni.niches.length - chiffrees.length, 0)} sans chiffrage`],
      ["Quasi-prélèvements hors statistiques", euros(somme(quasi.map((h) => h.montant))), `${quasi.length} obligations légales payées hors du budget`],
    ].map(kpi).join("");

    $("constat").innerHTML = [
      `La France prélève <b>${nf(ins.po[der], 0)} Md€</b> par an en impôts et cotisations (${der}). L'index de ce site recense <b>${nf(ins.lignes.filter((l) => l.niv === 1).length + aff.taxes.length + halo.length + ni.niches.length, 0)}</b> lignes : grands impôts, taxes affectées, prélèvements hors statistiques et niches. Aucun citoyen, et peu de parlementaires, ne peuvent les connaître toutes : c'est en soi un problème démocratique.`,
      `<b>${nf(petites.length, 0)} taxes affectées sur ${nf(taxes.length, 0)}</b> rapportent moins de 50 M€ chacune, soit ${euros(somme(petites.map((t) => t.m[an])))} au total : ${nf((somme(petites.map((t) => t.m[an])) / (ins.po[der] * 1e9)) * 100, 2)} % des prélèvements obligatoires pour une large part de la complexité.`,
      `Les niches fiscales chiffrées coûtent <b>${euros(coutNiches)}</b> (${anN}) : de quoi baisser fortement les taux si on les supprimait, mais les dix plus chères en représentent à elles seules ${nf((somme(top10.map((n) => n.m[anN])) / coutNiches) * 100, 0)} %. L'essentiel de l'enjeu tient en quelques décisions politiques lourdes, pas dans les centaines de petites niches.`,
      `Hors des statistiques officielles, des obligations légales font payer aux ménages et aux entreprises environ <b>${euros(somme(quasi.map((h) => h.montant)))}</b> par an (certificats d'économies d'énergie, éco-contributions, surprime catastrophes naturelles, copie privée…), sans vote budgétaire annuel.`,
    ].map((x) => `<li>${x}</li>`).join("");

    $("micro-intro").innerHTML = `${nf(micro.length, 0)} taxes affectées rapportent moins de 10 M€ par an (prévisions ${an}) ; les voici, de la plus petite à la plus grande. Le principe : une taxe dont le produit ne justifie pas l'existence doit disparaître, ou se fondre dans un impôt existant.`;
    $("micro").innerHTML = `<thead><tr><th>Taxe</th><th>Bénéficiaire</th><th>${an}</th></tr></thead><tbody>` +
      micro.map((t) => `<tr><th scope="row">${esc(t.lib)}</th><td>${esc(t.benef.map((b) => b.nom).filter(Boolean).join(", "))}</td><td>${euros(t.m[an])}</td></tr>`).join("") + "</tbody>";

    const grandes = taxes.filter((t) => t.m[an] >= 1e9);
    $("affectees-intro").innerHTML = `${nf(taxes.length, 0)} taxes sont versées directement à un organisme plutôt qu'au budget général, pour ${euros(somme(taxes.map((t) => t.m[an])))} en ${an}. Mais ${grandes.length} d'entre elles (fractions de CSG, de TVA, de taxe sur les salaires…) font ${nf((somme(grandes.map((t) => t.m[an])) / somme(taxes.map((t) => t.m[an]))) * 100, 0)} % du total : ce sont des circuits de financement de la Sécurité sociale et des collectivités, pas des taxes à supprimer.`;

    $("niches-intro").innerHTML = `${nf(ni.niches.length, 0)} dépenses fiscales sont recensées dans le budget ${ni.annee}. Les dix plus coûteuses (${anN}) :`;
    $("niches").innerHTML = `<thead><tr><th>Niche</th><th>Impôt concerné</th><th>Coût ${anN}</th></tr></thead><tbody>` +
      top10.map((n) => `<tr><th scope="row">${esc(n.lib)}</th><td>${esc(n.impot)}</td><td>${euros(n.m[anN])}</td></tr>`).join("") + "</tbody>";

    $("halo-intro").innerHTML = `Ces prélèvements n'entrent pas dans les ${nf(ins.po[der], 0)} Md€ officiels. Les quasi-prélèvements sont des obligations de payer ; les redevances sont le prix de services en monopole ; les amendes sanctionnent. Années et fiabilité varient : voir les sources.`;
    const NAT = { quasi_prelevement: "Quasi-prélèvement", redevance: "Redevance", sanction: "Sanction" };
    $("halo").innerHTML = "<thead><tr><th>Prélèvement</th><th>Nature</th><th>Perçu par</th><th>Montant</th></tr></thead><tbody>" +
      halo.map((h) => `<tr><th scope="row"><a href="${esc(h.url)}" rel="noopener">${esc(h.nom)}</a></th><td>${NAT[h.nature]}</td><td>${esc(h.collecteur)}</td><td>${euros(h.montant)} <small>(${h.annee})</small></td></tr>`).join("") + "</tbody>";

    $("regle").innerHTML = [
      `Supprimer des recettes sans réduire la dépense, c'est seulement reporter l'impôt sur les générations suivantes, par la dette (voir <a href="dette.html">Dette et déficits</a>). Pour un libertarien, la dette n'est pas une baisse d'impôt mais un impôt différé, sans le consentement de ceux qui le paieront.`,
      `Les ordres de grandeur commandent : toutes les micro-taxes réunies pèsent moins qu'une seule ligne de dépense importante. L'impôt sur le revenu rapporte ${recettesEtat ? `${nf(recettesEtat, 0)} Md€` : "une centaine de milliards"} ; les retraites et la santé, elles, coûtent des centaines de milliards (voir <a href="argent.html">Où va l'argent ?</a>). La simplification fiscale rend le système lisible ; seule la réduction de la dépense rend la baisse des prélèvements durable.`,
      `Chaque coupe a des perdants identifiables et des gagnants dispersés : il faut publier, pour chaque mesure, qui perd combien, et ce que gagne le contribuable moyen. Une réforme dont on cache le coût est défaite au premier cas médiatisé.`,
    ].map((x) => `<li>${x}</li>`).join("");
  }).catch(erreur);
})();
