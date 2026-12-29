"""Revenus et pauvreté par commune : Insee, Filosofi (fichier localisé social et fiscal).

Ingestion : table ``revenus`` (annee, niveau, code, mesure, valeur), pour la France, les
départements, les communes et les arrondissements municipaux ; mesures : niveau de vie médian
(MED_SL), taux de pauvreté au seuil de 60 % (PR_MD60), rapport interdécile D9/D1 (IR_D9_D1_SL).
Export : ``web/data/revenus.json`` (France, départements) et ``web/data/revenus/<dep>.json``
(communes, chargé à la demande).
"""

from __future__ import annotations

import logging
import zipfile
from typing import TYPE_CHECKING, Any

import duckdb

from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    from pathlib import Path

    from finsim.pipeline import Context

log = get_logger(__name__)
URL = "https://api.insee.fr/melodi/file/DS_FILOSOFI_CC/DS_FILOSOFI_CC_2023_CSV_FR"
MESURES = {"MED_SL": "mediane", "PR_MD60": "pauvrete", "IR_D9_D1_SL": "d9d1"}
VILLES_A_ARRONDISSEMENTS = {"75056", "69123", "13055"}
NIVEAUX = {"FRANCE": "france", "DEP": "dep", "COM": "commune", "ARM": "commune"}
SOURCE = ("Insee, Filosofi : niveau de vie médian (revenu disponible par unité de consommation, "
          "en euros par an), taux de pauvreté au seuil de 60 % du niveau de vie médian, rapport "
          "entre le 9e et le 1er décile")


def lire(archive: Path) -> list[dict[str, Any]]:
    """Lignes utiles du CSV Melodi ; ``archive`` : zip téléchargé (ou CSV seul)."""
    csv = archive
    if zipfile.is_zipfile(archive):
        with zipfile.ZipFile(archive) as z:
            nom = next(n for n in z.namelist() if n.endswith("_data.csv"))
            csv = archive.with_suffix(".csv")
            csv.write_bytes(z.read(nom))
    rows = duckdb.connect().execute(
        "SELECT TIME_PERIOD, GEO_OBJECT, GEO, FILOSOFI_MEASURE, TRY_CAST(OBS_VALUE AS DOUBLE) "
        "FROM read_csv(?, all_varchar = true, header = true) "
        "WHERE GEO_OBJECT IN ? AND FILOSOFI_MEASURE IN ? "
        "AND TRY_CAST(OBS_VALUE AS DOUBLE) IS NOT NULL",
        [str(csv), list(NIVEAUX), list(MESURES)]).fetchall()
    return [{"annee": int(a), "niveau": NIVEAUX[n], "code": g, "mesure": MESURES[m], "valeur": v}
            for a, n, g, m, v in rows]


def ingerer_revenus(ctx: Context) -> bool:
    dest = ctx.cache_dir / "revenus" / "filosofi.zip"
    try:
        ctx.http.download(URL, dest)
        rows = lire(dest)
        if sum(r["niveau"] == "commune" and r["mesure"] == "mediane" for r in rows) < 25000:
            raise ValueError("trop peu de communes")
    except Exception as exc:
        log_event(log, "revenus.failed", logging.ERROR, error=str(exc)[:300])
        return False
    lake.write_partition(ctx.lake_root, "revenus", {"source": "filosofi"}, rows)
    return True


def _dep(code: str) -> str:
    return code[:3] if code.startswith("97") else code[:2]


def exporter_revenus(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "revenus" not in vues:
        return {}
    (annee,) = con.execute("SELECT max(annee) FROM revenus").fetchone() or (None,)
    if annee is None:
        return {}
    rows = con.execute("SELECT niveau, code, mesure, valeur FROM revenus WHERE annee = ? "
                       "ORDER BY code", [annee]).fetchall()
    france: dict[str, float] = {}
    deps: dict[str, dict[str, float]] = {}
    communes: dict[str, dict[str, float]] = {}
    for niveau, code, mesure, v in rows:
        cible = (france if niveau == "france" else
                 deps.setdefault(code, {}) if niveau == "dep" else communes.setdefault(code, {}))
        cible[mesure] = v
    cols = list(MESURES.values())
    out: dict[str, Any] = {"revenus.json": {
        "source": SOURCE, "annee": str(annee), "mesures": cols, "france": france,
        "departements": deps}}
    par_dep: dict[str, list[list[Any]]] = {}
    for code, m in communes.items():
        if code in VILLES_A_ARRONDISSEMENTS:  # détaillées par arrondissement
            continue
        par_dep.setdefault(_dep(code), []).append([code, *[m.get(c) for c in cols]])
    for d, lignes in par_dep.items():
        out[f"revenus/{d}.json"] = {"dep": d, "annee": str(annee), "mesures": cols,
                                    "communes": lignes}
    return out
