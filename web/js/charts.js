(() => {
  // Graphiques SVG minimalistes sans dépendance : courbes (réel plein, projection pointillée)
  // avec ligne de repère et infobulle au survol, et barres horizontales groupées.

  const NS = "http://www.w3.org/2000/svg";
  const el = (name, attrs = {}, parent) => {
    const n = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  };

  function formatEuros(v) {
    if (v === null || v === undefined || Number.isNaN(v)) return "–";
    const a = Math.abs(v);
    const f = (x, d) => x.toLocaleString("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: d });
    if (a >= 1e9) return `${f(v / 1e9, 1)} Md€`;
    if (a >= 1e6) return `${f(v / 1e6, 1)} M€`;
    if (a >= 1e3) return `${f(v / 1e3, 0)} k€`;
    return `${f(v, 0)} €`;
  }

  function niceTicks(min, max, n = 5) {
    if (min === max) { min -= 1; max += 1; }
    const step0 = (max - min) / n;
    const mag = 10 ** Math.floor(Math.log10(step0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0);
    const ticks = [];
    for (let t = Math.floor(min / step) * step; t <= max + step * 1e-9; t += step) ticks.push(t);
    if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
    return ticks;
  }

  function tooltip(container) {
    let tip = container.__tip;
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "tip";
      tip.hidden = true;
      // Infobulle au premier plan, hors du cadre du graphique : elle peut déborder sans créer
      // de barre de défilement (qui faisait sauter le graphique sous le curseur)
      tip.classList.add("tip-flottante");
      document.body.appendChild(tip);
      container.__tip = tip;
      // Placement final (après celui des gestionnaires des marques, qui écoutent avant en bulle)
      container.addEventListener("mousemove", (ev) => {
        if (tip.hidden) return;
        const x = ev.clientX + 14, y = ev.clientY + 14;
        tip.style.left = `${Math.max(4, Math.min(x, innerWidth - tip.offsetWidth - 4))}px`;
        tip.style.top = `${y + tip.offsetHeight > innerHeight - 4 ? ev.clientY - tip.offsetHeight - 10 : y}px`;
      });
      container.addEventListener("mouseleave", () => { tip.hidden = true; });
    }
    return tip;
  }

  /**
   * @param {HTMLElement} container
   * @param {{annees:number[], nReel:number, series:{nom:string, cls:string, valeurs:(number|null)[]}[], zero?:boolean}} opts
   */
  function lineChart(container, { annees, nReel = annees.length, series, zero = true, fmt = formatEuros, height = 240, refs = [] }) {
    container.querySelector("svg")?.remove();
    const W = container.clientWidth || 520, H = height;
    const m = { t: 14, r: 16, b: 28, l: 72 };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "chart" });
    container.prepend(svg);
    // Données exportables (bouton CSV) et résumé lu par les lecteurs d'écran
    container.__donnees = { entetes: ["Année", ...series.map((s) => s.nom)], lignes: annees.map((a, i) => [a, ...series.map((s) => s.valeurs[i])]) };
    const dernier = (s) => { for (let i = s.valeurs.length - 1; i >= 0; i--) if (s.valeurs[i] !== null) return `${s.nom} : ${fmt(s.valeurs[i])} en ${annees[i]}`; return s.nom; };
    svg.setAttribute("aria-label", `Courbes de ${annees[0]} à ${annees[annees.length - 1]}. ${series.map(dernier).join(" ; ")}.`);

    const vals = series.flatMap((s) => s.valeurs).filter((v) => v !== null);
    if (zero) vals.push(0);
    for (const r of refs) vals.push(r.v);
    const ticks = niceTicks(Math.min(...vals), Math.max(...vals));
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const x = (i) => m.l + (annees.length === 1 ? 0 : (i * (W - m.l - m.r)) / (annees.length - 1));
    const y = (v) => m.t + ((y1 - v) * (H - m.t - m.b)) / (y1 - y0);

    for (const t of ticks) {
      el("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: t === 0 ? "axis-zero" : "grid" }, svg);
      el("text", { x: m.l - 8, y: y(t) + 4, class: "tick", "text-anchor": "end" }, svg).textContent = fmt(t);
    }
    // seuils de référence (critères de Maastricht…) : trait pointillé et libellé à gauche
    for (const r of refs) {
      el("line", { x1: m.l, x2: W - m.r, y1: y(r.v), y2: y(r.v), class: "ref-line" }, svg);
      el("text", { x: m.l + 6, y: y(r.v) - 5, class: "ref-label" }, svg).textContent = r.lib;
    }
    // une année sur n quand la place manque (environ 44 px par étiquette)
    const pasX = Math.max(1, Math.ceil((annees.length * 44) / (W - m.l - m.r)));
    annees.forEach((a, i) => {
      const dernier = i === annees.length - 1;
      if (!dernier && (i % pasX || annees.length - 1 - i < pasX)) return;
      el("text", { x: x(i), y: H - 8, class: "tick", "text-anchor": "middle" }, svg).textContent = a;
    });
    // zone « projection »
    if (nReel < annees.length) {
      el("rect", { x: x(nReel - 1), y: m.t, width: x(annees.length - 1) - x(nReel - 1), height: H - m.t - m.b, class: "proj-zone" }, svg);
    }

    const labelsY = [];
    for (const s of series) {
      const pts = s.valeurs.map((v, i) => (v === null ? null : [x(i), y(v)]));
      const seg = (from, to) => pts.slice(from, to).filter(Boolean).map((p) => p.join(",")).join(" ");
      if (nReel > 1) el("polyline", { points: seg(0, nReel), class: `line ${s.cls}` }, svg);
      el("polyline", { points: seg(nReel - 1, pts.length), class: `line proj ${s.cls}` }, svg);
      // au-delà de 25 points, seuls le dernier point est marqué (sinon les marqueurs se chevauchent)
      pts.forEach((p, i) => p && (pts.length <= 25 || i === pts.length - 1) && el("circle", { cx: p[0], cy: p[1], r: i < nReel && nReel === 1 ? 4.5 : 3, class: `dot ${s.cls} ${i < nReel ? "reel" : ""}` }, svg));
      // étiquette directe en bout de courbe
      const last = pts[pts.length - 1];
      if (last && series.length > 1) labelsY.push({ nom: s.nom, x: last[0], y: last[1] });
    }
    // Étiquettes directes placées dans l'ordre vertical des courbes, sans superposition.
    labelsY.sort((a, b) => a.y - b.y);
    // Chaque étiquette au-dessus de sa courbe, au moins 14 px entre deux ; si la pile déborde
    // sous l'axe, on la remonte en bloc.
    const pos = [];
    labelsY.forEach((l, i) => pos.push(i === 0 ? l.y - 6 : Math.max(l.y - 6, pos[i - 1] + 14)));
    const debord = pos.length ? pos[pos.length - 1] - (H - m.b - 4) : 0;
    labelsY.forEach((l, i) => {
      const ly = debord > 0 ? Math.max(m.t + 10, pos[i] - debord) : pos[i];
      el("text", { x: l.x - 4, y: ly, class: "direct-label", "text-anchor": "end" }, svg).textContent = l.nom;
    });

    const cross = el("line", { y1: m.t, y2: H - m.b, class: "crosshair", visibility: "hidden" }, svg);
    const hit = el("rect", { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: "transparent" }, svg);
    const tip = tooltip(container);
    hit.addEventListener("mousemove", (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) * W) / r.width;
      const i = Math.max(0, Math.min(annees.length - 1, Math.round(((px - m.l) / (W - m.l - m.r)) * (annees.length - 1))));
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
      tip.hidden = false;
      tip.innerHTML = `<strong>${annees[i]}</strong> <span class="badge ${i < nReel ? "reel" : "proj"}">${i < nReel ? "réel" : "projection"}</span>` +
        series.map((s) => `<div><i class="key ${s.cls}"></i>${s.nom} : <b>${fmt(s.valeurs[i])}</b></div>`).join("");
      const left = (x(i) / W) * r.width;
      tip.style.left = `${Math.min(left + 12, r.width - tip.offsetWidth - 4)}px`;
      tip.style.top = "8px";
    });
    hit.addEventListener("mouseleave", () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); });
  }

  /**
   * Barres horizontales groupées (une ligne par poste, une barre par série).
   * @param {{libelles:string[], series:{nom:string, cls:string, valeurs:number[]}[]}} opts
   */
  function barChart(container, { libelles, series, fmt = formatEuros, accent = null, couleurs = null, marge = null }) {
    container.querySelector("svg")?.remove();
    const W = container.clientWidth || 520;
    const bar = 9, gap = 2, groupe = series.length * (bar + gap) + 14;
    const m = { t: 6, r: W < 500 ? 64 : 80, b: 6, l: Math.min(marge ?? 220, Math.round(W * (marge ? 0.5 : 0.38))) };
    const H = m.t + m.b + libelles.length * groupe;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "chart" });
    container.prepend(svg);
    container.__donnees = { entetes: ["Libellé", ...series.map((s) => s.nom)], lignes: libelles.map((l, i) => [l, ...series.map((s) => s.valeurs[i])]) };
    svg.setAttribute("aria-label", `Barres : ${libelles.slice(0, 5).map((l, i) => `${l} ${fmt(series[0].valeurs[i])}`).join(", ")}${libelles.length > 5 ? `, et ${libelles.length - 5} autres (tableau via le bouton CSV)` : ""}.`);
    container.__geo = { haut: m.t, groupe, n: libelles.length, H };
    const max = Math.max(...series.flatMap((s) => s.valeurs.map(Math.abs)), 1);
    const w = (v) => (Math.abs(v) * (W - m.l - m.r)) / max;
    const tip = tooltip(container);

    libelles.forEach((lib, i) => {
      const gy = m.t + i * groupe;
      const t = el("text", { x: m.l - 8, y: gy + groupe / 2, class: "tick cat", "text-anchor": "end" }, svg);
      // coupe le libellé à la largeur de la marge (environ 6 px par caractère à cette taille)
      const nMax = Math.max(10, Math.min(marge ? 80 : 34, Math.floor((m.l - 10) / 6)));
      t.textContent = lib.length > nMax ? `${lib.slice(0, nMax - 1)}…` : lib;
      if (lib.length > nMax) el("title", {}, t).textContent = lib;
      if (accent !== null && i === accent) t.setAttribute("font-weight", "700");
      series.forEach((s, j) => {
        const v = s.valeurs[i];
        const by = gy + 4 + j * (bar + gap);
        // couleurs(i) : teinte propre à chaque barre (série unique), estompée hors de la barre accentuée
        const perso = couleurs && series.length === 1 ? couleurs(i) : null;
        el("rect", { x: m.l, y: by, width: Math.max(w(v), 1), height: bar, rx: 2, class: `bar ${perso ? "" : accent !== null && i !== accent && series.length === 1 ? "gris" : s.cls}`,
          ...(perso ? { style: `fill:${perso}${accent !== null && i !== accent ? ";opacity:.45" : ""}` } : {}) }, svg);
        const hit = el("rect", { x: 0, y: by - 1, width: W, height: bar + 2, fill: "transparent" }, svg);
        hit.addEventListener("mousemove", (ev) => {
          const r = svg.getBoundingClientRect();
          tip.hidden = false;
          tip.innerHTML = `<strong>${lib}</strong><div><i class="key ${s.cls}"></i>${s.nom} : <b>${fmt(v)}</b></div>`;
          tip.style.left = `${Math.min(ev.clientX - r.left + 12, r.width - tip.offsetWidth - 4)}px`;
          tip.style.top = `${ev.clientY - r.top + 12}px`;
        });
        hit.addEventListener("mouseleave", () => { tip.hidden = true; });
      });
      // valeur directe de la dernière série seulement (étiquetage sélectif)
      const last = series[series.length - 1].valeurs[i];
      el("text", { x: m.l + w(Math.max(...series.map((s) => Math.abs(s.valeurs[i])))) + 6, y: gy + groupe / 2, class: "tick" }, svg).textContent = fmt(last);
    });
  }

  // --- Camembert (anneau) -------------------------------------------------------------------
  // 6 couleurs catégorielles distinctes au plus, dans un ordre fixe ; au-delà, regroupement en
  // « Autres » (gris). Pas d'étiquette sur les parts : une légende à côté donne nom, valeur et part.
  const COULEURS = ["c1", "c2", "c3", "c4", "c5", "c6"];

  // reste / resteNb : montant et nombre d'éléments non listés (ils rejoignent la part « Autres »)
  function pieChart(container, { libelles, valeurs, fmt = formatEuros, titre = "", autresLib = "Autres", max = 6, reste = 0, resteNb = 0 }) {
    const ordre = libelles.map((l, i) => [l, valeurs[i]]).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
    const plie = ordre.length > max + 1 || reste > 0 ? ordre.slice(max) : [];
    const garde = plie.length ? ordre.slice(0, max) : ordre;
    const vAutres = plie.reduce((t, [, v]) => t + v, 0) + reste;
    const parts = vAutres > 0 ? [...garde, [`${autresLib} (${plie.length + resteNb})`, vAutres]] : garde;
    const iAutres = vAutres > 0 ? parts.length - 1 : -1;
    const total = parts.reduce((t, [, v]) => t + v, 0) || 1;
    const R = 88, r = 52, C = R + 4;
    const bloc = document.createElement("div");
    bloc.className = "camembert";
    const svg = el("svg", { viewBox: `0 0 ${2 * C} ${2 * C}`, role: "img", class: "chart anneau" });
    svg.setAttribute("aria-label", `Camembert${titre ? ` ${titre}` : ""} : ${parts.map(([l, v]) => `${l} ${nf1((v / total) * 100)} %`).join(", ")}.`);
    const tip = tooltip(container);
    let angle = -Math.PI / 2;
    const pt = (a, rr) => [C + rr * Math.cos(a), C + rr * Math.sin(a)];
    parts.forEach(([lib, v], i) => {
      const da = (v / total) * Math.PI * 2;
      const a1 = angle, a2 = angle + Math.min(da, Math.PI * 2 - 1e-4);
      const grand = a2 - a1 > Math.PI ? 1 : 0;
      const [x1, y1] = pt(a1, R), [x2, y2] = pt(a2, R), [x3, y3] = pt(a2, r), [x4, y4] = pt(a1, r);
      const autre = i === iAutres;
      const path = el("path", { d: `M${x1},${y1} A${R},${R} 0 ${grand} 1 ${x2},${y2} L${x3},${y3} A${r},${r} 0 ${grand} 0 ${x4},${y4} Z`, class: `part ${autre ? "gris" : COULEURS[i]}` }, svg);
      path.addEventListener("mousemove", (ev) => {
        const b = container.getBoundingClientRect();
        tip.hidden = false;
        tip.innerHTML = `<strong>${lib}</strong><div>${fmt(v)} · <b>${nf1((v / total) * 100)} %</b></div>`;
        tip.style.left = `${Math.min(ev.clientX - b.left + 12, b.width - tip.offsetWidth - 4)}px`;
        tip.style.top = `${ev.clientY - b.top + 12}px`;
      });
      path.addEventListener("mouseleave", () => { tip.hidden = true; });
      angle += da;
    });
    el("text", { x: C, y: C - 4, class: "anneau-total", "text-anchor": "middle" }, svg).textContent = fmt(total);
    el("text", { x: C, y: C + 14, class: "tick", "text-anchor": "middle" }, svg).textContent = titre || "total";
    const leg = document.createElement("ul");
    leg.className = "legende-parts";
    leg.innerHTML = parts.map(([lib, v], i) => `<li><i class="key ${i === iAutres ? "gris" : COULEURS[i]}"></i><span>${lib}</span><b>${nf1((v / total) * 100)} %</b><small>${fmt(v)}</small></li>`).join("");
    bloc.append(svg, leg);
    return bloc;
  }
  const nf1 = (v) => v.toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

  // --- Graphique de parts au choix : barres ou camembert, montant ou part du total, tri ----------
  // opts : { libelles, series:[{nom, cls, valeurs}], fmt, accent, total, autresLib, camembert }
  // total : si fourni, la part « autres » (total − somme affichée) complète le camembert.
  // camembert:false (comparaisons entre pays…) : seuls le tri et l'affichage en part restent proposés.
  const CLE = "finsim.graphique";
  function graphique(container, opts) {
    const pref = (() => { try { return JSON.parse(localStorage.getItem(CLE)) ?? {}; } catch { return {}; } })();
    const etat = container.__etat ??= { type: pref.type ?? "barres", mesure: pref.mesure ?? "montant", tri: pref.tri ?? "valeur" };
    const permisCamembert = opts.camembert !== false && opts.series.every((s) => s.valeurs.every((v) => v == null || v >= 0));
    if (!permisCamembert) etat.type = "barres";
    container.__opts = opts;
    let barre = container.previousElementSibling?.classList.contains("choix-graphique") ? container.previousElementSibling : null;
    if (!barre) {
      barre = document.createElement("div");
      barre.className = "choix-graphique";
      container.before(barre);
      barre.addEventListener("change", (e) => {
        etat[e.target.name.split("-")[0]] = e.target.value;
        try { localStorage.setItem(CLE, JSON.stringify({ type: etat.type, mesure: etat.mesure, tri: etat.tri })); } catch { /* navigation privée */ }
        graphique(container, container.__opts);
      });
    }
    const id = container.id || (container.id = `g${Math.random().toString(36).slice(2, 8)}`);
    const radio = (nom, val, lib) => `<label><input type="radio" name="${nom}-${id}" value="${val}"${etat[nom] === val ? " checked" : ""}> ${lib}</label>`;
    barre.innerHTML =
      (permisCamembert ? `<fieldset class="seg"><legend>Diagramme</legend>${radio("type", "barres", "Barres")}${radio("type", "camembert", "Camembert")}</fieldset>` : "") +
      `<fieldset class="seg"><legend>Valeurs</legend>${radio("mesure", "montant", "Montant")}${radio("mesure", "part", "% du total")}</fieldset>` +
      (etat.type === "barres" ? `<fieldset class="seg"><legend>Ordre</legend>${radio("tri", "valeur", "Décroissant")}${radio("tri", "origine", "D'origine")}${radio("tri", "nom", "A → Z")}</fieldset>` : "");

    const { libelles, series, fmt = formatEuros } = opts;
    container.querySelectorAll(".camembert, .camemberts").forEach((n) => n.remove());
    container.querySelector("svg")?.remove();
    // Part du total : chaque valeur rapportée au total de sa série (ou au total fourni)
    const tot = (s) => opts.total ?? s.valeurs.reduce((t, v) => t + (v ?? 0), 0);
    const enPart = etat.mesure === "part";
    const fmtPart = (v) => `${nf1(v)} %`;
    if (etat.type === "camembert") {
      const box = document.createElement("div");
      box.className = "camemberts";
      for (const s of series) {
        const vals = s.valeurs.map((v) => v ?? 0);
        const reste = Math.max(0, opts.total != null ? opts.total - vals.reduce((t, v) => t + v, 0) : 0);
        const t = vals.reduce((x, v) => x + v, 0) + reste;
        const conv = (v) => (enPart ? (v / t) * 100 : v);
        box.append(pieChart(container, { libelles, valeurs: vals.map(conv), reste: conv(reste), resteNb: opts.resteNb ?? 0,
          autresLib: opts.autresLib ?? "Autres", fmt: enPart ? fmtPart : fmt, titre: series.length > 1 ? s.nom : "" }));
      }
      container.prepend(box);
      container.__donnees = { entetes: ["Libellé", ...series.map((s) => s.nom)], lignes: libelles.map((l, i) => [l, ...series.map((s) => s.valeurs[i])]) };
      return;
    }
    let idx = libelles.map((_, i) => i);
    const ref = series[series.length - 1].valeurs;
    if (etat.tri === "valeur") idx.sort((a, b) => (ref[b] ?? 0) - (ref[a] ?? 0));
    if (etat.tri === "nom") idx.sort((a, b) => libelles[a].localeCompare(libelles[b], "fr"));
    const accent = opts.accent == null ? null : idx.indexOf(opts.accent);
    barChart(container, {
      libelles: idx.map((i) => libelles[i]), accent, fmt: enPart ? fmtPart : fmt,
      series: series.map((s) => ({ ...s, valeurs: idx.map((i) => (enPart ? ((s.valeurs[i] ?? 0) / tot(s)) * 100 : s.valeurs[i])) })),
    });
  }

  // Rectangles proportionnels (« treemap », découpage squarified de Bruls et al.) sur deux niveaux :
  // groupes colorés, sous-postes en nuances de la couleur du groupe. accent : clés mises en avant.
  function squarify(items, x, y, w, h) {
    const out = [], reste = items.filter((d) => d.v > 0).sort((a, b) => b.v - a.v);
    let total = reste.reduce((t, d) => t + d.v, 0);
    while (reste.length) {
      const court = Math.min(w, h), rangee = [];
      let somme = 0, pire = Infinity;
      while (reste.length) {
        const d = reste[0], s2 = somme + d.v;
        const aire = (s2 / total) * w * h, cote = aire / court;
        const vals = [...rangee, d].map((r) => ((r.v / total) * w * h) / cote);
        const ratio = Math.max(...vals.map((l) => Math.max(l / cote, cote / l)));
        if (ratio > pire) break;
        pire = ratio; rangee.push(reste.shift()); somme = s2;
      }
      const epaisseur = ((somme / total) * w * h) / court;
      let pos = 0;
      for (const d of rangee) {
        const l = ((d.v / somme) * court);
        out.push(w >= h ? { d, x, y: y + pos, w: epaisseur, h: l } : { d, x: x + pos, y, w: l, h: epaisseur });
        pos += l;
      }
      if (w >= h) { x += epaisseur; w -= epaisseur; } else { y += epaisseur; h -= epaisseur; }
      total -= somme;
    }
    return out;
  }

  function treemap(container, { groupes, fmt = formatEuros, total, accent = new Set(), height }) {
    container.querySelector("svg")?.remove();
    const W = container.clientWidth || 640, H = height ?? Math.round(Math.min(560, Math.max(360, W * 0.62)));
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "chart treemap" });
    container.prepend(svg);
    const tot = total ?? groupes.reduce((t, g) => t + g.v, 0);
    const pct = (v) => `${nf1((v / tot) * 100)} %`;
    container.__donnees = { entetes: ["Groupe", "Poste", "Montant", "Part"], lignes: groupes.flatMap((g) => (g.enfants?.length ? g.enfants : [g]).map((e) => [g.lib, e.lib, e.v, (e.v / tot) * 100])) };
    svg.setAttribute("aria-label", `Rectangles proportionnels : ${groupes.slice(0, 5).map((g) => `${g.lib} ${pct(g.v)}`).join(", ")}${groupes.length > 5 ? "…" : ""} (tableau via le bouton CSV).`);
    const tip = tooltip(container);
    const montrer = (ev, html) => {
      const r = svg.getBoundingClientRect();
      tip.hidden = false; tip.innerHTML = html;
      tip.style.left = `${Math.max(4, Math.min(ev.clientX - r.left + 12, r.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${ev.clientY - r.top + 12}px`;
    };
    const texte = (x, y, txt, cls, max) => {
      const t = el("text", { x, y, class: cls }, svg);
      const n = Math.max(3, Math.floor(max / 6.2));
      t.textContent = txt.length > n ? `${txt.slice(0, n - 1)}…` : txt;
      return t;
    };
    for (const g of squarify(groupes, 0, 0, W, H)) {
      const G = g.d, enfants = (G.enfants ?? []).filter((e) => e.v > 0);
      const somme = enfants.reduce((t, e) => t + e.v, 0);
      if (G.v - somme > G.v * 0.005) enfants.push({ lib: `${G.lib} : autres`, v: G.v - somme, cle: `${G.lib}-autres` });
      const cases = enfants.length ? squarify(enfants, g.x, g.y + 18, g.w, Math.max(0, g.h - 18)) : [];
      el("rect", { x: g.x, y: g.y, width: g.w, height: g.h, class: `tm-groupe ${G.cls}` }, svg);
      cases.forEach((c) => {
        const fort = accent.has(c.d.cle);
        const r = el("rect", { x: c.x + 1, y: c.y + 1, width: Math.max(0, c.w - 2), height: Math.max(0, c.h - 2), rx: 2,
          class: `tm-case ${G.cls}${fort ? " tm-accent" : ""}`, style: `fill-opacity:${fort ? 1 : 0.6}` }, svg);
        r.addEventListener("mousemove", (ev) => montrer(ev, `<strong>${c.d.lib}</strong><div>${G.lib}</div><div><b>${fmt(c.d.v)}</b> · ${pct(c.d.v)} de la dépense</div>`));
        r.addEventListener("mouseleave", () => { tip.hidden = true; });
        if (G.href) { r.style.cursor = "pointer"; r.addEventListener("click", () => { location.href = G.href; }); }
        if (c.w > 70 && c.h > 30) {
          texte(c.x + 6, c.y + 16, c.d.lib, `tm-lib${fort ? " fort" : ""}`, c.w - 10);
          texte(c.x + 6, c.y + 30, `${fmt(c.d.v)} · ${pct(c.d.v)}`, `tm-val${fort ? " fort" : ""}`, c.w - 10);
        }
      });
      if (g.w > 60) texte(g.x + 6, g.y + 13, `${G.lib} · ${pct(G.v)}`, "tm-titre", g.w - 10);
      el("rect", { x: g.x, y: g.y, width: g.w, height: g.h, class: "tm-bord" }, svg);
    }
  }

  globalThis.FinsimCharts = { formatEuros, lineChart, barChart, pieChart, graphique, treemap };
})();
