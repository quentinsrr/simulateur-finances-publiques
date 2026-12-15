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
    let tip = container.querySelector(".tip");
    if (!tip) {
      tip = document.createElement("div");
      tip.className = "tip";
      tip.hidden = true;
      container.appendChild(tip);
    }
    return tip;
  }

  /**
   * @param {HTMLElement} container
   * @param {{annees:number[], nReel:number, series:{nom:string, cls:string, valeurs:(number|null)[]}[], zero?:boolean}} opts
   */
  function lineChart(container, { annees, nReel, series, zero = true, fmt = formatEuros, height = 240, refs = [] }) {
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
  function barChart(container, { libelles, series, fmt = formatEuros, accent = null }) {
    container.querySelector("svg")?.remove();
    const W = container.clientWidth || 520;
    const bar = 9, gap = 2, groupe = series.length * (bar + gap) + 14;
    const m = { t: 6, r: W < 500 ? 64 : 80, b: 6, l: Math.min(220, Math.round(W * 0.38)) };
    const H = m.t + m.b + libelles.length * groupe;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "chart" });
    container.prepend(svg);
    container.__donnees = { entetes: ["Libellé", ...series.map((s) => s.nom)], lignes: libelles.map((l, i) => [l, ...series.map((s) => s.valeurs[i])]) };
    svg.setAttribute("aria-label", `Barres : ${libelles.slice(0, 5).map((l, i) => `${l} ${fmt(series[0].valeurs[i])}`).join(", ")}${libelles.length > 5 ? `, et ${libelles.length - 5} autres (tableau via le bouton CSV)` : ""}.`);
    const max = Math.max(...series.flatMap((s) => s.valeurs.map(Math.abs)), 1);
    const w = (v) => (Math.abs(v) * (W - m.l - m.r)) / max;
    const tip = tooltip(container);

    libelles.forEach((lib, i) => {
      const gy = m.t + i * groupe;
      const t = el("text", { x: m.l - 8, y: gy + groupe / 2, class: "tick cat", "text-anchor": "end" }, svg);
      // coupe le libellé à la largeur de la marge (environ 6 px par caractère à cette taille)
      const nMax = Math.max(10, Math.min(34, Math.floor((m.l - 10) / 6)));
      t.textContent = lib.length > nMax ? `${lib.slice(0, nMax - 1)}…` : lib;
      if (lib.length > nMax) el("title", {}, t).textContent = lib;
      if (accent !== null && i === accent) t.setAttribute("font-weight", "700");
      series.forEach((s, j) => {
        const v = s.valeurs[i];
        const by = gy + 4 + j * (bar + gap);
        el("rect", { x: m.l, y: by, width: Math.max(w(v), 1), height: bar, rx: 2, class: `bar ${accent !== null && i !== accent && series.length === 1 ? "gris" : s.cls}` }, svg);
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

  globalThis.FinsimCharts = { formatEuros, lineChart, barChart };
})();
