// Page « Droits de succession » : héritiers saisis à la main, calcul au barème (js/succession.js).
(() => {
  const { getJSON, nf } = globalThis.FinsimCommun;
  const { LIENS, heritier, actifNet } = globalThis.FinsimSuccession;
  const $ = (id) => document.getElementById(id);
  const eur = (x) => `${nf(Math.round(x), 0)} €`;
  const pct = (x) => `${nf(x * 100, 1)} %`;

  const PRESETS = {
    enfants: [{ lien: "enfant", pct: 50 }, { lien: "enfant", pct: 50 }],
    // Conjoint : un quart en pleine propriété (option légale en présence d'enfants communs)
    conjoint: [{ lien: "conjoint", pct: 25 }, { lien: "enfant", pct: 37.5 }, { lien: "enfant", pct: 37.5 }],
    fratrie: [{ lien: "frere", pct: 50 }, { lien: "neveu", pct: 50 }],
  };
  let lignes = PRESETS.enfants.map((x) => ({ ...x }));

  // Dévolution légale, sans testament (Code civil, art. 734 à 757), simplifiée :
  // conjoint + enfants : 1/4 en pleine propriété au conjoint (option la plus courante quand les
  // enfants sont communs), 3/4 aux enfants à parts égales ; conjoint sans enfant : tout au
  // conjoint (les parents, qui auraient 1/4 chacun, ne sont pas distingués ici) ; sinon les
  // enfants, à défaut frères, sœurs et neveux (un neveu = une souche), à défaut les autres
  // parents. Une personne sans lien de parenté n'hérite que par testament.
  function partsLegales(ls) {
    const n = (lien) => ls.filter((l) => l.lien === lien).length;
    const conj = n("conjoint") > 0, enf = n("enfant");
    const freres = n("frere") + n("neveu"), autres = n("parent4");
    const pour = (l) => {
      if (l.lien === "conjoint") return enf ? 25 / n("conjoint") : 100 / n("conjoint");
      if (l.lien === "enfant") return (conj ? 75 : 100) / enf;
      if (conj || enf) return 0;
      if (l.lien === "frere" || l.lien === "neveu") return 100 / freres;
      if (l.lien === "parent4" && !freres) return 100 / autres;
      return 0;
    };
    return ls.map((l) => Math.round(pour(l) * 100) / 100);
  }
  const auto = () => $("legal").checked;
  function appliquerLoi() {
    if (!auto()) return;
    partsLegales(lignes).forEach((p, i) => { lignes[i].pct = p; });
  }

  const champ = (i, k, v, attrs = "") => `<input type="number" min="0" ${attrs} data-i="${i}" data-k="${k}" value="${v ?? 0}" aria-label="${k}">`;
  function tableHeritiers() {
    appliquerLoi();
    $("heritiers").innerHTML = "<thead><tr><th>Héritier</th><th>Lien avec le défunt</th><th>Part de la succession (%)</th><th>Donations reçues depuis 15 ans (€)</th><th>Assurance-vie, primes avant 70 ans (€)</th><th>Handicap</th><th></th></tr></thead><tbody>" +
      lignes.map((l, i) => `<tr><th scope="row">${i + 1}</th>` +
        `<td><select data-i="${i}" data-k="lien" aria-label="Lien de l'héritier ${i + 1}">${Object.entries(LIENS).map(([k, x]) => `<option value="${k}"${k === l.lien ? " selected" : ""}>${x.lib}</option>`).join("")}</select></td>` +
        `<td>${champ(i, "pct", l.pct, `max="100" step="any"${auto() ? " readonly" : ""}`)}</td><td>${champ(i, "donations", l.donations, 'step="1000"')}</td><td>${champ(i, "assuranceVie", l.assuranceVie, 'step="1000"')}</td>` +
        `<td><input type="checkbox" data-i="${i}" data-k="handicap"${l.handicap ? " checked" : ""} aria-label="Héritier ${i + 1} handicapé"></td>` +
        `<td><button type="button" data-suppr="${i}" aria-label="Retirer l'héritier ${i + 1}">Retirer</button></td></tr>`).join("") + "</tbody>";
  }

  function calculer() {
    const net = actifNet({ patrimoine: +$("patrimoine").value || 0, residence: +$("residence").value || 0, abattementRP: $("rp").checked, dettes: +$("dettes").value || 0 });
    const somme = lignes.reduce((t, l) => t + (+l.pct || 0), 0);
    $("total-parts").textContent = Math.abs(somme - 100) > 0.01 ? `Les parts totalisent ${nf(somme, 1)} % : ajustez-les pour arriver à 100 %.` : "";
    const res = lignes.map((l) => heritier({ lien: l.lien, part: net * (+l.pct || 0) / 100, donations: +l.donations || 0, handicap: l.handicap, assuranceVie: +l.assuranceVie || 0 }));
    const tot = (k) => res.reduce((t, r) => t + r[k], 0);
    $("resultat").innerHTML = "<thead><tr><th>Héritier</th><th>Reçoit (succession + assurance-vie)</th><th>Abattement</th><th>Part taxable</th><th>Droits</th><th>Taux effectif</th><th>Net reçu</th></tr></thead><tbody>" +
      res.map((r, i) => `<tr><th scope="row">${i + 1}. ${LIENS[r.lien].lib}</th><td>${eur(r.recu)}</td><td>${r.abattement == null ? "exonéré" : eur(r.abattement)}</td><td>${eur(r.taxable)}</td><td><b>${eur(r.total)}</b>${r.droitsAV ? ` <span class="hint">dont assurance-vie ${eur(r.droitsAV)}</span>` : ""}</td><td>${pct(r.tauxEffectif)}</td><td>${eur(r.net)}</td></tr>`).join("") +
      `<tr class="accent"><th scope="row">Total</th><td>${eur(tot("recu"))}</td><td></td><td>${eur(tot("taxable"))}</td><td><b>${eur(tot("total"))}</b></td><td>${pct(tot("recu") ? tot("total") / tot("recu") : 0)}</td><td>${eur(tot("net"))}</td></tr></tbody>`;
    $("kpis").innerHTML = [
      ["Actif net taxable", eur(net), "après dettes, frais funéraires et résidence principale"],
      ["Droits à payer", eur(tot("total")), `${pct(tot("recu") ? tot("total") / tot("recu") : 0)} de ce qui est transmis`],
      ["Net pour les héritiers", eur(tot("net")), `${lignes.length} héritier(s)`],
    ].concat(recettes ? [[`Recettes de l'État · ${recettes.a}`, `${nf(recettes.succ, 1)} Md€`, `droits de succession ; ${nf(recettes.tout, 1)} Md€ avec les donations (Insee)`]] : [])
      .map(([t, v, n]) => `<div class="kpi"><div class="kpi-t">${t}</div><div class="kpi-v">${v}</div><div class="kpi-n">${n}</div></div>`).join("");
  }

  function echelle() {
    const montants = [100000, 150000, 200000, 300000, 500000, 750000, 1000000, 2000000, 5000000];
    $("echelle").innerHTML = "<thead><tr><th>Part reçue par un enfant</th><th>Droits</th><th>Taux effectif</th><th>Net reçu</th></tr></thead><tbody>" +
      montants.map((m) => { const r = heritier({ lien: "enfant", part: m }); return `<tr><th scope="row">${eur(m)}</th><td>${eur(r.droits)}</td><td>${pct(r.tauxEffectif)}</td><td>${eur(r.net)}</td></tr>`; }).join("") + "</tbody>";
  }

  let recettes = null;
  document.querySelector("main").addEventListener("input", (e) => {
    const i = e.target.dataset.i, k = e.target.dataset.k;
    if (i != null && k) lignes[i][k] = e.target.type === "checkbox" ? e.target.checked : e.target.type === "number" ? +e.target.value : e.target.value;
    calculer();
  });
  document.querySelector("main").addEventListener("change", (e) => {
    if (e.target.id === "legal") { tableHeritiers(); calculer(); return; }
    if (e.target.dataset.k === "lien" || e.target.type === "checkbox") {
      lignes[e.target.dataset.i][e.target.dataset.k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
      if (e.target.dataset.k === "lien" && auto()) tableHeritiers();
      calculer();
    }
  });
  document.querySelector("main").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.preset) lignes = PRESETS[b.dataset.preset].map((x) => ({ ...x }));
    else if (b.id === "ajouter") lignes.push({ lien: "enfant", pct: 0 });
    else if (b.dataset.suppr != null) lignes.splice(+b.dataset.suppr, 1);
    else return;
    tableHeritiers(); calculer();
  });

  tableHeritiers(); echelle(); calculer();
  getJSON("data/impots.json").then((d) => {
    const L = d.insee.lignes, a = d.insee.annees.at(-1);
    const v = (re) => L.find((l) => re.test(l.lib))?.v?.[a];
    const tout = v(/^Droits de mutation à titre gratuit/), succ = v(/^dont sur successions/);
    if (tout != null && succ != null) { recettes = { a, tout, succ }; calculer(); }
  }).catch(() => {});
})();
