// Client du moteur officiel de l'Urssaf (règles publicodes « modele-social », API publique de
// mon-entreprise.urssaf.fr). Seuls les montants saisis sont envoyés ; rien n'est conservé ici.
(() => {
  const URL_API = "https://mon-entreprise.urssaf.fr/api/v1/evaluate";

  /** Évalue des règles ; renvoie {règle: montant annuel en €} (les montants mensuels sont ×12). */
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // L'API limite le débit (HTTP 429) : les appels passent un par un, avec nouvelles tentatives.
  let file = Promise.resolve();
  function evaluer(situation, regles) {
    const tache = file.then(() => appel(situation, regles));
    file = tache.catch(() => {});
    return tache;
  }

  async function appel(situation, regles) {
    let r;
    for (let essai = 0; essai < 5; essai++) {
      r = await fetch(URL_API, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ situation, expressions: regles }),
      });
      if (r.status !== 429) break;
      await pause(800 * 2 ** essai);
    }
    if (!r.ok) throw new Error(`Urssaf : HTTP ${r.status}`);
    const d = await r.json();
    if (!d.evaluate) throw new Error(`Urssaf : ${d.situationError?.message ?? "réponse inattendue"}`);
    const out = {};
    regles.forEach((k, i) => {
      const e = d.evaluate[i];
      const parMois = e?.unit?.denominators?.includes("mois");
      out[k] = (typeof e?.nodeValue === "number" ? e.nodeValue : 0) * (parMois ? 12 : 1);
    });
    return out;
  }

  globalThis.FinsimUrssaf = { evaluer };
})();
