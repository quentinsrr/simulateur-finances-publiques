"""Prix de vente des logements par commune : statistiques DVF d'Etalab (DGFiP, Demandes de
valeurs foncières), mensuelles, par département et par commune.

Ingestion : table ``dvf`` (annee, echelle, code, nom, dep, type, prix, nb, mois) : prix au m²
annuel = moyenne des prix médians mensuels pondérée par le nombre de ventes du mois.
Export : ``web/data/prix.json`` (France, départements, années complètes),
``web/data/prix/<dep>.json`` (communes) et ``web/data/sections/<dep>.json`` (sections
cadastrales, pour la carte des quartiers), chargés à la demande.
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

import duckdb

from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    from finsim.pipeline import Context

log = get_logger(__name__)
URL = "https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/dvf/stats_dvf.csv"
TYPES = ("appartement", "maison")
# Paris, Lyon, Marseille : détaillés par arrondissement, comme dans la Carte des loyers
VILLES_A_ARRONDISSEMENTS = {"75056", "69123", "13055"}
SOURCE = ("DGFiP, Demandes de valeurs foncières (DVF), statistiques mensuelles d'Etalab : prix "
          "médian au m² des ventes de logements, par commune")

AGREGAT = """
SELECT substr(annee_mois, 1, 4) AS annee, echelle_geo AS echelle, code_geo AS code,
       any_value(libelle_geo) AS nom,
       CASE WHEN echelle_geo IN ('commune', 'section') AND code_geo LIKE '97%'
              THEN substr(code_geo, 1, 3)
            WHEN echelle_geo IN ('commune', 'section') THEN substr(code_geo, 1, 2)
            ELSE code_geo END AS dep,
       '{t}' AS type,
       sum(TRY_CAST(med_prix_m2_{t} AS DOUBLE) * TRY_CAST(nb_ventes_{t} AS DOUBLE))
         / sum(TRY_CAST(nb_ventes_{t} AS DOUBLE)) AS prix,
       CAST(sum(TRY_CAST(nb_ventes_{t} AS DOUBLE)) AS INTEGER) AS nb,
       count(DISTINCT annee_mois) AS mois
FROM read_csv(?, all_varchar = true, quote = '"', header = true)
WHERE echelle_geo IN ('nation', 'departement', 'commune', 'section')
  AND TRY_CAST(med_prix_m2_{t} AS DOUBLE) > 0 AND TRY_CAST(nb_ventes_{t} AS DOUBLE) > 0
GROUP BY ALL
"""


def agreger(chemin: str) -> list[dict[str, Any]]:
    con = duckdb.connect()
    rows: list[dict[str, Any]] = []
    for t in TYPES:
        cur = con.execute(AGREGAT.format(t=t), [chemin])
        cols = [c[0] for c in cur.description]
        rows += [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]
    return rows


def ingerer_dvf(ctx: Context) -> bool:
    dest = ctx.cache_dir / "dvf" / "stats_dvf.csv"
    try:
        ctx.http.download(URL, dest)
        rows = agreger(str(dest))
        if sum(r["echelle"] == "commune" for r in rows) < 50000:
            raise ValueError("trop peu de communes")
    except Exception as exc:
        log_event(log, "dvf.failed", logging.ERROR, error=str(exc)[:300])
        return False
    lake.write_partition(ctx.lake_root, "dvf", {"source": "etalab"}, rows)
    return True


def exporter_dvf(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "dvf" not in vues:
        return {}
    # années complètes : douze mois de ventes pour l'ensemble des départements
    ans = [r[0] for r in con.execute(
        "SELECT annee FROM dvf WHERE echelle = 'departement' GROUP BY annee "
        "HAVING max(mois) = 12 ORDER BY annee").fetchall()]
    rows = con.execute(
        "SELECT annee, echelle, code, nom, dep, type, prix, nb FROM dvf WHERE annee IN "
        f"({','.join('?' * len(ans))}) ORDER BY code", ans).fetchall() if ans else []
    r0 = lambda v: None if v is None else round(v)  # noqa: E731
    france: dict[str, dict[str, Any]] = {t: {} for t in TYPES}
    deps: dict[str, dict[str, Any]] = {}
    communes: dict[str, dict[str, Any]] = {}
    sections: dict[str, dict[str, Any]] = {}
    for an, ech, code, nom, dep, t, prix, nb in rows:
        if ech == "nation":
            france[t][an] = r0(prix)
        elif ech == "departement":
            deps.setdefault(code, {x: {} for x in TYPES})[t][an] = r0(prix)
        elif ech == "section":
            sc = sections.setdefault(code, {"dep": dep, "n": 0, **{x: {} for x in TYPES}})
            sc[t][an] = r0(prix)
            sc["n"] += nb
        elif code not in VILLES_A_ARRONDISSEMENTS:
            c = communes.setdefault(code, {"nom": nom, "dep": dep, "n": {},
                                           **{x: {} for x in TYPES}})
            c[t][an] = r0(prix)
            c["n"][an] = c["n"].get(an, 0) + nb
    out: dict[str, Any] = {"prix.json": {"source": SOURCE, "annees": ans, "france": france,
                                         "departements": deps}}
    for d in sorted({c["dep"] for c in communes.values()}):
        out[f"prix/{d}.json"] = {"dep": d, "annees": ans, "communes": [
            [code, c["nom"], *[[c[t].get(a) for a in ans] for t in TYPES], c["n"].get(ans[-1], 0)]
            for code, c in sorted(communes.items()) if c["dep"] == d]}
    # sections : {code: [[prix appartements par année], [prix maisons], ventes sur la période]}
    par_dep: dict[str, dict[str, Any]] = {}
    for code, sc in sorted(sections.items()):
        par_dep.setdefault(sc["dep"], {})[code] = [
            *[[sc[t].get(a) for a in ans] for t in TYPES], sc["n"]]
    for d, ss in par_dep.items():
        out[f"sections/{d}.json"] = {"dep": d, "annees": ans, "sections": ss}
    return out
