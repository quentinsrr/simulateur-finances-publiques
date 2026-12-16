// Page « Comptes et performance de l'État » : balance des comptes (data/execution.json, en M€)
// et indicateurs de performance des rapports annuels (data/performance.json).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const md = (m) => (m == null ? "–" : `${nf(m / 1000, 1)} Md€`);
  const VERD = [["cible atteinte", "Cible atteinte", "var(--good)"], ["amélioration", "En progrès, cible manquée", "var(--series-sc)"], ["absence amélioration", "Sans progrès", "var(--bad)"], ["autre", "Non renseigné", "var(--grid)"]];
  const somme = (o, a) => Object.values(o ?? {}).reduce((s, v) => s + (v[a] ?? 0), 0);
  const barre = (x, max, coul = "var(--series-sc)") => `<div style="height:10px;width:${Math.max(0, (x / max) * 100)}%;background:${coul};border-radius:0 4px 4px 0"></div>`;

  Promise.all([getJSON("data/execution.json"), getJSON("data/performance.json")]).then(([ex, perf]) => {
    const B = ex.bilan, annees = Object.keys(ex.missions).sort();
    $("annee").innerHTML = annees.map((a) => `<option>${a}</option>`).join("");
    $("annee").value = annees.at(-1);
    let mission = null, missionPerf = null;

    function dessiner() {
      const a = $("annee").value, a0 = annees[0];
      const ch = somme(B.Charges, a), pr = somme(B.Produits, a), ac = somme(B.Actif, a), pa = somme(B.Passif, a);
      const dette = B.Passif?.["Dettes financières"]?.[a];
      $("kpis").innerHTML = [
        ["Charges de l'année", md(ch), "dépenses en droits constatés"],
        ["Produits de l'année", md(pr), "impôts nets et autres recettes"],
        ["Résultat", md(pr - ch), pr - ch < 0 ? "déficit comptable" : "excédent comptable"],
        ["Dettes financières", md(dette), `situation nette : ${md(ac - pa)}`],
      ].map(([t, x, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${x}</div><div class="kpi-n">${n}</div></div>`).join("");

      const lignes = (cat) => Object.entries(B[cat] ?? {}).filter(([, v]) => v[a]).sort((p, q) => q[1][a] - p[1][a]);
      const evo = (v) => (v[a0] ? `${v[a] >= v[a0] ? "+" : "−"}${nf(Math.abs((v[a] / v[a0] - 1) * 100), 0)} %` : "");
      const bloc = (cat, lib) => `<tr><th colspan="4" style="text-align:left">${lib}</th></tr>` + lignes(cat).map(([p, v]) => `<tr><td style="text-align:left">${esc(p)}</td><td class="num">${md(v[a0])}</td><td class="num">${md(v[a])}</td><td class="num hint">${evo(v)}</td></tr>`).join("");
      $("titre-cr").textContent = `Charges et produits ${a}`;
      $("cr").innerHTML = `<thead><tr><th style="text-align:left">Poste</th><th>${a0}</th><th>${a}</th><th>Évolution</th></tr></thead><tbody>${bloc("Charges", "Charges")}${bloc("Produits", "Produits")}</tbody>`;
      $("titre-bilan").textContent = `Bilan au 31 décembre ${a}`;
      $("bilan").innerHTML = `<thead><tr><th style="text-align:left">Poste</th><th>${a0}</th><th>${a}</th><th>Évolution</th></tr></thead><tbody>${bloc("Actif", "Actif : ce que l'État possède")}${bloc("Passif", "Passif : ce que l'État doit")}</tbody>`;

      const D = Object.entries(ex.dette ?? {}).filter(([, v]) => (v[a] ?? 0) > 500).sort((p, q) => q[1][a] - p[1][a]);
      const totD = D.reduce((t, [, v]) => t + v[a], 0);
      $("titre-dette").textContent = `De quoi est faite la dette de l'État, fin ${a}`;
      $("dette").innerHTML = `<thead><tr><th style="text-align:left">Instrument</th><th>${a0}</th><th>${a}</th><th>Part</th><th style="width:35%"></th></tr></thead><tbody>` +
        D.map(([k, v]) => `<tr><td style="text-align:left">${esc(k)}</td><td class="num">${md(v[a0])}</td><td class="num">${md(v[a])}</td><td class="num">${nf((v[a] / totD) * 100, 1)} %</td><td title="${esc(k)} : ${md(v[a])}">${barre(v[a], D[0][1][a])}</td></tr>`).join("") +
        `<tr><th style="text-align:left">Total</th><td></td><th class="num" style="text-align:right">${md(totD)}</th><td></td><td></td></tr></tbody>`;

      const ms = Object.entries(ex.missions[a] ?? {}).map(([m, ps]) => [m, Object.entries(ps).filter(([p]) => !p.startsWith("produit:")).reduce((s, [, v]) => s + v, 0), ps]).filter(([, t]) => t > 0).sort((p, q) => q[1] - p[1]);
      const max = ms[0]?.[1] ?? 1;
      $("titre-missions").textContent = `Charges par mission, ${a}`;
      $("missions").innerHTML = `<thead><tr><th style="text-align:left">Mission</th><th>Charges</th><th style="width:40%"></th></tr></thead><tbody>` +
        ms.map(([m, t, ps]) => `<tr data-m="${esc(m)}" style="cursor:pointer"><td style="text-align:left">${mission === m ? "▾" : "▸"} ${esc(m)}</td><td class="num">${md(t)}</td><td title="${esc(m)} : ${md(t)}">${barre(t, max)}</td></tr>` +
          (mission === m ? Object.entries(ps).filter(([p, v]) => !p.startsWith("produit:") && v > 0).sort((p, q) => q[1] - p[1]).map(([p, v]) => `<tr><td style="text-align:left;padding-left:2em" class="hint">${esc(p)}</td><td class="num hint">${md(v)}</td><td>${barre(v, max, "var(--text-secondary)")}</td></tr>`).join("") : "")).join("") + "</tbody>";
      $("missions").querySelectorAll("tr[data-m]").forEach((tr) => tr.addEventListener("click", () => { mission = mission === tr.dataset.m ? null : tr.dataset.m; dessiner(); }));
    }

    const ap = String(perf.annees.at(-1));
    $("titre-perf").textContent = `Objectifs atteints, par mission (${ap})`;
    $("legende-perf").innerHTML = VERD.map(([, l, c]) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c}"></span> ${l}</span>`).join("");
    const lignesPerf = Object.entries(perf.synthese).map(([m, ans]) => { const s = ans[ap] ?? {}; const n = VERD.reduce((t, [k]) => t + (s[k] ?? 0), 0); return [m, s, n]; }).filter(([, , n]) => n).sort((p, q) => (q[1]["cible atteinte"] ?? 0) / q[2] - (p[1]["cible atteinte"] ?? 0) / p[2]);
    $("perf").innerHTML = `<thead><tr><th style="text-align:left">Mission</th><th>Indicateurs</th><th>Cible atteinte</th><th style="width:45%"></th></tr></thead><tbody>` +
      lignesPerf.map(([m, s, n]) => `<tr data-m="${esc(m)}" style="cursor:pointer"><td style="text-align:left">${esc(m)}</td><td class="num">${n}</td><td class="num">${nf(((s["cible atteinte"] ?? 0) / n) * 100, 0)} %</td><td><div style="display:flex;gap:2px;height:12px">${VERD.map(([k, l, c]) => (s[k] ? `<div title="${l} : ${s[k]} sur ${n}" style="flex:${s[k]};background:${c};border-radius:2px"></div>` : "")).join("")}</div></td></tr>`).join("") + "</tbody>";
    $("perf").querySelectorAll("tr[data-m]").forEach((tr) => tr.addEventListener("click", () => {
      missionPerf = tr.dataset.m;
      const ind = perf.indicateurs.filter((i) => i.mission === missionPerf);
      const coul = Object.fromEntries(VERD.map(([k, l, c]) => [k, [l, c]]));
      $("carte-indic").hidden = false;
      $("titre-indic").textContent = `${missionPerf} : ${ind.length} indicateurs en ${ap}`;
      $("indic").innerHTML = `<thead><tr><th style="text-align:left">Programme</th><th style="text-align:left">Indicateur</th><th>Cible</th><th>Réalisé</th><th style="text-align:left">Verdict</th></tr></thead><tbody>` +
        ind.map((i) => { const [l, c] = coul[i.v] ?? [i.v ?? "Non renseigné", "var(--grid)"]; return `<tr><td style="text-align:left" class="hint">${esc(i.prog ?? "")}</td><td style="text-align:left">${esc(i.sous)}</td><td class="num">${i.cible == null ? "–" : `${esc(i.cible)} ${esc(i.u ?? "")}`}</td><td class="num">${i.exec == null ? "–" : `${esc(i.exec)} ${esc(i.u ?? "")}`}</td><td style="text-align:left"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c}"></span> ${esc(l)}</td></tr>`; }).join("") + "</tbody>";
      $("carte-indic").scrollIntoView({ behavior: "smooth" });
    }));

    $("annee").addEventListener("change", dessiner);
    dessiner();
  }).catch(erreur);
})();
