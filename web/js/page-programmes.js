// Page « Programmes 2027 : maintenant ou demain » (chiffrage2027.fr, CC BY 4.0).
// Simulation statique : le déficit de 2026 reste constant à politique inchangée ; un programme
// le corrige de son solde 2032, monté en ligne droite de 2027 à 2032 ; la dette suit
// dette(t) = dette(t-1) / (1 + g) + déficit(t), g = croissance nominale du PIB.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { eventail, scenario, NOMMES } = globalThis.FinsimEventail;
  const $ = (id) => document.getElementById(id);
  const G = 0.03, AN0 = 2026, AN1 = 2032;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sg = (x, d = 0) => (x >= 0 ? "+" : "−") + nf(Math.abs(x), d);
  const kpis = (el, k) => { el.innerHTML = k.map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join(""); };

  Promise.all([getJSON("data/programmes.json"), getJSON("data/programmes_estimations.json").catch(() => null), getJSON("data/apu.json").catch(() => null), getJSON("data/programmes_chiffrage.json").catch(() => null)]).then(([d, est, apu, ch]) => {
    const dep = d.depart, pt = d.pib_point_md;
    const def0 = dep.deficit_2026_prevision_pct_pib ?? dep.deficit_pct_pib, dette0 = dep.dette_pct_pib;
    const cands = d.candidats.filter((c) => c.statut === "grille");
    const aPart = d.candidats.filter((c) => c.statut === "liste à part");
    $("avert").innerHTML = `Chiffrage indépendant et non officiel (chiffrage2027.fr), données au ${esc(d.date)}. ${cands.length} candidats chiffrés${aPart.length ? ` ; sans chiffrage faute de programme : ${aPart.map((c) => esc(c.nom)).join(", ")}` : ""}.`;

    kpis($("kpis"), [
      ["Déficit public, maintenant", `${nf(def0, 1)} % du PIB`, `prévision 2026 ; ${nf(dep.deficit_pct_pib, 1)} % observé en 2025`],
      ["Dette publique", `${nf(dette0, 1)} % du PIB`, `${nf(dep.dette_mds, 0)} Md€ (mi-2026)`],
      ["Charge de la dette de l'État", `${nf(dep.charge_dette_mds, 0)} Md€`, `${nf(dep.charge_dette_2027_mds, 0)} Md€ prévus en 2027 (budget de l'État)`],
      ["Pour revenir à 3 % en 2032", `${nf((def0 - 3) * pt, 0)} Md€`, `d'effort par an en 2032 (1 point de PIB = ${nf(pt, 1)} Md€)`],
    ]);

    const def32 = (s) => def0 - s / pt;
    const lecture = (c, l) => est?.lignes.find((x) => x.candidat === c.id && x.lecture === l)?.montant;
    const notre = (c) => ch?.candidats.find((x) => x.id === c.id);
    const solde = (c, l) => (l === "notre" ? notre(c)?.centre : l === "annonce" ? c.solde_annonce?.solde_md : l === "fragiles" ? c.solde_avec_fragiles : l === "large" ? lecture(c, "large") : c.solde_verifie) ?? 0;
    const LECT = { notre: "notre chiffrage (centre)", annonce: "annoncé par le candidat", large: "si les économies non détaillées sont obtenues", fragiles: "mesures détaillées, y compris juridiquement fragiles", verifie: "mesures détaillées et juridiquement solides" };
    const objectif = (c) => c.trajectoire.map((t) => `${t.comparateur === "<" ? "sous " : ""}${nf(t.deficit, 1)} % en ${t.annee}`).join(", ") || "–";
    const max = Math.max(...cands.flatMap((c) => [Math.abs(solde(c, "annonce")), Math.abs(solde(c, "verifie"))]), 1);
    const barre = (x, cls) => `<span style="display:inline-block;height:9px;width:${(Math.abs(x) / max) * 90}px;background:var(--${x >= 0 ? cls : "bad"});border-radius:2px;vertical-align:middle;${x < 0 ? "opacity:.8" : ""}"></span>`;
    $("table").innerHTML = `<thead><tr><th style="text-align:left">Candidat</th><th>Programme lu</th><th>Annoncé (Md€)</th><th>Estimations indépendantes (Md€)</th><th>Déficit 2032 annoncé</th><th>Déficit 2032 selon les estimations</th><th>Objectif déclaré</th></tr></thead><tbody>` +
      cands.map((c) => { const a = solde(c, "annonce"), v = solde(c, "verifie"), f = est?.fourchettes[c.id]; return `<tr><td style="text-align:left"><a href="?programme=${c.id}#titre-sim">${esc(c.nom)}</a> <span class="hint">${esc(c.formation)}</span></td><td class="num">${esc(c.programme_date ?? "")}</td>
        <td class="num">${barre(a, "c1")} ${sg(a)}</td><td class="num">${f ? `${sg(f.min)} à ${sg(f.max)}<br><span class="hint">${f.auteurs.map(esc).join(", ")}</span>` : `${barre(v, "c2")} ${sg(v)}`}</td>
        <td class="num">${nf(def32(a), 1)} %</td><td class="num">${f ? `${nf(def32(f.max), 1)} à ${nf(def32(f.min), 1)} %` : `${nf(def32(v), 1)} %`}</td><td class="num">${objectif(c)}</td></tr>`; }).join("") + "</tbody>";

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
      $("hyp-sim").textContent = `Calcul statique de ce site : déficit de ${nf(def0, 1)} % du PIB chaque année à politique inchangée ; effet du programme monté en ligne droite de 2027 à 2032 ; croissance nominale du PIB de ${nf(G * 100, 0)} % par an ; pas d'effet des mesures sur la croissance ni sur les taux. Ordre de grandeur, pas une prévision.`;
      dessinerEventail(c);
      const p = c.solde_annonce?.postes;
      $("hyp-sim").textContent += p ? ` Écart entre l'annoncé (${sg(c.solde_annonce.solde_md)} Md€) et la lecture la plus stricte (${sg(c.solde_verifie)} Md€) : ${Object.entries(p).filter(([, x]) => Math.abs(x) >= 0.5).map(([k, x]) => `${k} ${nf(x, 0)} Md€`).join(" ; ")}. Une économie sans levier précis n'est pas fausse pour autant : elle n'est simplement pas encore vérifiable.` : "";
      const parT = {};
      for (const m of c.mesures) (parT[m.theme] ??= []).push(m);
      $("titre-mesures").textContent = `Mesures phares : ${c.nom} (programme lu : ${c.programme_date ?? "date inconnue"})`;
      dessinerBase(c.id);
      $("mesures").innerHTML = (c.resume ? `<p>${esc(c.resume)}</p>` : "") + Object.entries(parT).map(([t, ms]) => `<h3>${esc(t)}</h3><ul class="hyp">${ms.map((m) => `<li>${esc(m.intitule)} : <b>${montant(m)}</b>${m.horizon ? ` <span class="hint">(${esc(m.horizon)})</span>` : ""}${m.origine && m.origine !== "candidat" && m.cout != null ? ` <span class="hint">chiffrage : ${esc(m.origine)}</span>` : ""}${m.sources.map((u, i) => ` <a href="${esc(u)}" rel="noopener" target="_blank" class="hint">[${i + 1}]</a>`).join("")}</li>`).join("")}</ul>`).join("");
    }
    // Éventail : moteur de la page « Simuler la dette », départ 2026 repris de chiffrage2027.fr
    // Intérêts de toutes les administrations publiques (Insee, D41 versés), pas la charge
    // budgétaire de l'État : le taux apparent est celui de la dernière année connue
    const pib = pt * 100;
    const ans = apu ? Object.keys(apu.comptes.MIO_EUR.D41PAY.S13 ?? apu.comptes.MIO_EUR.D41PAY).sort() : [];
    const d41 = apu?.comptes.MIO_EUR.D41PAY.S13 ?? apu?.comptes.MIO_EUR.D41PAY, stock = apu?.dette.S13.MIO_EUR;
    const anRef = ans.filter((a) => stock?.[a]).at(-1);
    const tauxApparent = anRef ? (d41[anRef] / stock[anRef]) * 100 : (dep.charge_dette_mds / dep.dette_mds) * 100;
    const depart = { annee: AN0, dette: dette0, pib, tauxApparent, deficitPrimaire: def0 - (tauxApparent * dette0) / 100 };
    const NOMS = { favorable: "Scénario favorable", central: "Scénario central", defavorable: "Scénario défavorable" };
    const DESC = (h) => `${nf(h.realisation * 100, 0)} % des économies annoncées obtenues, multiplicateur ${nf(h.multiplicateur, 1)}, croissance réelle ${nf(h.croissance, 1)} %, taux à 10 ans ${nf(h.tauxMarche, 1)} %`;
    const COUL = { favorable: "var(--good, #2e7d32)", central: "var(--series-sc)", defavorable: "var(--bad)" };
    const NS = "http://www.w3.org/2000/svg";
    const mk = (n, a, parent) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); parent?.append(e); return e; };

    function dessinerEventail(c) {
      const cle = $("var-eventail").value, unite = (x) => `${nf(x, 1)} %`;
      const n = $("lecture").value === "notre" ? notre(c) : null;
      const soldes = n ? { strict: n.bas, centre: n.centre, annonce: n.haut } : { strict: c.solde_verifie ?? 0, annonce: c.solde_annonce?.solde_md ?? 0 };
      const P = eventail({ depart, soldes }, cle), A = eventail({ depart }, cle);
      // Un programme qui creuse le déficit gagne à un multiplicateur fort : on inverse alors les bornes
      const creuse = (soldes.strict + soldes.annonce) / 2 < 0;
      const hyp = Object.fromEntries(Object.entries(NOMMES).map(([k, h]) => [k, creuse && k !== "central" ? { ...h, multiplicateur: 1.3 - h.multiplicateur } : h]));
      const lignes = Object.fromEntries(Object.entries(hyp).map(([k, h]) => [k, scenario({ depart, soldes }, h).map((l) => l[cle])]));
      const annees = [AN0, ...P.annees], v0 = cle === "dette" ? dette0 : def0;
      const avec0 = (xs) => [v0, ...xs];
      const box = $("eventail"); box.querySelector("svg")?.remove();
      const W = box.clientWidth || 700, H = 340, m = { t: 14, r: W < 560 ? 120 : 160, b: 28, l: 48 };
      const tout = [P.p10, P.p90, A.p10, A.p90, ...Object.values(lignes)].flat().concat(v0);
      let lo = Math.min(...tout), hi = Math.max(...tout); const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
      const x = (i) => m.l + (i * (W - m.l - m.r)) / (annees.length - 1), y = (v) => m.t + ((hi - v) * (H - m.t - m.b)) / (hi - lo);
      const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": `Éventail ${cle} ${c.nom} : en ${annees.at(-1)}, entre ${unite(P.p10.at(-1))} et ${unite(P.p90.at(-1))}, médiane ${unite(P.p50.at(-1))}` });
      box.prepend(svg);
      const pas = (hi - lo) > 30 ? 10 : (hi - lo) > 12 ? 5 : (hi - lo) > 5 ? 2 : 1;
      for (let t = Math.ceil(lo / pas) * pas; t <= hi; t += pas) {
        mk("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: "grid" }, svg);
        mk("text", { x: m.l - 6, y: y(t) + 4, class: "tick", "text-anchor": "end" }, svg).textContent = `${t} %`;
      }
      annees.forEach((a, i) => { if (i % 2 === 0 || i === annees.length - 1) mk("text", { x: x(i), y: H - 8, class: "tick", "text-anchor": "middle" }, svg).textContent = a; });
      const bande = (bas, haut, fill, op) => mk("path", { d: `M${avec0(haut).map((v, i) => `${x(i)},${y(v)}`).join("L")}L${avec0(bas).map((v, i) => `${x(i)},${y(v)}`).reverse().join("L")}Z`, fill, "fill-opacity": op, stroke: "none" }, svg);
      const ligne = (xs, stroke, dash = "", w = 2) => mk("path", { d: `M${avec0(xs).map((v, i) => `${x(i)},${y(v)}`).join("L")}`, fill: "none", stroke, "stroke-width": w, "stroke-dasharray": dash }, svg);
      bande(A.p10, A.p90, "var(--text-secondary, #888)", 0.12);
      ligne(A.p50, "var(--text-secondary, #888)", "5 4");
      bande(P.p10, P.p90, "var(--series-sc)", 0.16);
      bande(P.p25, P.p75, "var(--series-sc)", 0.3);
      for (const [k, xs] of Object.entries(lignes)) ligne(xs, COUL[k], k === "central" ? "" : "2 3", k === "central" ? 2.5 : 1.8);
      // étiquettes à droite, décalées si elles se chevauchent
      const etiq = [["Politique actuelle", A.p50.at(-1), "var(--text-secondary, #888)"], ...Object.entries(lignes).map(([k, xs]) => [NOMS[k].replace("Scénario ", ""), xs.at(-1), COUL[k]])].sort((p, q) => q[1] - p[1]);
      let dernier = -Infinity;
      for (const [t, v, col] of etiq) { let yy = Math.max(y(v) + 4, dernier + 13); dernier = yy; mk("text", { x: W - m.r + 6, y: yy, class: "tick", fill: col, style: `fill:${col}` }, svg).textContent = `${t} ${unite(v)}`; }
      // survol : une colonne par année
      annees.forEach((a, i) => {
        if (!i) return;
        const r = mk("rect", { x: x(i) - (W - m.l - m.r) / (annees.length - 1) / 2, y: m.t, width: (W - m.l - m.r) / (annees.length - 1), height: H - m.t - m.b, fill: "transparent" }, svg);
        mk("title", {}, r).textContent = `${a} — ${c.nom} : médiane ${unite(P.p50[i - 1])}, 80 % des scénarios entre ${unite(P.p10[i - 1])} et ${unite(P.p90[i - 1])} ; favorable ${unite(lignes.favorable[i - 1])}, central ${unite(lignes.central[i - 1])}, défavorable ${unite(lignes.defavorable[i - 1])} ; politique actuelle ${unite(A.p50[i - 1])}`;
      });
      box.__donnees = { entetes: ["Année", "P10", "P25", "Médiane", "P75", "P90", "Favorable", "Central", "Défavorable", "Politique actuelle (médiane)"], lignes: P.annees.map((a, i) => [a, P.p10[i], P.p25[i], P.p50[i], P.p75[i], P.p90[i], lignes.favorable[i], lignes.central[i], lignes.defavorable[i], A.p50[i]]) };
      $("legende-eventail").innerHTML = `<span><i class="key" style="background:var(--series-sc);opacity:.45"></i> ${esc(c.nom)} : 50 % et 80 % des scénarios</span> <span><i class="key" style="background:var(--text-secondary,#888);opacity:.35"></i> Politique actuelle</span>`;
      const fin = annees.at(-1), lib = cle === "dette" ? "Dette" : "Déficit";
      kpis($("kpis-eventail"), [
        [`${lib} ${fin}, politique actuelle`, unite(A.p50.at(-1)), `80 % des scénarios entre ${unite(A.p10.at(-1))} et ${unite(A.p90.at(-1))}`],
        [`${lib} ${fin}, ${c.nom} (médiane)`, unite(P.p50.at(-1)), `80 % des scénarios entre ${unite(P.p10.at(-1))} et ${unite(P.p90.at(-1))}`],
        ["Scénario favorable", unite(lignes.favorable.at(-1)), `en ${fin}`],
        ["Scénario défavorable", unite(lignes.defavorable.at(-1)), `en ${fin}`],
      ]);
      $("nommes").innerHTML = Object.entries(hyp).map(([k, h]) => `<li><b style="color:${COUL[k]}">${NOMS[k]}</b> : ${DESC(h)}.</li>`).join("");
      $("titre-eventail").textContent = `Dans la durée : l'éventail des possibles jusqu'en ${fin}, ${c.nom}`;
    }
    // Base des estimations : toutes les lignes sourcées, filtrées par candidat
    const TYPES = { candidat: "candidat", institut: "groupe de réflexion", expert: "expert", suivi_independant: "suivi indépendant", presse: "presse" };
    const val = (x) => x.montant != null ? `${sg(x.montant, 1)}${x.min != null ? ` <span class="hint">(${sg(x.min, 1)} à ${sg(x.max, 1)})</span>` : ""}` : x.min != null && x.max != null ? `${sg(x.min, 1)} à ${sg(x.max, 1)}` : x.max != null ? `au plus ${sg(x.max, 1)}` : `au moins ${sg(x.min, 1)}`;
    function dessinerBase(cid) {
      const xs = (est?.lignes ?? []).filter((x) => x.candidat === cid).sort((p, q) => (p.objet === q.objet ? p.mesure.localeCompare(q.mesure, "fr") : p.objet === "solde" ? -1 : 1));
      $("titre-base").textContent = `Base des estimations : ${cands.find((x) => x.id === cid)?.nom ?? ""} (${xs.length} lignes)`;
      $("base").innerHTML = `<thead><tr><th style="text-align:left">Objet</th><th>Md€ par an</th><th style="text-align:left">Horizon</th><th style="text-align:left">Auteur</th><th style="text-align:left">Type</th><th>Lu à la source</th><th style="text-align:left">Date</th></tr></thead><tbody>` +
        xs.map((x) => `<tr><td style="text-align:left">${x.objet === "solde" ? "<b>Programme</b> : " : ""}${esc(x.mesure)}${x.note ? `<br><span class="hint">${esc(x.note)}</span>` : ""}</td><td class="num">${val(x)}</td><td style="text-align:left">${esc(x.horizon ?? "")}</td><td style="text-align:left"><a href="${esc(x.url)}" rel="noopener" target="_blank">${esc(x.auteur)}</a></td><td style="text-align:left">${TYPES[x.auteur_type] ?? ""}</td><td class="num">${x.verifie ? "oui" : "non"}</td><td style="text-align:left">${esc(x.date ?? "")}</td></tr>`).join("") + "</tbody>";
    }

    $("var-eventail").addEventListener("change", () => dessinerEventail(cands.find((x) => x.id === sel.value)));

    sel.addEventListener("change", rendre);
    $("lecture").addEventListener("change", rendre);
    if (ch) notreChiffrage(ch);
    addEventListener("resize", rendre);
    rendre();
  }).catch(erreur);

  // Notre chiffrage (data/programmes_chiffrage.json) : tableau par candidat et détail des lignes
  function notreChiffrage(ch) {
    const sg = (v) => (v == null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf(Math.abs(v), 1)}`);
    const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (k) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[k]);
    const METH = { fiche: "recalculée", "regle:non_documentee": "sans levier décrit", "regle:choix_de_depense": "enveloppe du candidat", "regle:non_verifiee": "montant du candidat, décote de prudence", "regle:nulle": "nulle en 2032" };
    const lib = (m) => { const [base, frag] = m.split("+"); return (METH[base.startsWith("fiche:") ? "fiche" : base] ?? base) + (frag ? ", juridiquement fragile" : ""); };
    const fiches = Object.fromEntries(ch.fiches.map((f) => [f.id, f]));
    const cands = ch.candidats.slice().sort((a, b) => b.centre - a.centre);
    const el = document.getElementById("notre");
    el.innerHTML = `<thead><tr><th style="text-align:left">Candidat</th><th>Annoncé</th><th>chiffrage2027</th><th>Notre centre</th><th>Notre fourchette</th><th>Part recalculée</th><th>Lignes non chiffrées</th></tr></thead><tbody>` +
      cands.map((c) => `<tr data-c="${c.id}" style="cursor:pointer"><td style="text-align:left">▸ ${esc(c.nom)}</td><td class="num">${sg(c.annonce)}</td><td class="num">${sg(c.chiffrage2027)}</td><td class="num"><b>${sg(c.centre)}</b></td><td class="num">${sg(c.bas)} à ${sg(c.haut)}</td><td class="num">${nf(c.part_rechiffree * 100, 0)} %</td><td class="num">${c.non_chiffrees.length || ""}</td></tr>`).join("") + "</tbody>";
    const detail = (id) => {
      const c = ch.candidats.find((x) => x.id === id);
      const lignes = c.lignes.filter((x) => x.bas || x.haut || x.annonce);
      document.getElementById("notre-detail").innerHTML = `<h3>${esc(c.nom)} : ${lignes.length} lignes comptées, en Md€ par an en 2032</h3>
        <div class="table-wrap" style="max-height:560px"><table><thead><tr><th style="text-align:left">Ligne</th><th>Annoncé</th><th>Notre centre</th><th>Fourchette</th><th style="text-align:left">Traitement</th></tr></thead><tbody>` +
        lignes.map((x) => { const f = x.methode.startsWith("fiche:") ? fiches[x.methode.slice(6).split("+")[0]] : null;
          const calc = f ? `<details><summary>${lib(x.methode)}</summary><ul class="hint">${f.termes.map((t, i) => `${f.termes.length > 1 ? `<li>Terme ${i + 1}, produit de :</li>` : ""}${t.map((k) => { const v = (x) => nf(x, Number.isInteger(x) ? 0 : x < 0.01 ? 7 : 3); return `<li style="white-space:normal">${esc(k.nom)} : ${k.min === k.max ? v(k.min) : `${v(k.min)} à ${v(k.max)}`}${k.verifie ? "" : " (hypothèse à vérifier)"}</li>`; }).join("")}`).join("")}</ul></details>` : lib(x.methode);
          return `<tr><td style="text-align:left;white-space:normal;min-width:18em">${esc(x.libelle.length > 140 ? `${x.libelle.slice(0, 139)}…` : x.libelle)}</td><td class="num">${sg(x.annonce)}</td><td class="num">${sg(x.centre)}</td><td class="num">${sg(x.bas)} à ${sg(x.haut)}</td><td style="text-align:left">${calc}</td></tr>`; }).join("") + "</tbody></table></div>" +
        (c.non_chiffrees.length ? `<p class="hint"><b>Hors total, ni chiffrées par le candidat ni encore par nous :</b> ${c.non_chiffrees.map((x) => `${esc(x.libelle)} (${x.sens === "améliore" ? "économie ou recette" : "coût"})`).join(" ; ")}. Notre total est donc incomplet ${c.non_chiffrees.some((x) => x.sens !== "améliore") ? "et sans doute trop favorable" : ""}.</p>` : "");
    };
    el.querySelectorAll("tr[data-c]").forEach((tr) => tr.addEventListener("click", () => detail(tr.dataset.c)));
  }
})();
