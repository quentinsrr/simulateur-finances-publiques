// Éléments partagés par les pages : navigation, chargement des données, unités d'affichage.
(() => {
  const { COFOG, DIVISIONS } = globalThis.FinsimLabels;

  // Menu en rubriques : [libellé de la rubrique, pages]. « mots » nourrit la recherche du site.
  const RUBRIQUES = [
    ["Vue d'ensemble", [
      { href: "index.html", lib: "L'essentiel", mots: "accueil chiffres clés résumé" },
      { href: "argent.html", lib: "Où va l'argent ?", mots: "dépenses recettes rubans sankey cofog" },
      { href: "qui-depense.html", lib: "Qui dépense ?", mots: "état collectivités sécurité sociale administrations" },
      { href: "fonctionnaires.html", lib: "Fonction publique", mots: "fonctionnaires agents publics effectifs salaires point d'indice contractuels enseignants" },
    ]],
    ["Recettes", [
      { href: "impots.html", lib: "Impôts : qui perçoit ?", mots: "tva csg impôt sur le revenu cotisations prélèvements" },
      { href: "index-impots.html", lib: "Index des impôts et taxes", mots: "taxes redevances niches fiscales copie privée liste" },
      { href: "fraude.html", lib: "Fraude sociale et fiscale", mots: "fraude sociale fiscale travail dissimulé rsa contrôle fiscal tva recouvrement" },
      { href: "baremes.html", lib: "Barèmes d'hier et d'aujourd'hui", mots: "barème impôt sur le revenu historique 1945 tranches taux marginal tva impôt sur les sociétés" },
      { href: "niches.html", lib: "Niches fiscales", mots: "dépenses fiscales crédit d impôt réduction exonération taux réduit cir emploi à domicile" },
      { href: "inflation.html", lib: "Inflation du quotidien", mots: "inflation prix alimentation courses carburant gazole essence énergie électricité gaz fioul loyers irl smic pouvoir d achat ménages modestes baguette" },
      { href: "epargne.html", lib: "Épargne et flat tax", mots: "livret a ldds lep pel cel assurance-vie pea flat tax pfu prélèvement forfaitaire unique prélèvements sociaux csg intérêts inflation placement épargne réglementée" },
      { href: "succession.html", lib: "Droits de succession", mots: "héritage succession donation simulateur assurance-vie abattement" },
      { href: "cotisations.html", lib: "Cotisations et superbrut", mots: "salaire brut net urssaf employeur statut" },
      { href: "salaires.html", lib: "Salaires et pouvoir d'achat", mots: "salaire smic médian moyen déciles euros constants inflation cadres ouvriers employés femmes hommes écart pouvoir d achat" },
      { href: "quartiers.html", lib: "Prix immobiliers par quartier", mots: "carte prix immobilier quartier m2 dvf ventes cadastre section parcelle commune ville adresse appartement maison" },
      { href: "logement.html", lib: "Logement : prix, salaires et crédit", mots: "immobilier prix des logements notaires achat crédit immobilier taux emprunt capacité d emprunt loyers hcsf 35 % apport" },
      { href: "simplifier.html", lib: "Nombre et poids des prélèvements", mots: "complexité petites taxes niches taxes affectées hors statistiques" },
    ]],
    ["Social et santé", [
      { href: "protection-sociale.html", lib: "Retraites et prestations sociales", mots: "pensions chômage famille drees" },
      { href: "retraites-demain.html", lib: "Retraites demain (projections)", mots: "cor projection 2070 déficit retraites démographie fécondité" },
      { href: "sante.html", lib: "Santé : qui paie ?", mots: "assurance maladie mutuelle reste à charge" },
    ]],
    ["État et dette", [
      { href: "budget-etat.html", lib: "Budget de l'État", mots: "missions programmes plf ministères" },
      { href: "execution.html", lib: "Comptes et performance de l'État", mots: "bilan charges produits comptabilité générale cge balance performance indicateurs objectifs rap" },
      { href: "associations.html", lib: "Subventions aux associations", mots: "associations subventions jaune bénéficiaires hébergement aide juridictionnelle siren" },
      { href: "operateurs.html", lib: "Opérateurs de l'État", mots: "agences france travail universités cnrs établissements publics emplois etpt" },
      { href: "amendements.html", lib: "Amendements au budget", mots: "amendements assemblée nationale députés groupes plf plfss article 40 49.3 adoptés rejetés" },
      { href: "dette.html", lib: "Dette et déficits", mots: "maastricht intérêts taux" },
      { href: "dette-simulateur.html", lib: "Simuler la dette", mots: "projection scénario soutenabilité" },
      { href: "projection.html", lib: "Programmes 2027 : projection poste par poste", mots: "projection candidats programme dépenses impôts déficit dette trajectoire 2032 poste" },
      { href: "programmes.html", lib: "Programmes 2027 : maintenant ou demain", mots: "présidentielle candidats élection programme chiffrage le pen mélenchon philippe retailleau attal glucksmann zemmour lisnard" },
    ]],
    ["Territoires et Europe", [
      { href: "carte.html", lib: "Carte des collectivités", mots: "départements régions carte" },
      { href: "communes.html", lib: "Ma commune : finances et impôts locaux", mots: "commune mairie taxe foncière dette locale intercommunalité teom cfe" },
      { href: "collectivites.html", lib: "Simuler une collectivité", mots: "commune epci intercommunalité projection" },
      { href: "europe.html", lib: "Comparaison européenne", mots: "allemagne zone euro pays" },
      { href: "ue.html", lib: "Budget européen : versé et reçu", mots: "union européenne contribution solde contributeur net pac relance" },
      { href: "etranger.html", lib: "Argent envoyé à l'étranger", mots: "western union envois de fonds transferts migrants aide au développement apd frontaliers" },
    ]],
    ["À propos", [
      { href: "controles.html", lib: "Contrôles croisés", mots: "vérification cohérence sources" },
      { href: "sources.html", lib: "Méthode et sources", mots: "données catalogue licence" },
      { href: "methodologie.html", lib: "Méthodologie du chiffrage", mots: "méthode chiffrage programmes candidats fiches incertitude étages hypothèses" },
      { href: "regles.html", lib: "Règles économiques", mots: "multiplicateur élasticité comportements effet croissance rendement impôt économie méthode chiffrage" },
      { href: "lexique.html", lib: "Lexique", mots: "définitions vocabulaire" },
      { href: "mentions.html", lib: "Mentions légales et licence", mots: "contact" },
    ]],
  ];
  // Une page par politique publique (COFOG), dans sa propre rubrique
  const POLITIQUES = DIVISIONS.map((d) => ({ href: `fonction.html?f=${d}`, lib: COFOG[d], mots: "politique publique" }));
  const PAGES = [...RUBRIQUES.flatMap(([, ps]) => ps), ...POLITIQUES];
  const norm = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  function navigation() {
    const ici = location.pathname.split("/").pop() || "index.html";
    const f = new URLSearchParams(location.search).get("f");
    const courante = ici === "fonction.html" ? `fonction.html?f=${f}` : ici;
    const nav = document.createElement("nav");
    nav.className = "site-nav";
    nav.setAttribute("aria-label", "Menu principal");
    const groupes = [...RUBRIQUES, ["Politiques publiques", POLITIQUES]];
    // Une rubrique = un menu déroulant natif (<details>), utilisable au clavier sans script
    nav.innerHTML = `<a class="marque" href="index.html">Finances publiques</a>` +
      `<button type="button" class="menu-bouton" aria-expanded="false" aria-controls="menu-rubriques">Menu</button>` +
      `<div class="rubriques" id="menu-rubriques">` + groupes.map(([lib, ps]) => {
        const actif = ps.some((p) => p.href === courante);
        return `<details class="rubrique${actif ? " actif" : ""}"><summary>${lib}</summary><div class="sous-menu">` +
          ps.map((p) => `<a href="${p.href}"${p.href === courante ? ' aria-current="page"' : ""}>${p.lib}</a>`).join("") + "</div></details>";
      }).join("") + "</div>" +
      `<label class="theme-choix" title="Sinon, le site suit le réglage de votre système"><input type="checkbox" id="theme-sombre"> Mode sombre</label>` +
      `<button type="button" class="recherche-bouton" aria-haspopup="dialog" title="Rechercher (touche /)">Rechercher</button>`;
    document.body.prepend(nav);

    // Thème : choix mémorisé (clair / sombre) ; sans choix, on suit le système
    const caseTheme = nav.querySelector("#theme-sombre");
    const systemeSombre = matchMedia("(prefers-color-scheme: dark)");
    const majCase = () => { caseTheme.checked = (document.documentElement.dataset.theme ?? (systemeSombre.matches ? "sombre" : "clair")) === "sombre"; };
    majCase();
    systemeSombre.addEventListener("change", majCase);
    caseTheme.addEventListener("change", () => {
      const t = caseTheme.checked ? "sombre" : "clair";
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem("finsim.theme", t); } catch { /* navigation privée */ }
    });

    // Mobile : les rubriques se replient derrière le bouton « Menu »
    const bouton = nav.querySelector(".menu-bouton");
    bouton.addEventListener("click", () => {
      const ouvert = nav.classList.toggle("ouvert");
      bouton.setAttribute("aria-expanded", String(ouvert));
    });
    // Un seul sous-menu ouvert à la fois ; clic ailleurs ou Échap pour fermer
    const rubriques = [...nav.querySelectorAll("details.rubrique")];
    for (const d of rubriques) d.addEventListener("toggle", () => { if (d.open) for (const o of rubriques) if (o !== d) o.open = false; });
    document.addEventListener("click", (e) => { if (!nav.contains(e.target)) for (const d of rubriques) d.open = false; });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const ouvert = rubriques.find((d) => d.open);
      if (ouvert) { ouvert.open = false; ouvert.querySelector("summary").focus(); }
    });
    recherche(nav.querySelector(".recherche-bouton"));
    filAriane(courante, groupes);
    piedDePage();

    // Lien d'évitement : au clavier, Tab puis Entrée saute le menu
    const main = document.querySelector("main");
    if (main) {
      main.id ||= "contenu";
      main.tabIndex = -1;
      const saut = document.createElement("a");
      saut.href = `#${main.id}`; saut.className = "evitement"; saut.textContent = "Aller au contenu";
      document.body.prepend(saut);
    }
  }

  // Fil d'Ariane au-dessus du titre : « Rubrique › Page », pour savoir où l'on est
  function filAriane(courante, groupes) {
    const h = document.querySelector("header.top > div");
    const g = groupes.find(([, ps]) => ps.some((p) => p.href === courante));
    if (!h || !g || courante === "index.html") return;
    const fil = document.createElement("nav");
    fil.className = "fil"; fil.setAttribute("aria-label", "Fil d'Ariane");
    fil.innerHTML = `<a href="index.html">Accueil</a> › <span>${g[0]}</span>`;
    h.prepend(fil);
  }

  // Pied de page commun : liens utiles et date des données, sous la mention de source propre à la page
  function piedDePage() {
    const pied = document.querySelector("body > footer");
    if (!pied || pied.querySelector(".pied-liens")) return;
    const liens = document.createElement("p");
    liens.className = "pied-liens";
    liens.innerHTML = `<a href="sources.html">Méthode et sources</a> · <a href="lexique.html">Lexique</a> · ` +
      `<a href="index-impots.html">Index des impôts</a> · <a href="mentions.html">Mentions légales</a> · ` +
      `<a href="https://github.com/quentinsrr/simulateur-finances-publiques" rel="noopener">Code source et signalement d'erreur</a>`;
    pied.append(liens);
  }

  // Recherche du site : pages, politiques publiques, termes du lexique, et renvoi vers l'index des impôts
  function recherche(bouton) {
    const dlg = document.createElement("dialog");
    dlg.className = "recherche";
    dlg.setAttribute("aria-label", "Rechercher dans le site");
    dlg.innerHTML = `<form method="dialog"><label>Rechercher une page, un impôt, une notion
      <input type="search" autocomplete="off" placeholder="retraites, TVA, dette, ma commune…"></label>
      <ul role="listbox"></ul><p class="hint">Entrée : ouvrir le premier résultat · Échap : fermer</p></form>`;
    document.body.append(dlg);
    const champ = dlg.querySelector("input"), liste = dlg.querySelector("ul");
    const afficher = () => {
      const q = norm(champ.value.trim());
      const mots = q.split(/\s+/).filter(Boolean);
      const res = q ? PAGES.filter((p) => mots.every((m) => norm(`${p.lib} ${p.mots}`).includes(m))).slice(0, 8) : PAGES.slice(0, 6);
      const impots = q ? [{ href: `index-impots.html?q=${encodeURIComponent(champ.value.trim())}`, lib: `Chercher « ${champ.value.trim()} » dans l'index des impôts et taxes` },
        { href: `lexique.html#`, lib: `Chercher « ${champ.value.trim()} » dans le lexique`, lexique: true }] : [];
      liste.innerHTML = [...res, ...impots].map((p) => `<li><a href="${p.href}"${p.lexique ? ' data-lexique="1"' : ""}>${p.lib}</a></li>`).join("");
    };
    champ.addEventListener("input", afficher);
    liste.addEventListener("click", (e) => {
      const a = e.target.closest("a[data-lexique]");
      if (a) { e.preventDefault(); location.href = `lexique.html?q=${encodeURIComponent(champ.value.trim())}`; }
    });
    dlg.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const a = liste.querySelector("a");
      if (a) a.click();
    });
    const ouvrir = () => { suivre("recherche"); champ.value = ""; afficher(); dlg.showModal(); champ.focus(); };
    bouton.addEventListener("click", ouvrir);
    document.addEventListener("keydown", (e) => {
      const cible = e.target.tagName;
      if (e.key === "/" && !dlg.open && !["INPUT", "TEXTAREA", "SELECT"].includes(cible)) { e.preventDefault(); ouvrir(); }
    });
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  }

  // Depuis le disque (file://), fetch est interdit : on lit data/bundle.js (window.FINSIM_DATA).
  async function getJSON(path) {
    const b = globalThis.FINSIM_DATA;
    if (b && path in b) return b[path];
    const r = await fetch(path);
    if (!r.ok) throw new Error(`${path} : HTTP ${r.status}`);
    return r.json();
  }

  /** Accès aux données Eurostat exportées (montants en millions d'euros). Avec `programme`
   * (fonction qui renvoie le programme appliqué ou null, voir basculeProgramme), chaque fonction
   * de la dépense et chaque prélèvement varient de la variation de leur poste, en points de PIB
   * de l'année ; une sous-fonction suit sa fonction, au prorata. */
  function apuHelpers(apu, programme = () => null) {
    const brut = (secteur, code, a) => apu.depenses[secteur]?.MIO_EUR?.[code]?.[a] ?? 0;
    const compteBrut = (item, a) => apu.comptes.MIO_EUR?.[item]?.[a] ?? 0;
    const pib = (a) => {
      const te = apu.comptes.MIO_EUR?.TE?.[a], pc = apu.comptes.PC_GDP?.TE?.[a];
      return te && pc ? (te / pc) * 100 : null;
    };
    const pop = (a) => apu.population[a] ?? null;
    const delta = (poste, a) => (programme()?.postes[poste] ?? 0) * (pib(a) ?? 0) / 100;
    const facteur = (div, a) => {
      const b = brut("S13", div, a), d = delta(div, a);
      return d && b > 0 ? Math.max(0, 1 + d / b) : 1;
    };
    const FONCTIONS = Array.from({ length: 10 }, (_, i) => `GF${String(i + 1).padStart(2, "0")}`);
    const dep = (secteur, code, a) => {
      if (!programme()) return brut(secteur, code, a);
      if (code === "TOTAL") return brut(secteur, code, a) + FONCTIONS.reduce((t, f) => t + brut(secteur, f, a) * (facteur(f, a) - 1), 0);
      return /^GF\d\d/.test(code) ? brut(secteur, code, a) * facteur(code.slice(0, 4), a) : brut(secteur, code, a);
    };
    // comptes : recettes par code (REC), dépenses totales, solde
    const RECETTES = { D211REC: ["D211"], D51A_C1REC: ["D51A"], D51B_C2REC: ["D51B"], D61REC: ["D61"],
      D2REC: ["D211", "D214", "D29"], D5REC: ["D51A", "D51B", "D59"], TR: ["D211", "D214", "D29", "D51A", "D51B", "D59", "D91", "D61"] };
    const compte = (item, a) => {
      if (!programme()) return compteBrut(item, a);
      const dRec = (codes) => codes.reduce((t, c) => t + delta(c, a), 0);
      const dDep = () => FONCTIONS.reduce((t, f) => t + delta(f, a), 0);
      if (RECETTES[item]) return compteBrut(item, a) + dRec(RECETTES[item]);
      if (item === "TE") return compteBrut(item, a) + dDep();
      if (item === "B9") return compteBrut(item, a) + dRec(RECETTES.TR) - dDep();
      return compteBrut(item, a);
    };
    return { dep, compte, pib, pop };
  }

  const nf = (v, d) => v.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d });

  /** Formateur selon l'unité choisie : "md" (Md€), "pib" (% du PIB), "hab" (€ par habitant). */
  // --- Euros constants ------------------------------------------------------------------------
  // Indice de prix du PIB (Insee, macro.json) : une valeur de l'année a vaut v × prix[base] / prix[a]
  // en euros de l'année de base (la dernière année de la série qui a un indice).
  let prixPib;
  const chargerPrix = () => (prixPib ??= getJSON("data/macro.json").then((m) => m?.prix_pib ?? null).catch(() => null));

  /**
   * Case « en euros constants » placée juste avant `box`. dessiner(conv, suffixe) est appelé tout de
   * suite puis à chaque changement : conv(valeurs, annees) renvoie la série convertie (ou telle
   * quelle si la case est décochée), suffixe le complément de titre (« en euros de 2024 » ou "").
   */
  async function eurosConstants(box, dessiner) {
    const prix = await chargerPrix();
    box.__dessiner = dessiner;
    let lab = box.previousElementSibling?.classList.contains("case-constants") ? box.previousElementSibling : null;
    if (!lab && prix) {
      lab = document.createElement("label");
      lab.className = "case case-constants";
      lab.innerHTML = '<input type="checkbox"> <span>En euros constants (inflation retirée)</span>';
      box.before(lab);
      lab.querySelector("input").addEventListener("change", () => box.__trace());
    }
    box.__trace = () => {
      const actif = !!lab?.querySelector("input").checked;
      let base = null;
      const conv = (valeurs, annees) => {
        if (!actif) return valeurs;
        base = annees.map(String).filter((a) => prix?.[a]).pop();
        return valeurs.map((v, i) => (v == null || !prix?.[annees[i]] || !base ? null : (v * prix[base]) / prix[annees[i]]));
      };
      box.__dessiner(conv, () => (actif && base ? `en euros constants de ${base}` : "en euros courants"));
      if (lab && base) lab.querySelector("span").textContent = `En euros constants de ${base} (inflation retirée)`;
    };
    box.__trace();
  }

  function formateur(unite, annee, h) {
    const pib = h.pib(annee), pop = h.pop(annee);
    if (unite === "pib" && pib) return (v) => `${nf((v / pib) * 100, v / pib < 0.001 ? 2 : 1)} % du PIB`;
    if (unite === "hab" && pop) return (v) => `${nf((v * 1e6) / pop, 0)} €/hab.`;
    return (v) => (Math.abs(v) >= 1000 ? `${nf(v / 1000, 1)} Md€` : `${nf(v, 0)} M€`);
  }

  function erreur(err) {
    const main = document.querySelector("main");
    document.documentElement.dataset.erreurJs = `données : ${err.message}`;
    main.innerHTML = `<p class="error">Impossible de charger les données : ${err.message}. Lancez <code>finsim all</code>.</p>`;
  }

  /** Sélecteurs année / unité ; appelle rendre() à chaque changement et garde l'état dans l'URL. */
  // Rend une page deux fois quand un programme est appliqué : sans (valeurs de référence
  // mémorisées par les graphiques), puis avec.
  function avantApres(dessiner) {
    const P = globalThis.FinsimProgramme;
    const bascule = document.querySelector(".bascule-programme:not([hidden]) input[value='1']");
    if (P) P.applique = false;
    let avant = null;
    if (P?.courant && bascule?.checked) {
      P.reference = true;
      try { dessiner(); avant = [...document.querySelectorAll("#kpis .kpi .kpi-v")].map((e) => e.textContent); } finally { P.reference = false; }
      P.applique = true;
    }
    dessiner();
    // indicateurs : rappel de la valeur d'aujourd'hui sous la valeur avec le programme
    if (avant) document.querySelectorAll("#kpis .kpi").forEach((k, i) => {
      const v = k.querySelector(".kpi-v");
      if (v && avant[i] != null && avant[i] !== v.textContent) {
        const n = document.createElement("div");
        n.className = "kpi-n";
        n.innerHTML = `<b>Aujourd'hui : ${avant[i]}</b>`;
        v.after(n);
      }
    });
  }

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
      avantApres(() => rendre(selA.value, selU.value));
    };
    selA.addEventListener("change", maj);
    selU.addEventListener("change", maj);
    surLargeur(() => rendre(selA.value, selU.value));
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
      // Tableaux défilants : atteignables au clavier et nommés pour les lecteurs d'écran
      for (const w of document.querySelectorAll(".table-wrap:not([tabindex])")) {
        w.tabIndex = 0; w.setAttribute("role", "region");
        w.setAttribute("aria-label", w.closest(".card")?.querySelector("h2")?.textContent || "Tableau");
      }
      for (const card of document.querySelectorAll("main .card")) {
        if (card.querySelector(":scope > button.csv") || !(card.querySelector("table tbody tr") || [...card.querySelectorAll(".chart-box")].some((b) => b.__donnees))) continue;
        const b = document.createElement("button");
        b.type = "button"; b.className = "csv"; b.textContent = "CSV";
        b.title = "Télécharger les données de ce bloc (CSV)";
        b.addEventListener("click", () => {
          suivre("csv", { page: location.pathname.split("/").pop() || "index.html", bloc: titre(card).slice(0, 80) });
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

  // Événement de mesure d'audience (sans effet si Umami n'est pas chargé ou est bloqué)
  function suivre(nom, donnees) { try { window.umami?.track?.(nom, donnees); } catch { /* bloqué */ } }

  // « Copier le lien » : l'URL de chaque page porte ses réglages (année, unité, indicateur…)
  function boutonLien() {
    const zone = document.querySelector("header.top");
    if (!zone) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "lien"; b.textContent = "Copier le lien";
    b.title = "Copier l'adresse de cette vue, avec ses réglages";
    b.addEventListener("click", async () => {
      suivre("lien_copie", { page: location.pathname.split("/").pop() || "index.html" });
      try { await navigator.clipboard.writeText(location.href); b.textContent = "Lien copié"; } catch { b.textContent = "Copie refusée"; }
      setTimeout(() => { b.textContent = "Copier le lien"; }, 2000);
    });
    zone.append(b);
  }

  // Redessine après un redimensionnement, une seule fois quand il se termine et seulement si la
  // largeur change (sur mobile, la barre d'adresse qui se masque change la hauteur à chaque défilement)
  function surLargeur(fn) {
    let w = window.innerWidth, t;
    window.addEventListener("resize", () => {
      clearTimeout(t);
      t = setTimeout(() => { if (window.innerWidth !== w) { w = window.innerWidth; fn(); } }, 150);
    });
  }

  // « Ma part » : la répartition de la dépense lue de cinq façons. Pour 100 € et en % sont la même
  // chose ; les autres ramènent les montants réels à une échelle personnelle, sans estimation :
  // par habitant (population Insee/Eurostat), en jours de mon salaire brut, ou en répartissant
  // ce que je paie moi-même (montant saisi, lu sur ma fiche de paie et mon avis d'impôt).
  // postes : [{ lib, v (M€), href? }] ; total, recettes en M€ ; pop en habitants.
  const MESURES = [["cent", "Pour 100 €"], ["reel", "Total réel"], ["hab", "Par habitant"], ["salaire", "Mon salaire brut"], ["impots", "Mes impôts et cotisations"]];
  // SMIC brut mensuel, 35 h, au 1er décembre 2026 (Insee, série 000879877) : borne basse du curseur
  const SMIC_BRUT = 1897;
  function repartition(zone, { postes, total, recettes, pop, annee }) {
    const lire = (k, d) => { try { return localStorage.getItem(`finsim.part.${k}`) ?? d; } catch { return d; } };
    const ecrire = (k, v) => { try { localStorage.setItem(`finsim.part.${k}`, v); } catch { /* navigation privée */ } };
    let mesure = new URLSearchParams(location.search).get("part") ?? lire("mesure", "cent"); // ?part= pour partager une lecture
    if (!MESURES.some(([k]) => k === mesure) || (!pop && mesure !== "cent" && mesure !== "reel")) mesure = "cent";
    const id = zone.id || "part";
    zone.innerHTML = `<div class="choix-graphique"><fieldset class="seg"><legend>Lire en</legend>${MESURES.filter(([k]) => pop || k === "cent" || k === "reel")
      .map(([k, l]) => `<label><input type="radio" name="${id}-mesure" value="${k}"${k === mesure ? " checked" : ""}><span>${l}</span></label>`).join("")}</fieldset>` +
      `<div class="saisie curseur" data-pour="salaire"><label for="${id}-curseur">Salaire brut mensuel</label><span class="curseur-ligne"><span>SMIC</span><input type="range" aria-label="Salaire brut mensuel, du SMIC à 10 000 €" id="${id}-curseur" min="${SMIC_BRUT}" max="10000" step="1" data-curseur value="${Math.min(10000, Math.max(SMIC_BRUT, +lire("salaire", "2500")))}"><span>10 000 €</span></span>` +
      `<label class="au-dela">ou saisis le montant (au-delà de 10 000 € possible) <input type="number" min="0" step="50" inputmode="numeric" data-k="salaire" value="${lire("salaire", "2500")}"> €</label>` +
      `<span class="foyer"><label>Foyer <select data-k="couple"><option value="0"${lire("couple", "0") === "0" ? " selected" : ""}>seul</option><option value="1"${lire("couple", "0") === "1" ? " selected" : ""}>en couple (marié ou pacsé)</option></select></label>` +
      `<label>Enfants à charge <input type="number" min="0" max="8" step="1" data-k="enfants" value="${lire("enfants", "0")}"></label>` +
      `<label data-conjoint>Salaire brut mensuel du conjoint (€) <input type="number" min="0" step="50" data-k="conjoint" value="${lire("conjoint", "0")}"></label></span></div>` +
      `<label class="saisie" data-pour="impots">Ce que je paie par an (€) <input type="number" min="0" step="100" inputmode="numeric" data-k="impots" value="${lire("impots", "10000")}"></label></div>` +
      `<p class="part-titre"></p><div class="part-barres"></div><p class="hint part-note"></p>` +
      (pop ? `<div class="invisible"><h3>Ramener une dépense à l'échelle de chacun</h3><p class="hint">Entrez le coût annuel d'une mesure, d'un projet ou d'un poste ci-dessus.</p>` +
        `<label class="saisie-libre">Une dépense de <input type="number" min="0" step="any" inputmode="decimal" data-k="montant" value="${lire("montant", "1")}"> <select data-k="unite">${[["1e6", "M€"], ["1e9", "Md€"]].map(([v, l]) => `<option value="${v}"${lire("unite", "1e9") === v ? " selected" : ""}>${l}</option>`).join("")}</select> par an</label><ul class="invisible-res"></ul></div>` : "");
    const tri = [...postes].sort((x, y) => y.v - x.v), max = tri[0]?.v || 1;
    const eur = (x, d = 0) => `${nf(x, d)} €`;
    function dessiner() {
      const salaire = +zone.querySelector('[data-k="salaire"]').value || 0, impots = +zone.querySelector('[data-k="impots"]').value || 0;
      zone.querySelectorAll(".saisie").forEach((l) => { l.hidden = l.dataset.pour !== mesure; });
      const parHab = (v) => (v * 1e6) / pop, jour = (salaire * 12) / 365;
      const couple = zone.querySelector('[data-k="couple"]').value === "1", enfants = Math.max(0, Math.round(+zone.querySelector('[data-k="enfants"]').value || 0));
      zone.querySelector("[data-conjoint]").hidden = !couple;
      const P = globalThis.FinsimPrelevements;
      const f = P && salaire ? P.foyer({ salaires: [salaire, couple ? +zone.querySelector('[data-k="conjoint"]').value || 0 : 0], couple, enfants }) : null;
      const personnes = (couple ? 2 : 1) + enfants;
      const M = {
        cent: [(v) => eur((v / total) * 100, 1), `Sur 100 € de dépense publique en ${annee}`, "Pour 100 € ou en % : c'est la même lecture (12 € = 12 %)."],
        reel: [(v) => v >= 1e5 ? `${nf(v / 1e3, 0)} Md€` : `${nf(v / 1e3, 1)} Md€`, `${nf(total / 1e3, 0)} milliards d'euros dépensés en ${annee}`, "Montants consolidés de l'ensemble des administrations publiques (État, collectivités, Sécurité sociale)."],
        hab: [(v) => eur(parHab(v)), `${eur(parHab(total))} par habitant en ${annee}, soit ${eur(parHab(total) / 12)} par mois`, "Par habitant, nourrissons et retraités compris."],
        salaire: f ? [(v) => eur((v / total) * f.total), `Ton foyer paie ${eur(f.total)} par an : ${nf(f.tauxReel * 100, 0)} % de ce que coûte son travail. Tu travailles ${nf(f.tauxReel * 365, 0)} jours par an pour les administrations publiques.`,
          `Détail par an : cotisations salariales ${eur(f.cotisationsSalariales)}, cotisations patronales ${eur(f.cotisationsPatronales)} (après ${eur(f.rgdu)} d'allègement RGDU), CSG et CRDS ${eur(f.csgCrds)}, impôt sur le revenu ${eur(f.impotRevenu)} (${nf(f.parts, 1)} parts), TVA et accises estimées ${eur(f.consommation)}. ` +
          `Coût employeur ${eur(f.cout)}, net perçu ${eur(f.net)}. En face, la dépense publique moyenne pour ${personnes} personne(s) est de ${eur(parHab(total) * personnes)} par an. ` +
          `Barèmes 2026 (Urssaf, impots.gouv.fr) : salarié du privé non-cadre, entreprise de 11 à 49 salariés ; hors AT/MP, mutuelle et prévoyance, taxe foncière ; prime d'activité et allocations non déduites. TVA : taux apparent ${nf(P.TAUX_CONSO * 100, 1)} % de la consommation, épargne ${nf(P.TAUX_EPARGNE * 100, 1)} % (Insee), une estimation.`]
          : [() => "–", "Saisis ton salaire brut mensuel", ""],
        impots: [(v) => eur((v / total) * impots), impots ? `Où vont tes ${eur(impots)} par an` : "Saisis le total que tu paies par an",
          `Additionne cotisations salariales et patronales (fiche de paie), CSG, impôt sur le revenu, TVA estimée, taxe foncière… Ils sont répartis comme la dépense publique.${recettes && total > recettes && impots ? ` Comme ${nf((1 - recettes / total) * 100, 0)} % de la dépense est financée par l'emprunt, ${eur(impots * (total / recettes - 1))} de plus sont empruntés pour chaque contribuable dans ton cas, à rembourser plus tard.` : ""}`],
      }[mesure];
      const res = zone.querySelector(".invisible-res");
      if (res) {
        const m = (+zone.querySelector('[data-k="montant"]').value || 0) * +zone.querySelector('[data-k="unite"]').value, h = m / pop;
        res.innerHTML = m ? [
          `<b>${eur(h, h < 10 ? 2 : 0)}</b> par habitant et par an, soit <b>${eur(h * 2.2, h < 10 ? 2 : 0)}</b> pour un ménage moyen de 2,2 personnes (Insee)`,
          salaire ? `<b>${nf(h / jour, h / jour < 10 ? 1 : 0)} jour(s)</b> de ton salaire brut (${eur(salaire)} par mois, modifiable dans « Mon salaire brut ») ; ${nf((h * 2.2) / jour, 1)} pour un ménage` : "",
          `<b>${nf((m / 1e6 / total) * 100, 2)} %</b> de la dépense publique de ${annee}`,
          `sur 10 ans, <b>${nf((m * 10) / 1e9, 1)} Md€</b>, soit ${eur(h * 10)} par habitant, sans compter les intérêts si elle est financée par l'emprunt`,
        ].filter(Boolean).map((x) => `<li>${x}</li>`).join("") : "";
      }
      zone.querySelector(".part-titre").textContent = M[1];
      zone.querySelector(".part-note").textContent = M[2];
      zone.querySelector(".part-barres").innerHTML = tri.map((p) => `<${p.href ? `a href="${p.href}"` : "div"} class="cent-row"><span class="cent-lib">${p.lib}</span>` +
        `<span class="cent-bar"><i style="width:${(p.v / max) * 100}%"></i></span><b>${M[0](p.v)}</b></${p.href ? "a" : "div"}>`).join("");
    }
    zone.finsimPart?.abort(); // la page redessine à chaque changement d'année : un seul jeu d'écouteurs
    const ctl = new AbortController(), signal = ctl.signal;
    zone.finsimPart = ctl;
    zone.addEventListener("change", (e) => { if (e.target.name === `${id}-mesure`) { mesure = e.target.value; ecrire("mesure", mesure); } dessiner(); }, { signal });
    zone.addEventListener("input", (e) => {
      const champ = zone.querySelector('[data-k="salaire"]'), curseur = zone.querySelector("[data-curseur]");
      if (e.target === curseur) {
        // Pas de 50 € arrondis sur des montants ronds ; collé au SMIC exact près de la borne basse
        const x = +curseur.value, v = x < SMIC_BRUT + 25 ? SMIC_BRUT : Math.min(10000, Math.round(x / 50) * 50);
        champ.value = v; ecrire("salaire", v); dessiner(); return;
      }
      if (e.target === champ) curseur.value = Math.min(10000, Math.max(SMIC_BRUT, +champ.value || 0));
      if (e.target.dataset.k) { ecrire(e.target.dataset.k, e.target.value); dessiner(); } }, { signal });
    dessiner();
  }

  try { const t = localStorage.getItem("finsim.theme"); if (t === "clair" || t === "sombre") document.documentElement.dataset.theme = t; } catch { /* navigation privée */ }

  // Bascule « Aujourd'hui / Avec le programme » au-dessus d'un graphique : visible quand un
  // programme est choisi dans l'encart « Politique affichée » (encart-programme.js). Renvoie une
  // fonction qui donne le programme à appliquer ({ nom, postes : points de PIB par code GF ou D })
  // ou null.
  let nBascules = 0;
  function basculeProgramme(cible, redessiner) {
    const nom = `bascule-programme-${++nBascules}`;
    const div = document.createElement("div");
    div.className = "toolbar bascule-programme";
    div.hidden = true;
    div.innerHTML = `<label><input type="radio" name="${nom}" value="0"> Aujourd'hui</label>
      <label><input type="radio" name="${nom}" value="1" checked> Avec le programme de <b></b> (effet plein en 2032, rapporté à la taille de l'économie de l'année affichée)</label>`;
    cible.before(div);
    const etat = () => {
      const P = globalThis.FinsimProgramme, c = P?.courant;
      return c && !P.reference && div.querySelector('input[value="1"]').checked ? c : null;
    };
    document.addEventListener("finsim:programme", () => {
      const c = globalThis.FinsimProgramme?.courant;
      div.hidden = !c;
      if (c) { div.querySelector("b").textContent = c.nom; div.querySelector('input[value="1"]').checked = true; }
      redessiner();
    });
    div.addEventListener("change", redessiner);
    return etat;
  }

  // Branche la bascule en tête des contrôles Année / Unité d'une page des comptes publics
  function programmeDesControles() {
    const selA = document.getElementById("annee");
    return basculeProgramme(selA.closest(".toolbar") ?? selA.parentElement, () => selA.dispatchEvent(new Event("change")));
  }

  globalThis.FinsimCommun = { avantApres, basculeProgramme, programmeDesControles, suivre, navigation, surLargeur, getJSON, apuHelpers, formateur, erreur, controles, nf, repartition, eurosConstants };
  // Toute erreur JavaScript est notée sur <html data-erreur-js> : les tests de pages la détectent
  const noter = (msg) => { document.documentElement.dataset.erreurJs = String(msg).slice(0, 300); };
  window.addEventListener("error", (e) => noter(e.message));
  window.addEventListener("unhandledrejection", (e) => noter(e.reason?.message ?? e.reason));
  // Mesure d'audience Umami Cloud : sans cookie, sur le site publié seulement (pas en local ni en test)
  const UMAMI_ID = "11a44d0d-35cf-48c7-bcc8-19682ba9cfa3";
  if (UMAMI_ID && location.hostname === "quentinsrr.github.io") {
    const sc = document.createElement("script");
    sc.defer = true; sc.src = "https://cloud.umami.is/script.js"; sc.dataset.websiteId = UMAMI_ID;
    document.head.append(sc);
  }
  navigation();
  boutonLien();
  boutonsCsv();
  // Encart « programmes 2027 » : chargé à part, seulement sur les pages thématiques qui le listent
  if (!document.querySelector('script[src$="encart-programme.js"]')) {
    const sc = document.createElement("script");
    sc.src = (document.querySelector('script[src*="commun.js"]')?.getAttribute("src") ?? "js/commun.js").replace("commun.js", "encart-programme.js");
    document.body.append(sc);
  }
  // ?audit : les tests de pages lisent la largeur du document (débordement horizontal sur mobile)
  if (new URLSearchParams(location.search).has("audit")) {
    setTimeout(() => { const d = document.documentElement; d.dataset.largeur = `${d.scrollWidth}/${d.clientWidth}`; }, 3000);
  }
})();
