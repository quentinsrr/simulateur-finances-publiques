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
import re
from typing import TYPE_CHECKING, Any

from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

FICHIERS = ("tables/candidats.csv", "tables/mesures_cles.csv", "tables/trajectoires.csv",
            "tables/sources.csv", "tables/situation_depart.csv", "grille.json",
            "tables/mesures.csv", "tables/montants_annonces.csv", "tables/mesures_types.csv")

# Liens morts de la source, remplacés par une reprise de la même dépêche (vérifié le 2026-12-17).
LIENS_REMPLACES = {
    "https://www.sudradio.fr/societe/presidentielle-en-quete-de-credibilite-budgetaire-le-pen-promet-un-effort-radical-de-140-milliards-net":
        "https://www.lagazettefrance.fr/article/presidentielle-en-quete-de-credibilite-budgetaire-le-pen-promet-un-effort-radical-de-140-milliards-net",
}


def _num(x: str | None) -> float | None:
    try:
        return float(x) if x not in (None, "") else None
    except ValueError:
        return None


# Lignes sans type dans le relevé : thème déduit du libellé (premier motif trouvé, ordre voulu).
MOTS_THEMES = [
    (r"retraite|pension|âge légal|annuités", "retraites"),
    (r"cotisation|CSG|CRDS|charges sociales|C3S", "cotisations et CSG"),
    (r"chômage|emploi|formation|SMIC|salaire|travail", "assurance chômage et travail"),
    (r"santé|hôpita|hospitali|médic|soins|Ehpad|dépendance|autonomie", "santé"),
    (r"famil|enfant|allocation|RSA|minima|prime|chèque|assistanat|social",
     "prestations sociales et famille"),
    (r"succession|héritage|patrimoine|fortune|ISF|IFI|capital|dividende",
     "fiscalité du patrimoine"),
    (r"entreprise|CVAE|production|IS\b|société|compétitivité|crédit d'impôt",
     "fiscalité des entreprises"),
    (r"TVA|impôt sur le revenu|carburant|ménages|quotient|taxe", "fiscalité des ménages"),
    (r"école|éducation|enseign|université|recherche|jeune|étudiant",
     "éducation, recherche et jeunesse"),
    (r"logement|loyer|construction|rénovation|électricité|énergie", "logement et énergie"),
    (r"climat|écolog|transport|éolien|solaire|atténuation|adaptation", "écologie et transports"),
    (r"justice|police|sécurité|prison|gendarm|défense|armée", "justice et sécurité"),
    (r"immigr|étranger|AME|asile", "immigration"),
    (r"Europe|UE\b|international", "Union européenne et international"),
    (r"investissement|industri|pôle public bancaire|souveraineté", "investissement et industrie"),
    (r"fonctionnaire|agents? publics?|postes|point d'indice",
     "emploi public et rémunérations publiques"),
    (r"État|opérateur|agence|collectivit|régional|intercommunal|dépenses|budget",
     "État, agences et collectivités"),
]


def theme_libelle(libelle: str) -> str:
    for motif, theme in MOTS_THEMES:
        if re.search(motif, libelle, re.IGNORECASE if not motif.isupper() else 0):
            return theme
    return "autre"


