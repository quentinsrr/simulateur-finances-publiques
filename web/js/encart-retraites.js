// Encadré « Les retraités en chiffres » (Eurostat), page Retraites et prestations sociales.
(() => {
  const { getJSON, nf } = globalThis.FinsimCommun;
  const box = document.getElementById("retraites");
  if (!box) return;
  getJSON("data/europe.json").then((eu) => {
    const V = eu.valeurs, fr = (k, a) => V[k]?.FR?.[a];
    const a = Object.keys(V.PENS_BEN?.FR ?? {}).sort().pop();
    if (!a) { box.hidden = true; return; }
    const dep = Object.keys(V).filter((k) => k.startsWith("PENS_EXP_")).reduce((t, k) => t + (fr(k, a) ?? 0), 0);
    const ben = fr("PENS_BEN", a), moy = (dep * 1e6) / ben;
    const aD = Object.keys(V.OLDDEP1?.FR ?? {}).sort().pop();
    const ea = (k, an) => V[k]?.EA20?.[an];
    const benEa = ea("PENS_BEN", a);
    const depEa = Object.keys(V).filter((k) => k.startsWith("PENS_EXP_")).reduce((t, k) => t + (ea(k, a) ?? 0), 0);
    box.querySelector(".kpis").innerHTML = [
      [`Bénéficiaires de pensions · ${a}`, `${nf(ben / 1e6, 1)} millions`, "vieillesse ou survie, chaque personne comptée une fois"],
      [`Pension moyenne · ${a}`, `${nf(moy / 12, 0)} € par mois`, `${nf(moy, 0)} € par an${benEa && depEa ? ` · zone euro : ${nf((depEa * 1e6) / benEa / 12, 0)} € par mois` : ""}`],
      [`Ratio de dépendance · ${aD}`, `${nf(fr("OLDDEP1", aD), 1)}`, `personnes de 65 ans et plus pour 100 de 15 à 64 ans (zone euro : ${nf(ea("OLDDEP1", aD) ?? NaN, 1)})`],
    ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");
  }).catch(() => { box.hidden = true; });
})();
