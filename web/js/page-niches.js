// Page « Niches fiscales » : dépenses fiscales du PLF (annexe Voies et moyens, tome II).
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const { barChart, graphique } = globalThis.FinsimCharts;
  const $ = (id) => document.getElementById(id);
  const md = (v) => (v >= 1e9 ? `${nf(v / 1e9, 2)} Md€` : `${nf(v / 1e6, 0)} M€`);
  const court = (s, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const echap = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  getJSON("data/impots.json").then((d) => {
    const N = d.niches?.niches ?? [];
    const annees = [...new Set(N.flatMap((n) => Object.keys(n.m)))].sort();
    const sel = $("annee");
    sel.innerHTML = annees.slice().reverse().map((a) => `<option>${a}</option>`).join("");
    const premiere = annees[0];

    function rendre() {
      const a = sel.value;
      const chiffrees = N.filter((n) => n.m[a] > 0).sort((x, y) => y.m[a] - x.m[a]);
      const tot = chiffrees.reduce((t, n) => t + n.m[a], 0);
      const top10 = chiffrees.slice(0, 10).reduce((t, n) => t + n.m[a], 0);
      const moitie = (() => { let s = 0, i = 0; while (s < tot / 2) s += chiffrees[i++].m[a]; return i; })();
      $("kpis").innerHTML = [
        [`Coût estimé · ${a}`, md(tot), `${a === premiere ? "estimation d'exécution" : "prévision du PLF"} ; ordre de grandeur`],
        ["Nombre de niches", nf(N.length, 0), `${nf(chiffrees.length, 0)} chiffrées en ${a}, ${nf(N.length - chiffrees.length, 0)} sans chiffrage`],
        ["Concentration", `${nf((top10 / tot) * 100, 0)} %`, `du coût pour les 10 plus grosses ; la moitié du coût tient en ${moitie} niches`],
        ["Coût moyen d'une niche chiffrée", md(tot / chiffrees.length), `médiane : ${md(chiffrees[Math.floor(chiffrees.length / 2)].m[a])}`],
      ].map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");

      const top = chiffrees.slice(0, 20);
      $("titre-top").textContent = `Les 20 niches les plus coûteuses (${a})`;
      $("note-top").textContent = `Elles représentent ${nf((top.reduce((t, n) => t + n.m[a], 0) / tot) * 100, 0)} % du coût total. Survolez une barre pour le libellé complet.`;
      barChart($("top"), { libelles: top.map((n) => n.lib), marge: 460, fmt: md, series: [{ nom: `Coût ${a}`, cls: "c1", valeurs: top.map((n) => n.m[a]) }] });

      const somme = (cle) => {
        const g = new Map();
        for (const n of chiffrees) g.set(n[cle] || "Non précisé", (g.get(n[cle] || "Non précisé") ?? 0) + n.m[a]);
        return [...g].sort((x, y) => y[1] - x[1]);
      };
      for (const [id, cle] of [["par-impot", "impot"], ["par-mission", "mission"]]) {
        const g = somme(cle);
        graphique($(id), { libelles: g.map(([l]) => l), total: tot, fmt: md, series: [{ nom: `Coût ${a}`, cls: "c1", valeurs: g.map(([, v]) => v) }] });
      }
      liste();
    }

    function liste() {
      const a = sel.value, q = $("filtre").value.trim().toLowerCase();
      const ok = N.filter((n) => !q || `${n.lib} ${n.impot} ${n.mission} ${n.code}`.toLowerCase().includes(q))
        .sort((x, y) => (y.m[a] ?? -1) - (x.m[a] ?? -1));
      const tot = ok.reduce((t, n) => t + (n.m[a] ?? 0), 0);
      $("titre-liste").textContent = `Toutes les niches (${ok.length})`;
      $("note-liste").textContent = q ? `${ok.length} niches contiennent « ${$("filtre").value.trim()} », pour ${md(tot)} en ${a}.` : `Triées par coût en ${a}. Évolution : depuis ${premiere}.`;
      $("liste").innerHTML = `<thead><tr><th>Niche</th><th>Impôt</th><th>Politique</th><th>${a}</th><th>Depuis ${premiere}</th></tr></thead><tbody>` +
        ok.map((n) => {
          const v = n.m[a], v0 = n.m[premiere];
          const ev = v > 0 && v0 > 0 && a !== premiere ? `${v >= v0 ? "+" : "−"}${nf(Math.abs((v / v0 - 1) * 100), 0)} %` : "";
          return `<tr><th scope="row" title="${echap(n.lib)}">${echap(court(n.lib))}<br><small class="hint">n° ${n.code}</small></th><td>${echap(n.impot)}</td><td>${echap(n.mission)}</td><td>${v > 0 ? md(v) : "non chiffrée"}</td><td>${ev}</td></tr>`;
        }).join("") + "</tbody>";
    }

    sel.addEventListener("change", rendre);
    $("filtre").addEventListener("input", liste);
    rendre();
  }).catch(erreur);
})();