def assembler(f: dict[str, str]) -> list[dict[str, Any]]:
    """Fichiers bruts (texte) -> lignes du lac : une par candidat, contenu en JSON."""
    lire = lambda nom: list(csv.DictReader(io.StringIO(f[nom])))  # noqa: E731
    urls = {s["source_id"]: LIENS_REMPLACES.get(s["url"], s["url"])
            for s in lire("tables/sources.csv")}
    grille = json.loads(f["grille.json"])
    meta = grille.get("meta", {})
    depart = {s["cle"]: s for s in lire("tables/situation_depart.csv")}
    rows = [{"candidat": "_meta", "contenu": json.dumps({
        "date": meta.get("date"),
        "depart": {k: _num(v.get("valeur")) for k, v in depart.items()},
    })}]
    mesures: dict[str, list] = {}
    for m in lire("tables/mesures_cles.csv"):
        srcs = [s.strip() for s in (m.get("sources") or "").split(";") if s.strip()]
        mesures.setdefault(m["candidat_id"], []).append({
            "theme": m["theme"], "intitule": m["intitule"],
            # coût gardé seulement s'il est annoncé par le candidat (sinon c'est un calcul du site)
            "cout": _num(m["cout_annonce"]) if m.get("origine_chiffrage") == "candidat" else None,
            "unite": m.get("unite") or None, "horizon": m.get("horizon") or None,
            "origine": m.get("origine_chiffrage") or None,
            "sources": [urls[s] for s in srcs if urls.get(s)][:3],
        })
    trajs: dict[str, list] = {}
    for t in lire("tables/trajectoires.csv"):
        trajs.setdefault(t["candidat_id"], []).append({
            "annee": int(t["annee"]), "deficit": _num(t["deficit_pct_pib"]),
            "comparateur": t.get("comparateur") or None, "dette": _num(t["dette_pct_pib"])})
    # inventaire des lignes : libellé, type et montant annoncé par le candidat ; aucune valeur ni
    # appréciation calculée par le relevé (règle, fragilité, montant retenu) n'est reprise
    annonces = {a["mesure_id"]: a for a in lire("tables/montants_annonces.csv")
                if not a.get("remplace_par") and a.get("exclue") != "oui"}
    themes = {t["mesure_type_id"]: t["theme"] for t in lire("tables/mesures_types.csv")} \
        if "tables/mesures_types.csv" in f else {}
    lignes: dict[str, list] = {}
    for m in lire("tables/mesures.csv"):
        a = annonces.get(m["mesure_id"])
        if m.get("active") == "non":
            continue
        lignes.setdefault(m["candidat_id"], []).append({
            "id": m["mesure_id"], "libelle": m["libelle"],
            "type": m.get("mesure_type_id") or None,
            "theme": themes.get(m.get("mesure_type_id") or "") or theme_libelle(m["libelle"]),
            "annonce": _num(a.get("niveau_2032_md")) if a else None})
    for c in sorted(lire("tables/candidats.csv"), key=lambda c: int(c["ordre"])):
        g = grille.get("candidats", {}).get(c["candidat_id"], {})
        rows.append({"candidat": c["candidat_id"], "contenu": json.dumps({
            "ordre": int(c["ordre"]), "nom": c["nom"], "formation": c["formation"],
            "statut": c["grille_statut"],
            "programme_date": c.get("programme_date") or None,
            "resume": c.get("resume_neutre") or None,
            # seul le total des annonces du candidat est repris ; les soldes recalculés par
            # chiffrage2027.fr ne sont pas des sources et ne sont pas importés
            "solde_annonce": {"solde_md": (g.get("solde_annonce") or {}).get("solde_md")},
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


def lectures_chiffrage(c: dict[str, Any]) -> list[dict[str, Any]]:
    """Le total des annonces chiffrées du candidat (seul chiffre repris de chiffrage2027.fr,
    qui en fait la somme ; ses soldes recalculés ne sont pas des sources)."""
    m = (c.get("solde_annonce") or {}).get("solde_md")
    if m is None:
        return []
    return [{"candidat": c["id"], "objet": "solde", "mesure": "Programme entier",
             "horizon": "2032", "date": None, "verifie": True, "min": None, "max": None,
             "lecture": "annonce", "montant": m, "auteur_type": "candidat",
             "auteur": "Candidat (somme de ses annonces chiffrées, relevée par chiffrage2027.fr)",
             "url": "https://chiffrage2027.fr/"}]


def base_estimations(programmes: dict[str, Any], saisies: Any) -> dict[str, Any]:
    """Fusionne le total annoncé par chaque candidat et les estimations relevées à la main."""
    connus = {c["id"]: c for c in programmes["candidats"]}
    lignes: list[dict[str, Any]] = []
    for c in programmes["candidats"]:
        for x in lectures_chiffrage(c):
            lignes.append({**x, "date": programmes.get("date")})
    for e in saisies.estimations:
        if e.candidat not in connus:
            raise ValueError(f"candidat inconnu dans les estimations : {e.candidat}")
        lignes.append({**e.model_dump(), "lecture": None})
    # Fourchette 2027 du solde de chaque candidat : estimations publiées par des tiers pour le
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
        "source": "Base des estimations : total annoncé par chaque candidat et relevé "
                  "manuel de ce site (config/estimations_programmes.yml). Signe : positif = "
                  "améliore le solde public. Md€ par an.",
        "releve": saisies.releve, "lignes": lignes, "fourchettes": fourchettes,
    }
