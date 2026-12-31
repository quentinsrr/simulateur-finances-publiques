// Diagramme en rubans (Sankey) en SVG, sans dépendance.
// Colonnes fixées par l'appelant ; l'épaisseur d'un ruban est proportionnelle au montant.
// Survol : le ruban ou le nœud survolé et ses flux sont mis en avant, avec infobulle.
// Clic sur un nœud : callback onNodeClick (ex. déplier les sous-fonctions, ouvrir une page).
(() => {
  const NS = "http://www.w3.org/2000/svg";
  const el = (name, attrs = {}, parent) => {
    const n = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  };

  /**
   * @param {HTMLElement} container
   * @param {{nodes:{id:string,label:string,col:number,cls?:string,title?:string,clickable?:boolean}[],
   *          links:{source:string,target:string,value:number,cls?:string}[],
   *          format:(v:number)=>string, height?:number, labelLeft?:number, labelRight?:number,
   *          onNodeClick?:(id:string)=>void}} opts
   */
  function sankey(container, opts) {
    const { nodes, links, format, onNodeClick } = opts;
    container.querySelector("svg")?.remove();
    const lib = Object.fromEntries(nodes.map((n) => [n.id, n.label]));
    container.__donnees = { entetes: ["Origine", "Destination", "Montant"], lignes: links.filter((l) => l.value > 0).map((l) => [lib[l.source], lib[l.target], l.value]) };
    const W = Math.max(container.clientWidth || 900, 640);
    const H = opts.height ?? 560;
    const narrow = W < 760;
    const m = { t: 8, b: 8, l: opts.labelLeft ?? (narrow ? 120 : 270), r: opts.labelRight ?? (narrow ? 130 : 340) };
    const nodeW = 12, pad = 10;

    const byId = new Map(nodes.map((n) => [n.id, { ...n, in: 0, out: 0, srcLinks: [], tgtLinks: [] }]));
    const L = links.filter((l) => l.value > 0 && byId.has(l.source) && byId.has(l.target)).map((l) => ({ ...l }));
    for (const l of L) {
      byId.get(l.source).out += l.value; byId.get(l.source).srcLinks.push(l);
      byId.get(l.target).in += l.value; byId.get(l.target).tgtLinks.push(l);
    }
    const N = [...byId.values()].filter((n) => n.in > 0 || n.out > 0);
    N.forEach((n) => { n.value = Math.max(n.in, n.out); });
    // Avant / après un programme (encart « Politique affichée ») : la page est d'abord rendue sans
    // le programme pour mémoriser les valeurs de référence, puis avec, et chaque nœud montre l'écart.
    const P = globalThis.FinsimProgramme;
    if (P?.reference) { container.__reference = new Map(N.map((n) => [n.id, n.value])); return; }
    const ref = P?.applique && !opts.sansEcart ? container.__reference : null;
    const ecart = (n) => { const d = ref?.has(n.id) ? n.value - ref.get(n.id) : 0; return Math.abs(d) > n.value * 0.002 && Math.abs(d) > 0 ? d : 0; };
    const fEcart = (d) => ` (${d > 0 ? "+" : "−"}${format(Math.abs(d))})`;
    const nCols = Math.max(...N.map((n) => n.col)) + 1;
    const cols = Array.from({ length: nCols }, (_, c) => N.filter((n) => n.col === c));
    const k = Math.min(...cols.map((c) => (H - m.t - m.b - pad * (c.length - 1)) / c.reduce((s, n) => s + n.value, 0)));
    const xCol = (c) => m.l + (nCols === 1 ? 0 : (c * (W - m.l - m.r - nodeW)) / (nCols - 1));

    cols.forEach((c) => {
      const total = c.reduce((s, n) => s + n.value * k, 0) + pad * (c.length - 1);
      let y = m.t + (H - m.t - m.b - total) / 2;
      for (const n of c) {
        n.x = xCol(n.col); n.y0 = y; n.y1 = y + n.value * k; y = n.y1 + pad;
      }
    });
    // Ordre des rubans aux extrémités : suit la position de l'autre extrémité (moins de croisements).
    for (const n of N) {
      n.srcLinks.sort((a, b) => byId.get(a.target).y0 - byId.get(b.target).y0);
      n.tgtLinks.sort((a, b) => byId.get(a.source).y0 - byId.get(b.source).y0);
      let sy = n.y0; for (const l of n.srcLinks) { l.sy = sy; sy += l.value * k; }
      let ty = n.y0; for (const l of n.tgtLinks) { l.ty = ty; ty += l.value * k; }
    }

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart sankey", role: "img",
      "aria-label": `Diagramme de flux, ${nodes.length} postes. Principaux flux : ${container.__donnees.lignes.slice().sort((a, b) => b[2] - a[2]).slice(0, 4).map(([a, b, v]) => `${a} vers ${b}, ${format ? format(v) : v}`).join(" ; ")}. Détail via le bouton CSV.` });
    container.prepend(svg);
    // Infobulle au premier plan (hors du cadre défilant du graphique) : elle peut déborder
    let tip = container.__tip;
    if (!tip) { tip = document.createElement("div"); tip.className = "tip tip-flottante"; tip.hidden = true; document.body.append(tip); container.__tip = tip; }
    const montrer = (ev, html) => {
      tip.hidden = false; tip.innerHTML = html;
      const x = ev.clientX + 14, y = ev.clientY + 14;
      tip.style.left = `${Math.max(4, Math.min(x, innerWidth - tip.offsetWidth - 4))}px`;
      tip.style.top = `${y + tip.offsetHeight > innerHeight - 4 ? ev.clientY - tip.offsetHeight - 10 : y}px`;
    };
    const cacher = () => { tip.hidden = true; svg.classList.remove("focus"); svg.querySelectorAll(".on").forEach((e) => e.classList.remove("on")); };

    const gLinks = el("g", {}, svg);
    for (const l of L) {
      const s = byId.get(l.source), t = byId.get(l.target);
      const x0 = s.x + nodeW, x1 = t.x, xm = (x0 + x1) / 2, h = l.value * k;
      const d = `M${x0},${l.sy} C${xm},${l.sy} ${xm},${l.ty} ${x1},${l.ty} L${x1},${l.ty + h} C${xm},${l.ty + h} ${xm},${l.sy + h} ${x0},${l.sy + h} Z`;
      l.el = el("path", { d, class: `ribbon ${l.cls ?? ""}` }, gLinks);
      l.el.addEventListener("mousemove", (ev) => {
        svg.classList.add("focus"); l.el.classList.add("on");
        montrer(ev, `<strong>${s.label} → ${t.label}</strong><div><b>${format(l.value)}</b></div>` +
          `<div class="muted">${pct(l.value, s.out)} de « ${s.label} » · ${pct(l.value, t.in)} de « ${t.label} »</div>`);
      });
      l.el.addEventListener("mouseleave", cacher);
    }

    const gNodes = el("g", {}, svg);
    const etiquettes = [];
    for (const n of N) {
      const h = Math.max(n.y1 - n.y0, 1);
      const r = el("rect", { x: n.x, y: n.y0, width: nodeW, height: h, rx: 2, class: `node ${n.cls ?? ""} ${n.clickable ? "clickable" : ""}` }, gNodes);
      const last = n.col === nCols - 1, first = n.col === 0;
      const tx = first ? n.x - 6 : n.x + nodeW + 6;
      const anchor = first ? "end" : "start";
      if (h >= 9 || last) {
        const t = el("text", { x: tx, y: (n.y0 + n.y1) / 2 + 4, "text-anchor": anchor, class: `node-label ${h < 9 ? "small" : ""} ${last || first ? "" : "inner"}` }, gNodes);
        // Colonne de gauche : nom raccourci à la marge disponible (valeur comprise), nom complet au survol
        const place = first ? Math.floor((m.l - 70 - (ecart(n) ? fEcart(ecart(n)).length * 6.3 : 0)) / 6.3) : Infinity;
        const nom = n.label.length > place ? `${n.label.slice(0, Math.max(8, place - 1))}…` : n.label;
        const name = el("tspan", {}, t); name.textContent = nom;
        if (h >= 9) { const v = el("tspan", { class: "node-value", dx: 6 }, t); v.textContent = format(n.value) + (ecart(n) ? fEcart(ecart(n)) : ""); if (ecart(n)) v.setAttribute("font-weight", "600"); }
        if (h < 9) t.classList.add("tiny");
        etiquettes.push({ t, v: n.value });
      }
      const survol = (ev) => {
        svg.classList.add("focus");
        [...n.srcLinks, ...n.tgtLinks].forEach((l) => l.el.classList.add("on"));
        montrer(ev, `<strong>${n.title ?? n.label}</strong><div><b>${format(n.value)}</b>${ecart(n) ? `${fEcart(ecart(n))} par rapport à aujourd'hui` : ""}</div>` +
          (n.clickable ? '<div class="muted">Cliquer pour détailler</div>' : ""));
      };
      r.addEventListener("mousemove", survol);
      r.addEventListener("mouseleave", cacher);
      if (n.clickable && onNodeClick) {
        // zone cliquable élargie au libellé (la barre ne fait que 12 px de large)
        const hit = el("rect", { x: n.x - 4, y: n.y0 - 2, width: (last ? m.r : 240) + 8, height: h + 4, class: "node-hit" }, gNodes);
        for (const cible of [r, hit]) {
          cible.addEventListener("click", () => onNodeClick(n.id));
          cible.addEventListener("mousemove", survol);
          cible.addEventListener("mouseleave", cacher);
        }
      }
    }
    // Étiquettes qui se chevauchent : on garde la plus grosse valeur, les autres restent au survol
    const gardees = [];
    for (const { t } of etiquettes.sort((a, b) => b.v - a.v)) {
      if (t.classList.contains("tiny")) continue;
      let b; try { b = t.getBBox(); } catch { break; } // SVG hors document : pas de mesure possible
      if (!b.width) continue;
      if (gardees.some((g) => b.x < g.x + g.width + 4 && g.x < b.x + b.width + 4 && b.y < g.y + g.height && g.y < b.y + b.height)) t.classList.add("tiny");
      else gardees.push(b);
    }
  }

  function pct(a, b) {
    return b ? `${((a / b) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %` : "–";
  }

  globalThis.FinsimSankey = { sankey };
})();
