"""Amendements aux textes budgétaires à l'Assemblée nationale : open data de l'Assemblée
(XVIIe législature), projets de loi de finances (PLF) et de financement de la sécurité sociale
(PLFSS).

Sources : archive de tous les amendements (un JSON par amendement, rangés par dossier
législatif), dossiers législatifs (titres) et organes (groupes politiques).
Ingestion : tables ``amendements`` (dossier, titre, uid, auteur, groupe, etat, sort, mission,
date) et ``an_groupes`` (code, abrege, libelle).
Export : ``web/data/amendements.json`` : par texte, sort des amendements, par groupe et par
mission.
"""

from __future__ import annotations

import json
import logging
import re
import zipfile
from typing import TYPE_CHECKING, Any

from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    from pathlib import Path

    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
REPO = "https://data.assemblee-nationale.fr/static/openData/repository/17"
URLS = {
    "amendements": f"{REPO}/loi/amendements_div_legis/Amendements.json.zip",
    "dossiers": f"{REPO}/loi/dossiers_legislatifs/Dossiers_Legislatifs.json.zip",
    "organes": f"{REPO}/amo/tous_acteurs_mandats_organes_xi_legislature/"
               "AMO30_tous_acteurs_tous_mandats_tous_organes_historique.json.zip",
}
TEXTES = re.compile(r"^Projet de loi de (finances|financement de la sécurité sociale) pour \d{4}$")
SOURCE = ("Assemblée nationale, données ouvertes : amendements déposés sur les projets de loi de "
          "finances et de financement de la sécurité sociale (XVIIe législature)")


def _str(v: Any) -> str | None:
    """Valeur texte d'un champ (les champs vides sont des objets ``xsi:nil``)."""
    return v.strip() if isinstance(v, str) and v.strip() else None


def textes_budgetaires(archive: Path) -> dict[str, str]:
    """Dossiers législatifs budgétaires : uid -> titre."""
    out = {}
    with zipfile.ZipFile(archive) as z:
        for f in z.namelist():
            if "/dossierParlementaire/" not in f:
                continue
            dp = json.loads(z.read(f))["dossierParlementaire"]
            titre = (dp.get("titreDossier") or {}).get("titre") or ""
            if TEXTES.match(titre.strip()):
                out[dp["uid"]] = titre.strip()
    return out


def groupes(archive: Path) -> list[dict[str, str]]:
    out = []
    with zipfile.ZipFile(archive) as z:
        for f in z.namelist():
            if "/organe/" not in f:
                continue
            o = json.loads(z.read(f))["organe"]
            if o.get("codeType") == "GP" and o.get("legislature") in (None, "17"):
                out.append({"code": o["uid"], "abrege": o.get("libelleAbrev") or "",
                            "libelle": o.get("libelle") or ""})
    return out


def ligne(am: dict[str, Any], dossier: str, titre: str) -> dict[str, Any]:
    cv, aut = am["cycleDeVie"], am["signataires"]["auteur"]
    mission = ((am.get("pointeurFragmentTexte") or {}).get("missionVisee") or {})
    return {"dossier": dossier, "titre": titre, "uid": am["uid"],
            "auteur": aut.get("typeAuteur") or "", "groupe": _str(aut.get("groupePolitiqueRef")),
            "etat": cv["etatDesTraitements"]["etat"]["libelle"], "sort": _str(cv.get("sort")),
            "mission": _str(mission.get("libelleMission")), "date": _str(cv.get("dateDepot"))}


def lire(archive: Path, textes: dict[str, str]) -> list[dict[str, Any]]:
    rows = []
    with zipfile.ZipFile(archive) as z:
        for f in z.namelist():
            parts = f.split("/")
            if len(parts) < 3 or parts[1] not in textes:
                continue
            rows.append(ligne(json.loads(z.read(f))["amendement"], parts[1], textes[parts[1]]))
    return rows


def ingerer_amendements(ctx: Context) -> bool:
    try:
        chemins = {}
        for k, url in URLS.items():
            chemins[k] = ctx.cache_dir / "amendements" / url.rsplit("/", 1)[1]
            ctx.http.download(url, chemins[k])
        textes = textes_budgetaires(chemins["dossiers"])
        rows = lire(chemins["amendements"], textes)
        gps = groupes(chemins["organes"])
        if len(rows) < 10000 or not gps:
            raise ValueError(f"{len(rows)} amendements, {len(gps)} groupes")
    except Exception as exc:
        log_event(log, "amendements.failed", logging.ERROR, error=str(exc)[:300])
        return False
    lake.write_partition(ctx.lake_root, "amendements", {"source": "an"}, rows)
    lake.write_partition(ctx.lake_root, "an_groupes", {"source": "an"}, gps)
    return True


def categorie(etat: str, sort: str | None) -> str:
    """Issue d'un amendement, en une catégorie lisible."""
    if sort in ("Adopté", "Rejeté", "Tombé", "Non soutenu", "Retiré"):
        return sort
    if etat.startswith("Irrecevable 40"):
        return "Irrecevable (article 40)"
    if etat.startswith("Irrecevable"):
        return "Irrecevable"
    if etat == "Retiré":
        return "Retiré"
    return "Sans décision"


def exporter_amendements(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "amendements" not in vues:
        return {}
    noms = {}
    if "an_groupes" in vues:
        noms = {c: (a, lib) for c, a, lib in con.execute(
            "SELECT code, any_value(abrege), any_value(libelle) FROM an_groupes GROUP BY 1")
            .fetchall()}
    rows = con.execute("SELECT dossier, titre, auteur, groupe, etat, sort, mission, date "
                       "FROM amendements WHERE etat <> 'effacé'").fetchall()
    textes: dict[str, dict[str, Any]] = {}
    for dossier, titre, auteur, groupe, etat, sort, mission, date in rows:
        t = textes.setdefault(dossier, {"uid": dossier, "titre": titre, "n": 0, "sorts": {},
                                        "groupes": {}, "missions": {}, "debut": date})
        cat = categorie(etat, sort)
        t["n"] += 1
        t["sorts"][cat] = t["sorts"].get(cat, 0) + 1
        if date and (t["debut"] is None or date < t["debut"]):
            t["debut"] = date
        qui = ("Gouvernement" if auteur == "Gouvernement" else
               "Rapporteurs" if auteur == "Rapporteur" else
               noms.get(groupe, (groupe or "Sans groupe",))[0])
        for cle, nom in (("groupes", qui), ("missions", mission)):
            if not nom:
                continue
            g = t[cle].setdefault(nom, {"n": 0, "adoptes": 0, "art40": 0})
            g["n"] += 1
            g["adoptes"] += cat == "Adopté"
            g["art40"] += cat == "Irrecevable (article 40)"
    libelles = {a: lib for a, lib in noms.values() if a}
    liste = sorted(textes.values(), key=lambda t: (t["titre"][-4:], t["titre"]), reverse=True)
    for t in liste:
        for cle in ("groupes", "missions"):
            t[cle] = [{"nom": k, **v} for k, v in sorted(t[cle].items(), key=lambda x: -x[1]["n"])]
    return {"amendements.json": {"source": SOURCE, "groupes": libelles, "textes": liste}}
