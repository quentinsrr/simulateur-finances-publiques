// Encart commun « Comparer avec un programme 2027 » : sur une page thématique, montre les mesures
// des candidats qui touchent ce thème (liste des mesures : chiffrage2027.fr, CC BY 4.0).
// Le choix suit l'utilisateur de page en page (localStorage) et peut venir de l'adresse (?programme=).
(() => {
  const { getJSON, nf } = globalThis.FinsimCommun;
  const PAGE = location.pathname.split("/").pop() || "index.html";
  const DEPENSES = ["Dépenses de l'État", "Dépenses nouvelles"];
  const SOCIAL = ["Protection sociale", "Famille", "Travail et salaires", "Jeunesse"];
  const FISCAL = ["Fiscalité des ménages", "Fiscalité des entreprises", "Fiscalité du capital", "Successions"];
  const GLOBAL = ["Ensemble", "Dette et gouvernance"];
  const THEMES = {
    "index.html": GLOBAL, "essentiel.html": GLOBAL, "argent.html": GLOBAL, "dette.html": GLOBAL,
    "dette-simulateur.html": GLOBAL, "budget-etat.html": DEPENSES, "operateurs.html": DEPENSES,
    "fonctionnaires.html": DEPENSES, "qui-depense.html": [...DEPENSES, "Collectivités"],
    "protection-sociale.html": SOCIAL, "cotisations.html": SOCIAL, "sante.html": ["Protection sociale"],
    "retraites-demain.html": ["Retraites"], "impots.html": FISCAL, "index-impots.html": FISCAL,
    "niches.html": FISCAL, "simplifier.html": FISCAL, "succession.html": ["Successions", "Fiscalité du capital"],
    "carte.html": ["Collectivités"], "communes.html": ["Collectivités", "Logement et immobilier"], "collectivites.html": ["Collectivités"],
    "ue.html": ["Union européenne", "Europe et commerce"], "europe.html": ["Union européenne", "Europe et commerce"],
    "fonction.html": [...DEPENSES, "Éducation", "Défense", "Transition écologique et énergie", "Logement et immobilier"],
  };
  // Thèmes des types de mesures (tables/mesures_types.csv) sommés dans le graphique de la page ;
  // null = programme entier.
  const ETAT = ["État, agences et collectivités", "emploi public et rémunérations publiques"];
  const PROT = ["prestations sociales et famille", "assurance chômage et travail", "santé", "retraites", "cotisations et CSG"];
  const FISC = ["fiscalité des ménages", "fiscalité des entreprises", "fiscalité du patrimoine", "fiscalité", "fiscalité de l'énergie", "cotisations et CSG"];
  const UE = ["Union européenne et international"];
  const GRAPHE = {
    "index.html": null, "essentiel.html": null, "argent.html": null, "dette.html": null, "dette-simulateur.html": null,
    "budget-etat.html": [...ETAT, "justice et sécurité", "immigration", "investissement et industrie"], "operateurs.html": ETAT,
    "fonctionnaires.html": ["emploi public et rémunérations publiques"], "qui-depense.html": ETAT,
    "protection-sociale.html": PROT, "cotisations.html": ["cotisations et CSG", "assurance chômage et travail"],
    "sante.html": ["santé"], "retraites-demain.html": ["retraites"], "impots.html": FISC, "index-impots.html": FISC,
    "niches.html": FISC, "simplifier.html": FISC, "succession.html": ["fiscalité du patrimoine"],
    "carte.html": ["État, agences et collectivités"], "communes.html": ["État, agences et collectivités", "logement et énergie"],
    "collectivites.html": ["État, agences et collectivités"], "ue.html": UE, "europe.html": UE,
    "fonction.html": ["éducation, recherche et jeunesse", "justice et sécurité", "écologie et transports", "logement et énergie", "investissement et industrie", "immigration"],
  };
  const themes = THEMES[PAGE];
  const main = document.querySelector("main");
  if (!themes || !main) return;
  const CLE = "finsim.programme";
  const lire = () => { try { return localStorage.getItem(CLE) || ""; } catch { return ""; } };
  const ecrire = (v) => { try { v ? localStorage.setItem(CLE, v) : localStorage.removeItem(CLE); } catch { /* navigation privée */ } };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const box = document.createElement("section");
  box.className = "card encart-programme";
  box.innerHTML = `<div class="toolbar" style="margin:0"><label>Politique affichée <select id="choix-programme"><option value="">Politique actuelle</option></select></label>
    <a href="programmes.html" class="hint">Comparer tous les programmes 2027</a> <a href="projection.html" class="hint">Projection poste par poste</a></div><div id="detail-programme"></div>`;
  main.prepend(box);
  globalThis.FinsimProgramme = { courant: null };
  const sel = box.querySelector("select"), det = box.querySelector("#detail-programme");

  Promise.all([getJSON("data/programmes.json"), getJSON("data/programmes_estimations.json").catch(() => null), getJSON("data/programmes_chiffrage.json").catch(() => null), getJSON("data/macro.json").catch(() => null)]).then(([d, est, ch, macro]) => {
    // PIB de 2032 (Md€) : dernier PIB connu, croissance nominale de 3 % par an (comme la projection)
    const anP = macro ? Math.max(...Object.keys(macro.pib).map(Number)) : 2025;
    const pib32 = macro ? macro.pib[anP] / 1e9 * 1.03 ** (2032 - anP) : 3500;
    if (ch) for (const c of ch.candidats) [c.bas, c.centre, c.haut] = c.comportements;
    const cands = d.candidats.filter((c) => c.statut === "grille" || c.statut === "liste à part");
    sel.innerHTML += cands.map((c) => `<option value="${c.id}">${esc(c.nom)} (${esc(c.formation)})</option>`).join("");
    const voulu = new URLSearchParams(location.search).get("programme") ?? lire();
    if (cands.some((c) => c.id === voulu)) sel.value = voulu;
    const montant = (m) => m.cout == null ? "non chiffré"
      : m.unite && m.unite !== "Md€" ? `${nf(m.cout, 0)} ${esc(m.unite)}`
      : m.cout > 0 ? `coût ${nf(m.cout, 1)} Md€` : m.cout < 0 ? `économie ou recette ${nf(-m.cout, 1)} Md€` : "0";
    // Effet sur le solde public en 2032 des lignes chiffrées du thème, par candidat : centre et
    // fourchette [bas, haut] de notre chiffrage (étage « net »), candidat choisi mis en avant.
    function graphe(choisi) {
      const g = GRAPHE[PAGE];
      if (!ch || g === undefined) return "";
      const rows = cands.map((c) => {
        const n = ch.candidats.find((x) => x.id === c.id);
        if (!n) return null;
        const ls = g ? n.lignes.filter((l) => g.includes(l.theme)) : n.lignes;
        if (!ls.length) return null;
        const v = [0, 1, 2].map((i) => ls.reduce((a, l) => a + l.net[i], 0));
        return { id: c.id, nom: c.nom, n: ls.length, bas: Math.min(v[0], v[2]), centre: v[1], haut: Math.max(v[0], v[2]) };
      }).filter(Boolean).sort((a, b) => b.centre - a.centre);
      if (!rows.length) return "";
      const lo = Math.min(0, ...rows.map((r) => r.bas)), hi = Math.max(0, ...rows.map((r) => r.haut));
      const W = 640, L = 150, R = 16, H0 = 22, BH = 20, H = H0 + rows.length * BH + 6;
      const x = (v) => L + (v - lo) / ((hi - lo) || 1) * (W - L - R);
      const pas = [1, 2, 5, 10, 20, 50, 100, 200].find((p) => (hi - lo) / p <= 6) || 500;
      let grid = "";
      for (let t = Math.ceil(lo / pas) * pas; t <= hi; t += pas) {
        grid += `<line x1="${x(t)}" x2="${x(t)}" y1="${H0 - 4}" y2="${H - 4}" stroke="${t === 0 ? "var(--text-secondary)" : "var(--grid)"}"/><text x="${x(t)}" y="${H0 - 8}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${t > 0 ? "+" : t < 0 ? "−" : ""}${nf(Math.abs(t), 0)}</text>`;
      }
      const sg = (v) => `${v >= 0 ? "+" : "−"}${nf(Math.abs(v), 1)}`;
      const barres = rows.map((r, i) => {
        const y = H0 + i * BH, sel = r.id === choisi, coul = sel ? "var(--series-sc)" : "var(--text-secondary)";
        const x0 = x(Math.min(0, r.centre)), x1 = x(Math.max(0, r.centre));
        return `<g opacity="${sel || !choisi ? 1 : 0.45}"><title>${esc(r.nom)} : ${sg(r.centre)} Md€ par an en 2032 (de ${sg(r.bas)} à ${sg(r.haut)}), ${r.n} mesure${r.n > 1 ? "s" : ""}</title>
          <rect x="0" y="${y}" width="${W}" height="${BH}" fill="transparent"/>
          <text x="${L - 8}" y="${y + 14}" text-anchor="end" font-size="12" fill="var(--text-primary)"${sel ? ' font-weight="600"' : ""}>${esc(r.nom)}</text>
          <rect x="${x0}" y="${y + 5}" width="${Math.max(1, x1 - x0)}" height="${BH - 10}" rx="2" fill="${coul}"/>
          <line x1="${x(r.bas)}" x2="${x(r.haut)}" y1="${y + BH / 2}" y2="${y + BH / 2}" stroke="${coul}" stroke-width="1.5"/>
          <line x1="${x(r.bas)}" x2="${x(r.bas)}" y1="${y + 6}" y2="${y + BH - 6}" stroke="${coul}" stroke-width="1.5"/>
          <line x1="${x(r.haut)}" x2="${x(r.haut)}" y1="${y + 6}" y2="${y + BH - 6}" stroke="${coul}" stroke-width="1.5"/></g>`;
      }).join("");
      const titre = g ? "Mesures de ce thème" : "Programme entier";
      return `<h3 style="margin:.8em 0 .2em;font-size:1rem">${titre} : effet sur le solde public en 2032, selon notre chiffrage (Md€ par an)</h3>
        <svg viewBox="0 0 ${W} ${H}" class="chart" style="max-width:720px" role="img" aria-label="${titre} : effet sur le solde public en 2032 par candidat">${grid}${barres}</svg>
        <p class="hint">Barre : estimation centrale ; trait : fourchette basse à haute. À droite de zéro, le déficit baisse ; à gauche, il augmente. Seules les mesures chiffrées et rattachées à ce thème sont sommées.</p>`;
    }
    // Publie, pour les graphiques de la page, la variation de chaque poste des comptes publics
    // (code GF ou D) en points de PIB de 2032 : dépense en plus, ou prélèvement en plus.
    function publier(c) {
      const n = c && ch?.candidats.find((x) => x.id === c.id);
      const postes = {}, themes = {};
      if (n) for (const l of n.lignes) {
        const recette = l.poste.startsWith("D"), x = (recette ? l.net[1] : -l.net[1]) / pib32 * 100;
        postes[l.poste] = (postes[l.poste] ?? 0) + x;
        // dépenses seulement, par thème de mesure (pour les pages qui ventilent plus finement)
        if (!recette) themes[l.theme] = (themes[l.theme] ?? 0) + x;
      }
      globalThis.FinsimProgramme.courant = n ? { id: c.id, nom: c.nom, postes, themes } : null;
      document.dispatchEvent(new CustomEvent("finsim:programme"));
    }
    function rendre() {
      ecrire(sel.value);
      publier(cands.find((x) => x.id === sel.value));
      const c = cands.find((x) => x.id === sel.value);
      if (!c) { det.innerHTML = graphe(""); return; }
      const ms = c.mesures.filter((m) => themes.includes(m.theme));
      const s = c.solde_annonce?.solde_md, f = est?.fourchettes[c.id], n = ch?.candidats.find((x) => x.id === c.id);
      const sg = (x) => `${x >= 0 ? "+" : "−"}${nf(Math.abs(x), 0)}`;
      det.innerHTML = graphe(c.id) + `<p style="margin:.6em 0 .3em"><b>${esc(c.nom)}</b> : ${ms.length ? `${ms.length} mesure${ms.length > 1 ? "s" : ""} sur ce thème` : "aucune mesure phare sur ce thème"}.
        ${s != null ? `Effet de tout le programme sur le solde public en 2032 : ${sg(s)} Md€ par an selon le candidat${n ? `, ${sg(n.centre)} Md€ selon notre chiffrage (de ${sg(n.bas)} à ${sg(n.haut)})` : ""}${f ? `, de ${sg(f.min)} à ${sg(f.max)} Md€ selon les estimations publiées par des tiers` : ""} (positif : le déficit baisse).` : ""}</p>` +
        (ms.length ? `<ul class="hyp">${ms.map((m) => `<li>${esc(m.intitule)} : <b>${montant(m)}</b>${m.horizon ? ` <span class="hint">(${esc(m.horizon)})</span>` : ""}${m.origine && m.origine !== "candidat" && m.cout != null ? ` <span class="hint">chiffrage : ${esc(m.origine)}</span>` : ""}${m.sources.map((u, i) => ` <a href="${esc(u)}" rel="noopener" target="_blank" class="hint">[${i + 1}]</a>`).join("")}</li>`).join("")}</ul>` : "") +
        `<p class="hint">Montants annoncés par le candidat ; chiffrage de ce site, même méthode pour tous. Source de la liste des mesures : chiffrage2027.fr (CC BY 4.0), données au ${esc(d.date)}. <a href="programmes.html?programme=${c.id}">Voir le programme en entier</a>.</p>`;
    }
    sel.addEventListener("change", rendre);
    rendre();
  }).catch(() => box.remove());
})();
