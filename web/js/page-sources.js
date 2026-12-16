// Page « Méthode et sources » : lue dans data/catalogue.json, généré à chaque export à partir du
// registre des sources (src/finsim/registre.py). Ajouter une source l'ajoute ici sans rien toucher.
(() => {
  const { getJSON, erreur, nf } = globalThis.FinsimCommun;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const date = (s) => s ? new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "–";
  const poids = (o) => o >= 1e6 ? `${nf(o / 1e6, 1)} Mo` : `${nf(o / 1e3, 0)} ko`;

  // État d'un fichier : à jour, ancien (au-delà de sa durée de validité), ou non rafraîchi (échec)
  function etat(f, maintenant) {
    if (f.statut === "echec") return `<span class="badge alerte" title="${esc(f.detail)}">Échec du dernier rafraîchissement</span>`;
    const age = f.maj ? (maintenant - new Date(f.maj)) / 864e5 : Infinity;
    if (age > f.peremption_jours) return `<span class="badge estim">Ancien (${nf(age, 0)} jours)</span>`;
    return `<span class="badge reel">À jour</span>`;
  }

  getJSON("data/catalogue.json").then((c) => {
    const maintenant = new Date(c.genere_le);
    document.getElementById("genere").textContent = `Catalogue généré le ${date(c.genere_le)}`;
    document.getElementById("table").innerHTML = "<thead><tr><th>Fichier</th><th>Source exacte</th><th>Producteur et accès</th><th>Licence</th><th>Mise à jour</th><th>Années</th><th>État</th><th>Pages</th></tr></thead><tbody>" +
      c.fichiers.map((f) => `<tr><th scope="row"><code>${esc(f.fichier)}</code><br><small>${poids(f.octets)}</small></th>` +
        `<td>${esc(f.source ?? "–")}</td><td>${esc(f.producteur)}<br><small>${esc(f.acces)}</small></td><td>${esc(f.licence)}</td>` +
        `<td>${esc(f.frequence)}<br><small>rafraîchi le ${date(f.maj)}</small></td>` +
        `<td>${f.annees.length ? `${f.annees[0]}–${f.annees[1]}` : "–"}</td><td>${etat(f, maintenant)}</td>` +
        `<td>${f.pages.map((p) => `<a href="${esc(p)}">${esc(p.replace(".html", ""))}</a>`).join(", ")}</td></tr>`).join("") + "</tbody>";
  }).catch(erreur);
})();
