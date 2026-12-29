// Page « Inflation du quotidien », section facture d'électricité : tarif bleu option Base (CRE),
// facture annuelle TTC pour la puissance et la consommation choisies, mois par mois.
// Données : data/electricite.json (périodes de validité, abonnement annuel et prix du kWh TTC).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const eur = (v) => `${nf(v, 0)} €`;
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const libMois = (m) => `${MOIS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;

  getJSON("data/electricite.json").then((E) => {
    const P = E.periodes;
    const kvas = Object.keys(P.at(-1).tarifs).map(Number).sort((a, b) => a - b);
    $("e-kva").innerHTML = kvas.map((k) => `<option value="${k}"${k === 6 ? " selected" : ""}>${k} kVA</option>`).join("");
    // un point par mois, du premier tarif au mois en cours
    const mois = [];
    for (let d = new Date(`${P[0].debut.slice(0, 7)}-01`), fin = new Date(); d <= fin; d.setMonth(d.getMonth() + 1)) mois.push(d.toISOString().slice(0, 7));
    const tarif = (m, k) => { let t = null; for (const p of P) if (p.debut.slice(0, 7) <= m && p.tarifs[k]) t = p.tarifs[k]; return t; };

    function rendre() {
      const k = $("e-kva").value, conso = Math.max(0, +$("e-conso").value || 0);
      const facture = (m) => { const t = tarif(m, k); return t ? t[0] + t[1] * conso : null; };
      const v = mois.map(facture), i0 = v.findIndex((x) => x != null), d = v.at(-1);
      const tA = tarif(mois.at(-1), k), t21 = tarif("2021-01", k);
      $("e-kpis").innerHTML = [
        ["Facture annuelle", eur(d), `${k} kVA, ${nf(conso, 0)} kWh par an, ${libMois(mois.at(-1))}`],
        ["Depuis " + libMois(mois[i0]), `${d > v[i0] ? "+" : ""}${nf((d / v[i0] - 1) * 100, 0)} %`, `${eur(v[i0])} alors`],
        ["Depuis janvier 2021", t21 ? `${d > facture("2021-01") ? "+" : ""}${nf((d / facture("2021-01") - 1) * 100, 0)} %` : "–", t21 ? `${eur(facture("2021-01"))} alors` : ""],
        ["Prix du kWh", `${nf(tA[1] * 100, 2)} c€`, `abonnement ${eur(tA[0])} par an`],
      ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");
      lineChart($("e-graphe"), { annees: mois, fmt: eur, zero: false, height: 260, series: [{ nom: "Facture annuelle TTC", cls: "c1", valeurs: v }] });
    }
    $("e-kva").addEventListener("change", rendre);
    $("e-conso").addEventListener("input", rendre);
    rendre();
  }).catch(erreur);
})();
