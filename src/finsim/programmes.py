"""Programmes des candidats à la présidentielle 2027 : chiffrage indépendant de chiffrage2027.fr.

Source : chiffrage2027.fr (Nicolas Langlois d'Estaintot), CC BY 4.0, site non officiel. On lit
l'index publié (``donnees/index.json``), on vérifie l'empreinte sha256 de chaque fichier repris,
puis on garde, par candidat : identité, solde 2032 annoncé et vérifié, trajectoire visée et
mesures phares par thème (``cout_annonce`` : coût positif, économie ou recette négative, Md€).
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
from typing import TYPE_CHECKING, Any

from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

FICHIERS = ("tables/candidats.csv", "tables/mesures_cles.csv", "tables/trajectoires.csv",
            "tables/sources.csv", "tables/situation_depart.csv", "grille.json",
            "tables/mesures.csv", "tables/montants_annonces.csv")


def _num(x: str | None) -> float | None:
    try:
        return float(x) if x not in (None, "") else None
    except ValueError:
        return None


def assembler(f: dict[str, str]) -> list[dict[str, Any]]:
    """Fichiers bruts (texte) -> lignes du lac : une par candidat, contenu en JSON."""
    lire = lambda nom: list(csv.DictReader(io.StringIO(f[nom])))  # noqa: E731
    urls = {s["source_id"]: s["url"] for s in lire("tables/sources.csv")}
    grille = json.loads(f["grille.json"])
    meta = grille.get("meta", {})
    depart = {s["cle"]: s for s in lire("tables/situation_depart.csv")}
    rows = [{"candidat": "_meta", "contenu": json.dumps({
        "date": meta.get("date"), "pib_point_md": meta.get("pib_point_md"),
        "depart": {k: _num(v.get("valeur")) for k, v in depart.items()},
    })}]
    mesures: dict[str, list] = {}
    for m in lire("tables/mesures_cles.csv"):
        srcs = [s.strip() for s in (m.get("sources") or "").split(";") if s.strip()]
        mesures.setdefault(m["candidat_id"], []).append({
            "theme": m["theme"], "intitule": m["intitule"], "cout": _num(m["cout_annonce"]),
            "unite": m.get("unite") or None, "horizon": m.get("horizon") or None,
            "origine": m.get("origine_chiffrage") or None,
            "sources": [urls[s] for s in srcs if urls.get(s)][:3],
        })
    trajs: dict[str, list] = {}
    for t in lire("tables/trajectoires.csv"):
        trajs.setdefault(t["candidat_id"], []).append({
            "annee": int(t["annee"]), "deficit": _num(t["deficit_pct_pib"]),
            "comparateur": t.get("comparateur") or None, "dette": _num(t["dette_pct_pib"])})
    # inventaire des lignes (notre méthode les rechiffre : seuls libellé, sens, règle et montant
    # annoncé par le candidat sont repris, jamais la valeur retenue par chiffrage2027)
    annonces = {a["mesure_id"]: a for a in lire("tables/montants_annonces.csv")
                if not a.get("remplace_par") and a.get("exclue") != "oui"}
    lignes: dict[str, list] = {}
    for m in lire("tables/mesures.csv"):
        a = annonces.get(m["mesure_id"])
        if m.get("active") == "non":
            continue
        lignes.setdefault(m["candidat_id"], []).append({
            "id": m["mesure_id"], "libelle": m["libelle"], "sens": m["sens"],
            "regle": m["regle"], "fragile": m.get("fragile") == "oui",
            "type": m.get("mesure_type_id") or None,
            "annonce": _num(a.get("niveau_2032_md")) if a else None})
    for c in sorted(lire("tables/candidats.csv"), key=lambda c: int(c["ordre"])):
        g = grille.get("candidats", {}).get(c["candidat_id"], {})
        rows.append({"candidat": c["candidat_id"], "contenu": json.dumps({
            "ordre": int(c["ordre"]), "nom": c["nom"], "formation": c["formation"],
            "statut": c["grille_statut"],
            "programme_date": c.get("programme_date") or None,
            "resume": c.get("resume_neutre") or None,
            "solde_annonce": g.get("solde_annonce"), "solde_verifie": g.get("solde_2032"),
            "solde_avec_fragiles": g.get("solde_avec_fragiles"),
            "trajectoire": trajs.get(c["candidat_id"], []),
            "mesures": mesures.get(c["candidat_id"], []),
            "lignes": lignes.get(c["candidat_id"], []),
        })})
    return rows


def ingerer_programmes(ctx: Context) -> bool:
    src = ctx.sources.sources.programmes
    if src is None:
        return True
    index = ctx.http.get_json(src.index_url)
    par_nom = {x["fichier"]: x for x in index["fichiers"]}
    textes = {}
    for nom in FICHIERS:
        brut = ctx.http.get_text(par_nom[nom]["adresse"])
        if hashlib.sha256(brut.encode()).hexdigest() != par_nom[nom].get("sha256"):
            raise ValueError(f"empreinte différente : {nom}")
        textes[nom] = brut
    lake.write_partition(ctx.lake_root, "programmes", {"jeu": "programmes"}, assembler(textes))
    return True


def exporter_programmes(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    try:
        rows = con.execute("SELECT candidat, contenu FROM programmes").fetchall()
    except Exception:
        return None
    if not rows:
        return None
    d = dict(rows)
    meta = json.loads(d.pop("_meta"))
    return {
        "source": "chiffrage2027.fr, Nicolas Langlois d'Estaintot, CC BY 4.0 (site indépendant, "
                  "non officiel)",
        **meta,
        "candidats": sorted(({"id": k, **json.loads(v)} for k, v in d.items()),
                           key=lambda c: c["ordre"]),
    }


NON_DETAILLEES = "économies et recettes non détaillées ou non créditées"


def lectures_chiffrage(c: dict[str, Any]) -> list[dict[str, Any]]:
    """Les quatre lectures du solde 2032 tirées de chiffrage2027.fr pour un candidat.

    « large » : le chiffre du candidat moins toutes les corrections de chiffrage2027, sauf le
    retrait des économies non détaillées (calcul de ce site) ; c'est ce que donnerait le programme
    si ces économies étaient obtenues.
    """
    a = c.get("solde_annonce") or {}
    if a.get("solde_md") is None or c.get("solde_verifie") is None:
        return []
    url, base = "https://chiffrage2027.fr/", {"candidat": c["id"], "objet": "solde",
                                              "mesure": "Programme entier", "horizon": "2032",
                                              "date": None, "verifie": True, "min": None,
                                              "max": None}
    ecart = a.get("ecart_md") or (a["solde_md"] - c["solde_verifie"])
    large = a["solde_md"] - (ecart - (a.get("postes") or {}).get(NON_DETAILLEES, 0))
    return [
        {**base, "lecture": "annonce", "montant": a["solde_md"], "auteur_type": "candidat",
         "auteur": "Candidat (somme de ses annonces chiffrées, par chiffrage2027.fr)", "url": url},
        {**base, "lecture": "large", "montant": round(large, 2), "auteur_type": "suivi_independant",
         "auteur": "chiffrage2027.fr, corrections appliquées sauf les économies non détaillées "
                   "(calcul de ce site)", "url": url},
        {**base, "lecture": "fragiles", "montant": c.get("solde_avec_fragiles"),
         "auteur_type": "suivi_independant",
         "auteur": "chiffrage2027.fr, mesures détaillées y compris fragiles", "url": url},
        {**base, "lecture": "stricte", "montant": c["solde_verifie"],
         "auteur_type": "suivi_independant",
         "auteur": "chiffrage2027.fr, mesures détaillées et solides", "url": url},
    ]


def base_estimations(programmes: dict[str, Any], saisies: Any) -> dict[str, Any]:
    """Fusionne les lectures de chiffrage2027.fr et les estimations relevées à la main."""
    connus = {c["id"]: c for c in programmes["candidats"]}
    lignes: list[dict[str, Any]] = []
    for c in programmes["candidats"]:
        for x in lectures_chiffrage(c):
            lignes.append({**x, "date": programmes.get("date")})
    for e in saisies.estimations:
        if e.candidat not in connus:
            raise ValueError(f"candidat inconnu dans les estimations : {e.candidat}")
        lignes.append({**e.model_dump(), "lecture": None})
    # Fourchette 2027 du solde de chaque candidat : lectures de chiffrage2027 et estimations du
    # programme entier pour 2032 (hors repères du programme 2022 et budgets d'une seule année)
    fourchettes = {}
    for cid in connus:
        xs = [x for x in lignes if x["candidat"] == cid and x["objet"] == "solde"
              and x["auteur_type"] != "candidat" and (x["horizon"] or "") not in
              ("programme 2022", "2027")]
        vals = [v for x in xs for v in (x["montant"], x["min"], x["max"]) if v is not None]
        if vals:
            fourchettes[cid] = {"min": min(vals), "max": max(vals),
                                "auteurs": sorted({x["auteur"].split(",")[0] for x in xs})}
    return {
        "source": "Base des estimations : lectures de chiffrage2027.fr (CC BY 4.0) et relevé "
                  "manuel de ce site (config/estimations_programmes.yml). Signe : positif = "
                  "améliore le solde public. Md€ par an.",
        "releve": saisies.releve, "lignes": lignes, "fourchettes": fourchettes,
    }
