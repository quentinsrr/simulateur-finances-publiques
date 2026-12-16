// Carte : dette des grandes villes (communes de 100 000 habitants et plus, OFGL consolidé).
// Pas de contours communaux : un tableau triable sous la carte.
(() => {
  const { getJSON, nf } = globalThis.FinsimCommun;
  const $ = (id) => document.getElementById(id);
  const COLS = [
    ["nom", "Ville"], ["pop", "Habitants"], ["dette", "Dette (M€)"], ["ph", "Dette € / hab"],
    ["eb", "Épargne brute (M€)"], ["ans", "Années pour rembourser"],
  ];
  let v, tri = "ph", desc = true;

  function rendre() {
    const a = $("annee-villes").value;
    const d = v.valeurs["Encours de dette"]?.[a] ?? {}, e = v.valeurs["Epargne brute"]?.[a] ?? {};
    const lignes = Object.keys(d).map((c) => ({
      nom: v.noms[c], pop: d[c][2], dette: d[c][1] / 1e6, ph: d[c][0],
      eb: e[c] ? e[c][1] / 1e6 : null, ans: e[c]?.[1] > 0 ? d[c][1] / e[c][1] : null,
    }));
    lignes.sort((x, y) => {
      const p = x[tri], q = y[tri];
      if (p == null) return 1; if (q == null) return -1;
      const r = typeof p === "string" ? p.localeCompare(q, "fr") : p - q;
      return desc ? -r : r;
    });
    const fmt = { nom: (x) => x, pop: (x) => nf(x, 0), dette: (x) => nf(x, 0), ph: (x) => nf(x, 0) + " €",
      eb: (x) => x == null ? "–" : nf(x, 0), ans: (x) => x == null ? "épargne négative" : nf(x, 1) + (x > 12 ? " ⚠" : "") };
    $("table-villes").innerHTML = `<thead><tr>${COLS.map(([k, l]) => `<th data-k="${k}" style="cursor:pointer${k === "nom" ? ";text-align:left" : ""}">${l}${k === tri ? (desc ? " ▼" : " ▲") : ""}</th>`).join("")}</tr></thead><tbody>` +
      lignes.map((l) => `<tr>${COLS.map(([k]) => `<td${k === "nom" ? ' style="text-align:left"' : ' class="num"'}>${fmt[k](l[k])}</td>`).join("")}</tr>`).join("") + "</tbody>";
    $("table-villes").querySelectorAll("th").forEach((th) => th.addEventListener("click", () => {
      desc = th.dataset.k === tri ? !desc : th.dataset.k !== "nom"; tri = th.dataset.k; rendre();
    }));
    const tot = lignes.reduce((t, l) => t + l.dette, 0), pop = lignes.reduce((t, l) => t + l.pop, 0);
    $("kpi-villes").textContent = `${lignes.length} villes, ${nf(pop / 1e6, 1)} millions d'habitants : ${nf(tot / 1e3, 1)} Md€ de dette, ${nf(tot * 1e6 / pop, 0)} € par habitant en ${a}.`;
  }

  getJSON("data/villes.json").then((x) => {
    v = x;
    const ans = Object.keys(v.valeurs["Encours de dette"] ?? {}).sort().reverse();
    $("annee-villes").innerHTML = ans.map((a) => `<option>${a}</option>`).join("");
    $("annee-villes").addEventListener("change", rendre);
    $("villes").hidden = false;
    rendre();
  }).catch(() => {});
})();
