// Page « Programmes 2027 : projection poste par poste ».
// Chaque mesure chiffrée par ce site (programmes_chiffrage.json, étage « net » : après réactions
// des comportements et effet sur l'activité) est rattachée à un poste des comptes publics
// (fonction GF de la dépense ou code D du prélèvement). Les postes partent des comptes 2024
// (Eurostat), en % du PIB. Trajectoire : déficit de 2026 constant à politique inchangée ; effet
// du programme monté en ligne droite de 2027 à 2032 ; intérêts sur la dette en plus ou en moins
// au taux de l'OAT 10 ans ; dette(t) = dette(t-1) / (1 + g) + déficit(t).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const $ = (id) => document.getElementById(id);
  const G = 0.03, AN0 = 2026, AN1 = 2032, BASE = 2024;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sg = (x, d = 0) => (x >= 0 ? "+" : "−") + nf(Math.abs(x), d);

  const DEPENSES = [
    ["GF01", "Administration, emploi public, aide au développement"],
    ["GF02", "Défense"], ["GF03", "Justice, police, sécurité"],
    ["GF04", "Économie, transports, aides aux entreprises"], ["GF05", "Environnement"],
    ["GF06", "Logement et équipements collectifs"], ["GF07", "Santé"],
    ["GF08", "Culture, sport, loisirs"], ["GF09", "Éducation, recherche"],
    ["GF10", "Protection sociale (retraites, chômage, famille, minima)"],
  ];
  const RECETTES = [
    ["D51A", "Impôt sur le revenu et CSG"], ["D51B", "Impôt sur les sociétés"],
    ["D211", "TVA"], ["D214", "Accises et taxes sur les produits (carburants, énergie…)"],
    ["D29", "Impôts de production et taxes foncières"], ["D59", "Autres impôts courants (fortune, IFI…)"],
    ["D91", "Droits de succession et de donation"], ["D61", "Cotisations sociales"],
  ];

  Promise.all([getJSON("data/programmes.json"), getJSON("data/programmes_chiffrage.json"), getJSON("data/apu.json"), getJSON("data/macro.json")]).then(([d, ch, apu, macro]) => {
    const pib = (a) => macro.pib[a] / 1e9;
    const anP = Math.max(...Object.keys(macro.pib).map(Number));
    const pibAn = (a) => a <= anP ? pib(a) : pib(anP) * (1 + G) ** (a - anP);
    const dep = d.depart, def0 = dep.deficit_2026_prevision_pct_pib ?? dep.deficit_pct_pib, dette0 = dep.dette_pct_pib;
    const taux = (dep.taux_oat10 ?? 3.5) / 100;
    // part de chaque poste dans le PIB de 2024
    const md = (v) => (v ?? 0) / 1000;
    const imp = apu.impots.S13, dp = apu.depenses.S13.MIO_EUR;
    const part = {};
    for (const [k] of DEPENSES) part[k] = md(dp[k]?.[BASE]) / pib(BASE) * 100;
    for (const [k] of RECETTES) part[k] = (k === "D61" ? ["D611", "D612", "D613"].reduce((a, c) => a + md(imp[c]?.[BASE]), 0) : md(imp[k]?.[BASE])) / pib(BASE) * 100;
    const te = md(apu.comptes.MIO_EUR.TE?.[BASE]) / pib(BASE) * 100;
    const po = md(imp.D2_D5_D91_D61_M_D995?.[BASE]) / pib(BASE) * 100;

    const cands = d.candidats.filter((c) => c.statut === "grille" && ch.candidats.some((x) => x.id === c.id));
    $("cand").innerHTML = cands.map((c) => `<option value="${c.id}">${esc(c.nom)} (${esc(c.formation)})</option>`).join("");
    const voulu = new URLSearchParams(location.search).get("programme") ?? (() => { try { return localStorage.getItem("finsim.programme"); } catch { return null; } })();
    if (cands.some((c) => c.id === voulu)) $("cand").value = voulu;

    // trajectoire pour un effet total X (Md€ en 2032, + améliore le solde)
    function trajectoire(x) {
      const ans = [], def = [], dette = [];
      let d0 = dette0, surplus = 0; // surplus : dette en plus due au programme, % du PIB
      for (let a = AN0; a <= AN1; a++) {
        const k = Math.max(0, Math.min(1, (a - AN0) / (AN1 - AN0)));
        const effet = k * x / pibAn(AN1) * 100;
        const interets = taux * surplus;
        const df = a === AN0 ? def0 : def0 - effet + interets;
        if (a > AN0) { d0 = d0 / (1 + G) + df; surplus = surplus / (1 + G) + (df - def0); }
        ans.push(a); def.push(df); dette.push(d0);
      }
      return { ans, def, dette };
    }

    function courbe(el, ans, base, bas, centre, haut, unite) {
      const W = 520, H = 240, L = 44, R = 70, T = 14, B = 26;
      const vals = [...base, ...bas, ...haut, ...centre];
      let lo = Math.min(...vals), hi = Math.max(...vals);
      const m = (hi - lo) * 0.1 || 1; lo -= m; hi += m;
      const x = (i) => L + i / (ans.length - 1) * (W - L - R), y = (v) => T + (hi - v) / (hi - lo) * (H - T - B);
      const pas = [0.5, 1, 2, 5, 10, 20].find((p) => (hi - lo) / p <= 6) || 50;
      let g = "";
      for (let t = Math.ceil(lo / pas) * pas; t <= hi; t += pas) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="var(--text-secondary)">${nf(Math.abs(t) < 1e-9 ? 0 : t, pas < 1 ? 1 : 0)}</text>`;
      ans.forEach((a, i) => { if (i % 2 === 0 || i === ans.length - 1) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${a}</text>`; });
      const ligne = (s) => s.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");
      const zone = `${ligne(haut)}${bas.map((v, i) => `L${x(i)},${y(v)}`).reverse().join("")}Z`;
      const fin = ans.length - 1;
      const points = ans.map((a, i) => `<g><title>${a} : politique actuelle ${nf(base[i], 1)} ${unite}, programme ${nf(centre[i], 1)} ${unite} (de ${nf(Math.min(bas[i], haut[i]), 1)} à ${nf(Math.max(bas[i], haut[i]), 1)})</title><rect x="${x(i) - 14}" y="${T}" width="28" height="${H - T - B}" fill="transparent"/><circle cx="${x(i)}" cy="${y(centre[i])}" r="3" fill="var(--series-sc)"/></g>`).join("");
      el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="En ${ans[fin]} : ${nf(base[fin], 1)} ${unite} à politique actuelle, ${nf(centre[fin], 1)} ${unite} avec le programme">${g}
        <path d="${zone}" fill="var(--series-sc)" opacity="0.15"/>
        <path d="${ligne(base)}" fill="none" stroke="var(--series-ref)" stroke-width="2"/>
        <path d="${ligne(centre)}" fill="none" stroke="var(--series-sc)" stroke-width="2"/>
        <text x="${x(fin) + 6}" y="${y(base[fin]) + 4}" font-size="11" fill="var(--text-primary)">${nf(base[fin], 1)} actuel</text>
        <text x="${x(fin) + 6}" y="${y(centre[fin]) + 4 + (Math.abs(y(centre[fin]) - y(base[fin])) < 12 ? 12 : 0)}" font-size="11" fill="var(--text-primary)" font-weight="600">${nf(centre[fin], 1)}</text>${points}</svg>`;
    }

    function barres(el, rows) {
      const W = 720, L = 330, R = 60, BH = 22, T = 24;
      const H = T + rows.length * BH + 8;
      const vs = rows.filter((r) => !r.titre).map((r) => r.v);
      const marge = (Math.max(0, ...vs) - Math.min(0, ...vs)) * 0.12;
      const lo = Math.min(0, ...vs) - (Math.min(...vs) < 0 ? marge : 0), hi = Math.max(0, ...vs) + marge;
      const x = (v) => L + (v - lo) / ((hi - lo) || 1) * (W - L - R);
      const pas = [1, 2, 5, 10, 20, 50, 100].find((p) => (hi - lo) / p <= 6) || 200;
      let g = "";
      for (let t = Math.ceil(lo / pas) * pas; t <= hi; t += pas) g += `<line x1="${x(t)}" x2="${x(t)}" y1="${T - 4}" y2="${H - 4}" stroke="${t === 0 ? "var(--text-secondary)" : "var(--grid)"}"/><text x="${x(t)}" y="${T - 8}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${t ? sg(t) : "0"}</text>`;
      const b = rows.map((r, i) => {
        const y = T + i * BH;
        if (r.titre) return `<text x="0" y="${y + 15}" font-size="12" font-weight="600" fill="var(--text-primary)">${esc(r.titre)}</text>`;
        const x0 = x(Math.min(0, r.v)), x1 = x(Math.max(0, r.v));
        return `<g><title>${esc(r.lib)} : ${sg(r.v, 1)} Md€ en 2032, ${r.n} mesure${r.n > 1 ? "s" : ""}${r.top ? ` ; principale : ${esc(r.top)}` : ""}</title><rect x="0" y="${y}" width="${W}" height="${BH}" fill="transparent"/>
          <text x="${L - 8}" y="${y + 15}" text-anchor="end" font-size="12" fill="var(--text-primary)">${esc(r.lib)}</text>
          ${r.n ? `<rect x="${x0}" y="${y + 5}" width="${Math.max(1, x1 - x0)}" height="${BH - 10}" rx="2" fill="var(--series-sc)"/><text x="${r.v >= 0 ? x1 + 4 : x0 - 4}" y="${y + 15}" text-anchor="${r.v >= 0 ? "start" : "end"}" font-size="11" fill="var(--text-secondary)">${sg(r.v, 1)}</text>` : `<text x="${x(0) + 4}" y="${y + 15}" font-size="11" fill="var(--text-secondary)">inchangé</text>`}</g>`;
      }).join("");
      el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="chart" style="max-width:820px" role="img" aria-label="Variation de chaque poste en 2032">${g}${b}</svg>`;
    }

    function rendre() {
      const id = $("cand").value, l = +$("lecture").value;
      try { localStorage.setItem("finsim.programme", id); } catch { /* navigation privée */ }
      const c = cands.find((x) => x.id === id), n = ch.candidats.find((x) => x.id === id);
      const p32 = pibAn(AN1);
      // variation de chaque poste (Md€ 2032) : une dépense monte quand la mesure coûte
      const parPoste = {};
      for (const li of n.lignes) {
        const recette = li.poste.startsWith("D");
        const v = recette ? li.net[l] : -li.net[l];
        (parPoste[li.poste] ??= { v: 0, lignes: [] }).v += v;
        parPoste[li.poste].lignes.push({ ...li, v, recette });
      }
      for (const p of Object.values(parPoste)) p.lignes.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
      const tot = n.net.map((_, i) => n.lignes.reduce((a, li) => a + li.net[i], 0));
      const T = trajectoire(tot[l]), Tb = trajectoire(Math.min(tot[0], tot[2])), Th = trajectoire(Math.max(tot[0], tot[2])), T0 = trajectoire(0);
      const dDep = DEPENSES.reduce((a, [k]) => a + (parPoste[k]?.v ?? 0), 0);
      const dRec = RECETTES.reduce((a, [k]) => a + (parPoste[k]?.v ?? 0), 0);
      const fin = T.ans.length - 1;
      const kp = [
        ["Déficit en 2032", `${nf(T.def[fin], 1)} %`, `du PIB, contre ${nf(T0.def[fin], 1)} % à politique actuelle`],
        ["Dette en 2032", `${nf(T.dette[fin], 0)} %`, `du PIB, contre ${nf(T0.dette[fin], 0)} % à politique actuelle`],
        ["Dépenses publiques", `${sg(dDep, 0)} Md€`, `par an en 2032, soit ${sg(dDep / p32 * 100, 1)} point de PIB (${nf(te, 1)} % en 2024)`],
        ["Prélèvements obligatoires", `${sg(dRec, 0)} Md€`, `par an en 2032, soit ${sg(dRec / p32 * 100, 1)} point de PIB (${nf(po, 1)} % en 2024)`],
        ["Solidité du chiffrage", `${nf(n.part_rechiffree * 100, 0)} %`, "du poids des mesures recalculé sur une base officielle ; le reste part des montants annoncés"],
      ];
      $("kpis").innerHTML = kp.map(([t, v, s]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${s}</div></div>`).join("");
      $("avert").innerHTML = `${esc(c.nom)} : ${n.lignes.length} mesures chiffrées${n.non_chiffrees.length ? `, ${n.non_chiffrees.length} sans montant (non comptées)` : ""}. Programme lu au ${esc(d.date)}. Effet total sur le solde en 2032 : ${sg(tot[l], 0)} Md€ par an (hypothèse ${["basse", "centrale", "haute"][l]}).`;
      courbe($("g-deficit"), T.ans, T0.def, Tb.def, T.def, Th.def, "%");
      courbe($("g-dette"), T.ans, T0.dette, Tb.dette, T.dette, Th.dette, "%");
      const lignesBarres = (titre, liste) => [{ titre }, ...liste.map(([k, lib]) => ({ lib, v: parPoste[k]?.v ?? 0, n: parPoste[k]?.lignes.length ?? 0, top: parPoste[k]?.lignes[0]?.libelle }))];
      barres($("g-postes"), [...lignesBarres("Dépenses", DEPENSES), ...lignesBarres("Prélèvements", RECETTES)]);

      const ligneTable = ([k, lib]) => {
        const p = parPoste[k], v = p?.v ?? 0, apres = part[k] + v / p32 * 100;
        const detail = p ? `<tr class="detail" data-p="${k}" hidden><td colspan="5"><ul class="hyp">${p.lignes.map((li) => `<li>${esc(li.libelle)} : <b>${sg(li.v, 1)} Md€</b> <span class="hint">(de ${sg(Math.min(li.recette ? li.net[0] : -li.net[0], li.recette ? li.net[2] : -li.net[2]), 1)} à ${sg(Math.max(li.recette ? li.net[0] : -li.net[0], li.recette ? li.net[2] : -li.net[2]), 1)} ; ${li.methode.startsWith("fiche") ? "base officielle" : "annonce corrigée"}${li.risque ? " ; obstacle juridique" : ""})</span></li>`).join("")}</ul></td></tr>` : "";
        return `<tr${p ? ` class="cliquable" data-ouvre="${k}" style="cursor:pointer"` : ""}><td style="text-align:left">${p ? "▸ " : ""}${esc(lib)}</td><td>${nf(part[k], 1)} %</td><td>${p ? sg(v, 1) : "–"}</td><td>${nf(apres, 1)} %</td><td>${p ? p.lignes.length : 0}</td></tr>${detail}`;
      };
      $("table").innerHTML = `<thead><tr><th style="text-align:left">Poste</th><th>2024 (% du PIB)</th><th>Variation 2032 (Md€)</th><th>2032 avec le programme (% du PIB)</th><th>Mesures</th></tr></thead><tbody>
        <tr><td colspan="5" style="text-align:left"><b>Dépenses</b></td></tr>${DEPENSES.map(ligneTable).join("")}
        <tr><td colspan="5" style="text-align:left"><b>Prélèvements</b></td></tr>${RECETTES.map(ligneTable).join("")}</tbody>`;
      $("table").querySelectorAll("[data-ouvre]").forEach((tr) => tr.addEventListener("click", () => {
        const det = $("table").querySelector(`tr.detail[data-p="${tr.dataset.ouvre}"]`);
        det.hidden = !det.hidden;
        tr.cells[0].textContent = tr.cells[0].textContent.replace(/^[▸▾]/, det.hidden ? "▸" : "▾");
      }));
    }

    $("hyp").innerHTML = [
      "Mesures : liste et montants annoncés relevés par chiffrage2027.fr (CC BY 4.0) ; chaque mesure est chiffrée par ce site, même méthode pour tous (page <a href=\"methodologie.html\">Méthodologie</a>), après réactions des comportements et effet sur l'activité.",
      "Rattachement aux comptes publics : chaque mesure va sur un poste de dépense (fonction des administrations, nomenclature COFOG) ou de prélèvement (code des comptes nationaux), selon sa famille, son thème et son libellé. Les mesures d'emploi public sans fonction précise vont en administration générale.",
      `Situation de départ : comptes ${BASE} (Eurostat), déficit ${nf(def0, 1)} % et dette ${nf(dette0, 1)} % du PIB en ${AN0} (Insee, PLF). À politique actuelle, le déficit reste à ${nf(def0, 1)} % chaque année et la structure des dépenses et des impôts ne bouge pas en part du PIB.`,
      `Montée en charge : en ligne droite de ${AN0 + 1} à ${AN1}. Croissance nominale du PIB : ${nf(G * 100, 0)} % par an. Intérêts : la dette en plus (ou en moins) due au programme coûte (ou rapporte) le taux de l'OAT à 10 ans, ${nf(taux * 100, 2)} %. Pas de prime de risque sur les taux.`,
      "Ce n'est pas une prévision : un ordre de grandeur, à hypothèses identiques pour tous. Les mesures sans montant ne sont pas comptées.",
    ].map((t) => `<li>${t}</li>`).join("");
    $("cand").addEventListener("change", rendre);
    $("lecture").addEventListener("change", rendre);
    rendre();
  }).catch(erreur);
})();
