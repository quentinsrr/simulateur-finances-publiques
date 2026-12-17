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
    <a href="programmes.html" class="hint">Comparer tous les programmes 2027</a></div><div id="detail-programme"></div>`;
  main.prepend(box);
  const sel = box.querySelector("select"), det = box.querySelector("#detail-programme");

  Promise.all([getJSON("data/programmes.json"), getJSON("data/programmes_estimations.json").catch(() => null), getJSON("data/programmes_chiffrage.json").catch(() => null)]).then(([d, est, ch]) => {
    if (ch) for (const c of ch.candidats) [c.bas, c.centre, c.haut] = c.comportements;
    const cands = d.candidats.filter((c) => c.statut === "grille" || c.statut === "liste à part");
    sel.innerHTML += cands.map((c) => `<option value="${c.id}">${esc(c.nom)} (${esc(c.formation)})</option>`).join("");
    const voulu = new URLSearchParams(location.search).get("programme") ?? lire();
    if (cands.some((c) => c.id === voulu)) sel.value = voulu;
    const montant = (m) => m.cout == null ? "non chiffré"
      : m.unite && m.unite !== "Md€" ? `${nf(m.cout, 0)} ${esc(m.unite)}`
      : m.cout > 0 ? `coût ${nf(m.cout, 1)} Md€` : m.cout < 0 ? `économie ou recette ${nf(-m.cout, 1)} Md€` : "0";
    function rendre() {
      ecrire(sel.value);
      const c = cands.find((x) => x.id === sel.value);
      if (!c) { det.innerHTML = ""; return; }
      const ms = c.mesures.filter((m) => themes.includes(m.theme));
      const s = c.solde_annonce?.solde_md, f = est?.fourchettes[c.id], n = ch?.candidats.find((x) => x.id === c.id);
      const sg = (x) => `${x >= 0 ? "+" : "−"}${nf(Math.abs(x), 0)}`;
      det.innerHTML = `<p style="margin:.6em 0 .3em"><b>${esc(c.nom)}</b> : ${ms.length ? `${ms.length} mesure${ms.length > 1 ? "s" : ""} sur ce thème` : "aucune mesure phare sur ce thème"}.
        ${s != null ? `Effet de tout le programme sur le solde public en 2032 : ${sg(s)} Md€ par an selon le candidat${n ? `, ${sg(n.centre)} Md€ selon notre chiffrage (de ${sg(n.bas)} à ${sg(n.haut)})` : ""}${f ? `, de ${sg(f.min)} à ${sg(f.max)} Md€ selon les estimations publiées par des tiers` : ""} (positif : le déficit baisse).` : ""}</p>` +
        (ms.length ? `<ul class="hyp">${ms.map((m) => `<li>${esc(m.intitule)} : <b>${montant(m)}</b>${m.horizon ? ` <span class="hint">(${esc(m.horizon)})</span>` : ""}${m.origine && m.origine !== "candidat" && m.cout != null ? ` <span class="hint">chiffrage : ${esc(m.origine)}</span>` : ""}${m.sources.map((u, i) => ` <a href="${esc(u)}" rel="noopener" target="_blank" class="hint">[${i + 1}]</a>`).join("")}</li>`).join("")}</ul>` : "") +
        `<p class="hint">Montants annoncés par le candidat ; chiffrage de ce site, même méthode pour tous. Source de la liste des mesures : chiffrage2027.fr (CC BY 4.0), données au ${esc(d.date)}. <a href="programmes.html?programme=${c.id}">Voir le programme en entier</a>.</p>`;
    }
    sel.addEventListener("change", rendre);
    rendre();
  }).catch(() => box.remove());
})();
