// Page « Index des impôts et taxes » : trois listes officielles, recherche et fiches dépliables.
(() => {
  const { getJSON, erreur, nf, surLargeur } = globalThis.FinsimCommun;
  const { graphique } = globalThis.FinsimCharts;
  const definition = globalThis.FinsimImpotsDef;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const PAS = 60;
  const params = new URLSearchParams(location.search);
  let fiches = [], visibles = PAS;

  // Montant en euros -> texte lisible (Md€ ou M€)
  const euros = (v) => v == null ? "–" : Math.abs(v) >= 1e9 ? `${nf(v / 1e9, 1)} Md€` : Math.abs(v) >= 1e6 ? `${nf(v / 1e6, 1)} M€` : `${nf(v / 1e3, 0)} k€`;
  const LISTES = { insee: ["Grand impôt", "reel"], affectees: ["Taxe affectée", "proj"], hors_po: ["Hors prélèvements obligatoires", "alerte"], niches: ["Niche fiscale", "estim"] };
  const NATURE = { quasi_prelevement: "Quasi-prélèvement : obligation légale, au profit d'un organisme privé ou hors budget", redevance: "Redevance : prix réglementé d'un service en monopole", sanction: "Sanction : amende pour infraction" };
  const FIAB = { officielle: "source officielle", organisme: "chiffre du collecteur", estimation: "estimation ou chiffre ancien" };

  function construire(d) {
    const out = [];
    const ins = d.insee;
    if (ins) {
      const der = ins.annees[ins.annees.length - 1];
      let cat = "";
      for (const l of ins.lignes) {
        if (l.niv === 0) cat = l.lib;
        if (l.niv !== 1 || l.lib.startsWith("Crédits d'impôt")) continue;
        const ans = Object.keys(l.v).sort();
        const dernier = ans[ans.length - 1];
        out.push({
          liste: "insee", nom: l.lib.replace(/\s*\(\*+\)/g, ""), montant: (l.v[der] ?? 0) * 1e9, annee: der,
          def: definition(l.lib), detail: `Catégorie : ${cat.replace(/\s*\([^)]*\)$/, "")}.`,
          serie: ans.filter((a) => +a >= +der - 10).map((a) => `${a} : ${nf(l.v[a], 1)} Md€`).join(" · "),
          note: dernier !== der ? `Dernière valeur connue : ${dernier}.` : "",
        });
      }
    }
    const aff = d.affectees;
    if (aff) {
      for (const t of aff.taxes) {
        const benef = t.benef.filter((b) => b.nom);
        out.push({
          liste: "affectees", nom: t.lib, montant: t.m[aff.annee] ?? null, annee: aff.annee,
          def: `Taxe affectée à ${benef.length > 1 ? `${benef.length} bénéficiaires` : esc(benef[0]?.nom || "un organisme")}${benef[0]?.secteur ? ` (${esc(benef[0].secteur.toLowerCase())})` : ""}.`,
          detail: benef.length > 1 ? `Répartition ${aff.annee} : ${benef.map((b) => `${esc(b.nom)} ${euros(b.m)}`).join(" ; ")}.` : "",
          serie: Object.keys(t.m).sort().map((a) => `${a} : ${euros(t.m[a])}`).join(" · "),
          note: t.ref ? `Référence juridique : ${esc(t.ref)}.` : "", cherche: benef.map((b) => b.nom).join(" "),
        });
      }
    }
    for (const h of d.hors_po ?? []) {
      out.push({
        liste: "hors_po", nom: h.nom, montant: h.montant, annee: h.annee, def: esc(h.definition),
        detail: `${NATURE[h.nature]}. Perçu par : ${esc(h.collecteur)}.`,
        serie: `Source (${FIAB[h.fiabilite]}) : <a href="${esc(h.url)}" rel="noopener">${esc(h.source)}</a>`,
        note: "", cherche: h.collecteur,
      });
    }
    const ni = d.niches;
    if (ni) {
      const ref = ni.annee - 2;
      for (const n of ni.niches) {
        out.push({
          liste: "niches", nom: n.lib, montant: n.m[ref] ?? null, annee: ref,
          def: `Niche fiscale sur ${esc(n.impot ? n.impot.charAt(0).toLowerCase() + n.impot.slice(1) : "un impôt")} : manque à gagner estimé pour l'État.`,
          detail: n.mission ? `Rattachée à la politique « ${esc(n.mission)} ».` : "",
          serie: Object.keys(n.m).sort().map((a) => `${a}${+a > ref ? " (prévision)" : ""} : ${euros(n.m[a])}`).join(" · ") || (n.note === "ε" ? "Moins de 0,5 M€" : "Non chiffrée"),
          note: n.code ? `Code de la dépense fiscale : ${esc(n.code)}.` : "", cherche: n.impot,
        });
      }
    }
    for (const f of out) f.texte = norm(`${f.nom} ${f.def} ${f.cherche ?? ""} ${f.note}`);
    return out;
  }

  function kpis(d) {
    const ins = d.insee, der = ins?.annees[ins.annees.length - 1];
    const aff = d.affectees, ni = d.niches;
    const total = (xs) => xs.reduce((s, x) => s + (x ?? 0), 0);
    $("kpis").innerHTML = [
      ins && ["Prélèvements obligatoires · " + der, `${nf(ins.po[der], 0)} Md€`, `${fiches.filter((f) => f.liste === "insee").length} grandes lignes (Insee)`],
      aff && [`Taxes affectées · ${aff.annee}`, euros(total(aff.taxes.map((t) => t.m[aff.annee]))), `${aff.taxes.length} taxes, souvent des fractions de grands impôts`],
      d.hors_po && ["Hors prélèvements obligatoires", euros(total(d.hors_po.map((h) => h.montant))), `${d.hors_po.length} prélèvements imposés par la loi, années diverses`],
      ni && [`Niches fiscales · ${ni.annee - 2}`, euros(total(ni.niches.map((n) => n.m[ni.annee - 2]))), `${ni.niches.length} dépenses fiscales : coût estimé`],
      ["Dans cet index", nf(fiches.length, 0), "fiches, avec définition et montant"],
    ].filter(Boolean).map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");
  }

  function top(d) {
    const ins = d.insee;
    if (!ins) return;
    const der = ins.annees[ins.annees.length - 1];
    const tous = ins.lignes.filter((x) => x.niv === 1 && !x.lib.startsWith("Crédits d'impôt") && !x.lib.startsWith("Cotisations") && x.v[der] > 0)
      .sort((a, b) => b.v[der] - a.v[der]);
    const l = tous.slice(0, 15);
    const total = tous.reduce((t, x) => t + x.v[der], 0);
    $("titre-top").textContent = `Les 15 impôts qui rapportent le plus (${der}, en milliards d'euros)`;
    graphique($("top"), { total, resteNb: tous.length - l.length, autresLib: "Autres impôts", libelles: l.map((x) => x.lib.replace(/\s*\(\*+\)/g, "").replace(/, avant crédits d'impôt/, "")), fmt: (x) => `${nf(x, 1)} Md€`, series: [{ nom: `${der}`, cls: "c1", valeurs: l.map((x) => x.v[der]) }] });
  }

  function afficher() {
    const q = norm($("q").value.trim()), liste = $("liste").value, tri = $("tri").value;
    const res = fiches.filter((f) => (liste === "tout" || f.liste === liste) && (!q || q.split(/\s+/).every((m) => f.texte.includes(m))))
      .sort(tri === "nom" ? (a, b) => a.nom.localeCompare(b.nom, "fr") : (a, b) => Math.abs(b.montant ?? 0) - Math.abs(a.montant ?? 0));
    $("compte").textContent = `${nf(res.length, 0)} résultat${res.length > 1 ? "s" : ""}${res.length > visibles ? `, ${visibles} affichés` : ""}.`;
    $("resultats").innerHTML = res.slice(0, visibles).map((f) => `<details class="fiche"><summary><span class="fiche-nom">${esc(f.nom)}</span>` +
      `<span class="badge ${LISTES[f.liste][1]}">${LISTES[f.liste][0]}</span><span class="fiche-m">${euros(f.montant)}${f.montant != null ? ` <small>${f.annee}</small>` : ""}</span></summary>` +
      `<div class="fiche-corps">${f.def ? `<p>${f.def}</p>` : ""}${f.detail ? `<p>${f.detail}</p>` : ""}<p class="hint">${f.serie}</p>${f.note ? `<p class="hint">${f.note}</p>` : ""}</div></details>`).join("");
    $("plus").hidden = res.length <= visibles;
    const p = new URLSearchParams();
    if (q) p.set("q", $("q").value.trim());
    if (liste !== "tout") p.set("liste", liste);
    if (tri !== "montant") p.set("tri", tri);
    history.replaceState(null, "", p.size ? `?${p}` : location.pathname);
  }

  getJSON("data/impots.json").then((d) => {
    fiches = construire(d);
    if (params.get("q")) $("q").value = params.get("q");
    if (LISTES[params.get("liste")]) $("liste").value = params.get("liste");
    if (params.get("tri") === "nom") $("tri").value = "nom";
    kpis(d); top(d); afficher();
    let t;
    $("q").addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { visibles = PAS; afficher(); }, 150); });
    for (const id of ["liste", "tri"]) $(id).addEventListener("change", () => { visibles = PAS; afficher(); });
    $("plus").addEventListener("click", () => { visibles += PAS * 2; afficher(); });
    surLargeur(() => top(d));
  }).catch(erreur);
})();
