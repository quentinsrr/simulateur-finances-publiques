// Page « Programmes 2027 : maintenant ou demain » (chiffrage2027.fr, CC BY 4.0).
// Simulation statique : le déficit de 2026 reste constant à politique inchangée ; un programme
// le corrige de son solde 2032, monté en ligne droite de 2027 à 2032 ; la dette suit
// dette(t) = dette(t-1) / (1 + g) + déficit(t), g = croissance nominale du PIB.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { lineChart } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const G = 0.03, AN0 = 2026, AN1 = 2032;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sg = (x, d = 0) => (x >= 0 ? "+" : "−") + nf(Math.abs(x), d);
  const kpis = (el, k) => { el.innerHTML = k.map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join(""); };

  Promise.all([getJSON("data/programmes.json"), getJSON("data/programmes_avis.json").catch(() => null)]).then(([d, av]) => {
    const dep = d.depart, pt = d.pib_point_md;
    const def0 = dep.deficit_2026_prevision_pct_pib ?? dep.deficit_pct_pib, dette0 = dep.dette_pct_pib;
    const cands = d.candidats.filter((c) => c.statut === "grille");
    const aPart = d.candidats.filter((c) => c.statut === "liste à part");
    $("avert").innerHTML = `Chiffrage indépendant et non officiel (chiffrage2027.fr), données au ${esc(d.date)}. ${cands.length} candidats chiffrés${aPart.length ? ` ; sans chiffrage faute de programme : ${aPart.map((c) => esc(c.nom)).join(", ")}` : ""}.`;

    kpis($("kpis"), [
      ["Déficit public, maintenant", `${nf(def0, 1)} % du PIB`, `prévision 2026 ; ${nf(dep.deficit_pct_pib, 1)} % observé en 2025`],
      ["Dette publique", `${nf(dette0, 1)} % du PIB`, `${nf(dep.dette_mds / 1000, 2)} millier de Md€ (mi-2026)`],
      ["Charge de la dette", `${nf(dep.charge_dette_mds, 0)} Md€`, `${nf(dep.charge_dette_2027_mds, 0)} Md€ prévus en 2027`],
      ["Pour revenir à 3 % en 2032", `${nf((def0 - 3) * pt, 0)} Md€`, `d'effort par an en 2032 (1 point de PIB = ${nf(pt, 1)} Md€)`],
    ]);

    const def32 = (s) => def0 - s / pt;
    const solde = (c, l) => (l === "annonce" ? c.solde_annonce?.solde_md : l === "fragiles" ? c.solde_avec_fragiles : c.solde_verifie) ?? 0;
    const LECT = { annonce: "annoncé par le candidat", fragiles: "mesures détaillées, y compris juridiquement fragiles", verifie: "mesures détaillées et juridiquement solides" };
    const objectif = (c) => c.trajectoire.map((t) => `${t.comparateur === "<" ? "sous " : ""}${nf(t.deficit, 1)} % en ${t.annee}`).join(", ") || "–";
    const max = Math.max(...cands.flatMap((c) => [Math.abs(solde(c, "annonce")), Math.abs(solde(c, "verifie"))]), 1);
    const barre = (x, cls) => `<span style="display:inline-block;height:9px;width:${(Math.abs(x) / max) * 90}px;background:var(--${x >= 0 ? cls : "bad"});border-radius:2px;vertical-align:middle;${x < 0 ? "opacity:.8" : ""}"></span>`;
    $("table").innerHTML = `<thead><tr><th style="text-align:left">Candidat</th><th>Programme lu</th><th>Annoncé (Md€)</th><th>Détaillé (Md€)</th><th>Déficit 2032 annoncé</th><th>Déficit 2032 détaillé</th><th>Objectif déclaré</th></tr></thead><tbody>` +
      cands.map((c) => { const a = solde(c, "annonce"), v = solde(c, "verifie"); return `<tr><td style="text-align:left"><a href="?programme=${c.id}#titre-sim">${esc(c.nom)}</a> <span class="hint">${esc(c.formation)}</span></td><td class="num">${esc(c.programme_date ?? "")}</td>
        <td class="num">${barre(a, "c1")} ${sg(a)}</td><td class="num">${barre(v, "c2")} ${sg(v)}</td>
        <td class="num">${nf(def32(a), 1)} %</td><td class="num">${nf(def32(v), 1)} %</td><td class="num">${objectif(c)}</td></tr>`; }).join("") + "</tbody>";

    // Simulation pour un candidat
    const sel = $("cand");
    sel.innerHTML = cands.map((c) => `<option value="${c.id}">${esc(c.nom)}</option>`).join("");
    let voulu = new URLSearchParams(location.search).get("programme");
    try { voulu ??= localStorage.getItem("finsim.programme"); } catch { /* navigation privée */ }
    if (cands.some((c) => c.id === voulu)) sel.value = voulu;
    const annees = Array.from({ length: AN1 - AN0 + 1 }, (_, i) => AN0 + i);
    const trajet = (s) => { let dt = dette0; return annees.map((a, i) => { if (i) dt = dt / (1 + G) + (def0 - (s / pt) * (i / (AN1 - AN0))); return dt; }); };
    const montant = (m) => m.cout == null ? "non chiffré" : m.unite && m.unite !== "Md€" ? `${nf(m.cout, 0)} ${esc(m.unite)}`
      : m.cout > 0 ? `coût ${nf(m.cout, 1)} Md€` : m.cout < 0 ? `économie ou recette ${nf(-m.cout, 1)} Md€` : "0";

    function rendre() {
      const c = cands.find((x) => x.id === sel.value), l = $("lecture").value;
      try { localStorage.setItem("finsim.programme", c.id); } catch { /* navigation privée */ }
      const s = solde(c, l), dA = trajet(0), dC = trajet(s);
      $("titre-sim").textContent = `Simulation : maintenant ou avec le programme de ${c.nom}`;
      kpis($("kpis-sim"), [
        ["Déficit 2032, politique actuelle", `${nf(def0, 1)} %`, "du PIB, si rien ne change"],
        [`Déficit 2032, ${c.nom}`, `${nf(def32(s), 1)} %`, `${LECT[l]} : ${sg(s)} Md€ par an`],
        ["Dette 2032, politique actuelle", `${nf(dA.at(-1), 0)} %`, "du PIB"],
        [`Dette 2032, ${c.nom}`, `${nf(dC.at(-1), 0)} %`, `${sg(dC.at(-1) - dA.at(-1), 1)} point${Math.abs(dC.at(-1) - dA.at(-1)) >= 2 ? "s" : ""} par rapport à maintenant`],
      ]);
      lineChart($("dette"), {
        annees, zero: false, fmt: (x) => `${nf(x, 1)} %`, nReel: 1,
        series: [{ nom: "Politique actuelle", cls: "c3", valeurs: dA }, { nom: c.nom, cls: "c1", valeurs: dC }],
      });
      $("hyp-sim").textContent = `Dette publique en % du PIB. Hypothèses de ce site : déficit de ${nf(def0, 1)} % du PIB chaque année à politique inchangée ; effet du programme monté en ligne droite de 2027 à 2032 ; croissance nominale du PIB de ${nf(G * 100, 0)} % par an ; pas d'effet des mesures sur la croissance ni sur les taux. Ordre de grandeur, pas une prévision.`;
      const p = c.solde_annonce?.postes;
      $("hyp-sim").textContent += p ? ` Écart entre l'annoncé (${sg(c.solde_annonce.solde_md)} Md€) et la lecture la plus stricte (${sg(c.solde_verifie)} Md€) : ${Object.entries(p).filter(([, x]) => Math.abs(x) >= 0.5).map(([k, x]) => `${k} ${nf(x, 0)} Md€`).join(" ; ")}. Une économie sans levier précis n'est pas fausse pour autant : elle n'est simplement pas encore vérifiable.` : "";
      const parT = {};
      for (const m of c.mesures) (parT[m.theme] ??= []).push(m);
      $("titre-mesures").textContent = `Mesures phares : ${c.nom} (programme lu : ${c.programme_date ?? "date inconnue"})`;
      const avis = av?.avis?.[c.id] ?? [];
      $("mesures").innerHTML = `<h3>Avis extérieurs</h3>` + (avis.length ? `<ul class="hyp">${avis.map(([qui, quoi, url]) => `<li><b>${esc(qui)}</b> : ${esc(quoi)} <a href="${esc(url)}" rel="noopener" target="_blank" class="hint">[source]</a></li>`).join("")}</ul><p class="hint">${esc(av.source)}</p>` : `<p class="hint">Aucune évaluation extérieure trouvée à ce jour.</p>`) + (c.resume ? `<p>${esc(c.resume)}</p>` : "") + Object.entries(parT).map(([t, ms]) => `<h3>${esc(t)}</h3><ul class="hyp">${ms.map((m) => `<li>${esc(m.intitule)} : <b>${montant(m)}</b>${m.horizon ? ` <span class="hint">(${esc(m.horizon)})</span>` : ""}${m.origine && m.origine !== "candidat" && m.cout != null ? ` <span class="hint">chiffrage : ${esc(m.origine)}</span>` : ""}${m.sources.map((u, i) => ` <a href="${esc(u)}" rel="noopener" target="_blank" class="hint">[${i + 1}]</a>`).join("")}</li>`).join("")}</ul>`).join("");
    }
    sel.addEventListener("change", rendre);
    $("lecture").addEventListener("change", rendre);
    addEventListener("resize", rendre);
    rendre();
  }).catch(erreur);
})();
