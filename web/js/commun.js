// Éléments partagés par les pages : navigation, chargement des données, unités d'affichage.
(() => {
  const { COFOG, DIVISIONS } = globalThis.FinsimLabels;

  const PAGES = [
    { href: "essentiel.html", lib: "L'essentiel" },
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
    { href: "carte.html", lib: "Carte des collectivités" },
    { href: "controles.html", lib: "Contrôles croisés" },
    { href: "sources.html", lib: "Méthode et sources" },
    { href: "lexique.html", lib: "Lexique" },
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
    // Lien d'évitement : au clavier, Tab puis Entrée saute le menu
    const main = document.querySelector("main");
    if (main) {
      main.id ||= "contenu";
      main.tabIndex = -1;
      const saut = document.createElement("a");
      saut.href = `#${main.id}`; saut.className = "evitement"; saut.textContent = "Aller au contenu";
      document.body.prepend(saut);
    }
    // Sur mobile, le menu défile en une ligne : on amène la page courante en vue
    const ici2 = nav.querySelector("[aria-current]");
    if (ici2 && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = ici2.offsetLeft - 16;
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
  function controles(apu, rendre, listeAnnees = apu.annees) {
    const params = new URLSearchParams(location.search);
    const selA = document.getElementById("annee"), selU = document.getElementById("unite");
    const annees = listeAnnees.map(String);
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

  // Export CSV (séparateur « ; », virgule décimale : s'ouvre tel quel dans un tableur français)
  function telecharger(nom, entetes, lignes) {
    const cell = (v) => {
      if (v === null || v === undefined) return "";
      if (typeof v === "number") return String(+v.toFixed(6)).replace(".", ",");
      const t = String(v).trim();
      return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const csv = "\ufeff" + [entetes, ...lignes].map((l) => l.map(cell).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${nom.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "donnees"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Ajoute un bouton CSV à chaque carte qui contient un graphique ou un tableau, quand il apparaît
  function boutonsCsv() {
    const titre = (card) => card.querySelector("h2")?.textContent || document.title;
    const ajouter = () => {
      for (const card of document.querySelectorAll("main .card")) {
        if (card.querySelector(":scope > button.csv") || !(card.querySelector("table tbody tr") || [...card.querySelectorAll(".chart-box")].some((b) => b.__donnees))) continue;
        const b = document.createElement("button");
        b.type = "button"; b.className = "csv"; b.textContent = "CSV";
        b.title = "Télécharger les données de ce bloc (CSV)";
        b.addEventListener("click", () => {
          const table = card.querySelector("table");
          if (table) {
            const lignes = [...table.querySelectorAll("tr")].map((tr) => [...tr.children].map((c) => {
              // innerText garde les retours à la ligne (<br>) : « 432,6 Md€ · Eurostat… »
              const t = (c.innerText || c.textContent).split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join(" · ");
              const n = t.replace(/[\s\u202f]/g, "").replace(/(Md€|M€|€|%|SPA)$/, "").replace(",", ".");
              return /^[-−]?\d+(\.\d+)?$/.test(n) ? +n.replace("−", "-") : t;
            }));
            telecharger(titre(card), lignes[0], lignes.slice(1));
          } else {
            for (const box of card.querySelectorAll(".chart-box")) if (box.__donnees) telecharger(titre(card), box.__donnees.entetes, box.__donnees.lignes);
          }
        });
        card.append(b); card.classList.add("avec-csv");
      }
    };
    new MutationObserver(() => ajouter()).observe(document.body, { childList: true, subtree: true });
  }

  // « Copier le lien » : l'URL de chaque page porte ses réglages (année, unité, indicateur…)
  function boutonLien() {
    const nav = document.querySelector("nav.site-nav");
    if (!nav) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "lien"; b.textContent = "Copier le lien";
    b.title = "Copier l'adresse de cette vue, avec ses réglages";
    b.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(location.href); b.textContent = "Lien copié"; } catch { b.textContent = "Copie refusée"; }
      setTimeout(() => { b.textContent = "Copier le lien"; }, 2000);
    });
    nav.append(b);
  }

  globalThis.FinsimCommun = { navigation, getJSON, apuHelpers, formateur, erreur, controles, nf };
  navigation();
  boutonLien();
  boutonsCsv();
})();
