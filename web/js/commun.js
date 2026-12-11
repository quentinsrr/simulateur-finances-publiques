// Éléments partagés par les pages : navigation, chargement des données, unités d'affichage.
(() => {
  const { COFOG, DIVISIONS } = globalThis.FinsimLabels;

  const PAGES = [
    { href: "argent.html", lib: "Où va l'argent ?" },
    { href: "qui-depense.html", lib: "Qui dépense ?" },
    { href: "impots.html", lib: "Impôts : qui perçoit ?" },
    { href: "cotisations.html", lib: "Cotisations et superbrut" },
    { href: "protection-sociale.html", lib: "Retraites et prestations sociales" },
    { href: "sante.html", lib: "Santé : qui paie ?" },
    { href: "budget-etat.html", lib: "Budget de l'État" },
    { href: "dette.html", lib: "Dette et déficits" },
    { href: "dette-simulateur.html", lib: "Simuler la dette" },
    { href: "europe.html", lib: "Comparaison européenne" },
    { href: "carte.html", lib: "Carte des départements" },
    { href: "controles.html", lib: "Contrôles croisés" },
    { href: "index.html", lib: "Simulateur" },
  ];

  function navigation() {
    const ici = location.pathname.split("/").pop() || "index.html";
    const f = new URLSearchParams(location.search).get("f");
    const nav = document.createElement("nav");
    nav.className = "site-nav";
    nav.setAttribute("aria-label", "Pages");
    nav.innerHTML = PAGES.map((p) => `<a href="${p.href}"${p.href === ici ? ' aria-current="page"' : ""}>${p.lib}</a>`).join("") +
      `<select aria-label="Politiques publiques"${ici === "fonction.html" ? ' class="actif"' : ""}><option value="">Politiques publiques…</option>${DIVISIONS
        .map((d) => `<option value="${d}"${f === d ? " selected" : ""}>${COFOG[d]}</option>`).join("")}</select>`;
    nav.querySelector("select").addEventListener("change", (e) => {
      if (e.target.value) location.href = `fonction.html?f=${e.target.value}`;
    });
    document.querySelector("header.top").after(nav);
  }

  // Depuis le disque (file://), fetch est interdit : on lit data/bundle.js (window.FINSIM_DATA).
  async function getJSON(path) {
    const b = globalThis.FINSIM_DATA;
    if (b && path in b) return b[path];
    const r = await fetch(path);
    if (!r.ok) throw new Error(`${path} : HTTP ${r.status}`);
    return r.json();
  }

  /** Accès aux données Eurostat exportées (montants en millions d'euros). */
  function apuHelpers(apu) {
    const dep = (secteur, code, a) => apu.depenses[secteur]?.MIO_EUR?.[code]?.[a] ?? 0;
    const compte = (item, a) => apu.comptes.MIO_EUR?.[item]?.[a] ?? 0;
    const pib = (a) => {
      const te = apu.comptes.MIO_EUR?.TE?.[a], pc = apu.comptes.PC_GDP?.TE?.[a];
      return te && pc ? (te / pc) * 100 : null;
    };
    const pop = (a) => apu.population[a] ?? null;
    return { dep, compte, pib, pop };
  }

  const nf = (v, d) => v.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d });

  /** Formateur selon l'unité choisie : "md" (Md€), "pib" (% du PIB), "hab" (€ par habitant). */
  function formateur(unite, annee, h) {
    const pib = h.pib(annee), pop = h.pop(annee);
    if (unite === "pib" && pib) return (v) => `${nf((v / pib) * 100, v / pib < 0.001 ? 2 : 1)} % du PIB`;
    if (unite === "hab" && pop) return (v) => `${nf((v * 1e6) / pop, 0)} €/hab.`;
    return (v) => (Math.abs(v) >= 1000 ? `${nf(v / 1000, 1)} Md€` : `${nf(v, 0)} M€`);
  }

  function erreur(err) {
    const main = document.querySelector("main");
    main.innerHTML = `<p class="error">Impossible de charger les données : ${err.message}. Lancez <code>finsim all</code>.</p>`;
  }

  /** Sélecteurs année / unité ; appelle rendre() à chaque changement et garde l'état dans l'URL. */
  function controles(apu, rendre) {
    const params = new URLSearchParams(location.search);
    const selA = document.getElementById("annee"), selU = document.getElementById("unite");
    const annees = apu.annees.map(String);
    selA.replaceChildren(...annees.slice().reverse().map((a) => new Option(a, a)));
    selA.value = annees.includes(params.get("annee")) ? params.get("annee") : annees[annees.length - 1];
    if (params.get("unite")) selU.value = params.get("unite");
    const maj = () => {
      params.set("annee", selA.value); params.set("unite", selU.value);
      history.replaceState(null, "", `?${params}`);
      rendre(selA.value, selU.value);
    };
    selA.addEventListener("change", maj);
    selU.addEventListener("change", maj);
    window.addEventListener("resize", () => rendre(selA.value, selU.value));
    maj();
  }

  globalThis.FinsimCommun = { navigation, getJSON, apuHelpers, formateur, erreur, controles, nf };
  navigation();
})();
