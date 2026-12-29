"""Taux de chômage localisé par département : Insee, BDM (flux ``TAUX-CHOMAGE``), trimestriel,
corrigé des variations saisonnières, depuis 1982 (1996 et suivantes pour les outre-mer).

Ingestion : table ``chomage`` (zone, periode, valeur) : ``FR`` (France hors Mayotte) et les
départements (code sans le préfixe ``D`` de l'Insee).
Export : ``web/data/chomage.json`` : moyennes annuelles des années complètes et dernier
trimestre publié.
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from finsim.inflation import parse_series
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
URL = "https://bdm.insee.fr/series/sdmx/data/TAUX-CHOMAGE"
DEPUIS = "2003"
SOURCE = ("Insee, taux de chômage localisé (au sens du BIT) par département, corrigé des "
          "variations saisonnières, moyenne annuelle des quatre trimestres")


def lignes(xml: str) -> list[dict[str, Any]]:
    out = []
    for s in parse_series(xml):
        a = s["attrs"]
        zone = a.get("REF_AREA", "")
        if a.get("INDICATEUR") != "TAUX_CHOMAGE_LOCALISE" or a.get("CORRECTION") != "CVS":
            continue
        if zone.startswith("D"):
            zone = zone[1:]
        elif zone == "FR-D976":  # France entière hors Mayotte
            zone = "FR"
        else:
            continue
        out += [{"zone": zone, "periode": p, "valeur": v} for p, v in s["obs"].items()]
    return out


def ingerer_chomage(ctx: Context) -> bool:
    try:
        rows = lignes(ctx.http.get_text(URL, {"startPeriod": f"{DEPUIS}-Q1"}))
        if len({r["zone"] for r in rows}) < 95:
            raise ValueError("trop peu de départements")
    except Exception as exc:
        log_event(log, "chomage.failed", logging.ERROR, error=str(exc)[:300])
        return False
    lake.write_partition(ctx.lake_root, "chomage", {"source": "insee"}, rows)
    return True


def exporter_chomage(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "chomage" not in vues:
        return {}
    rows = con.execute("""
        SELECT zone, substr(periode, 1, 4) AS an, avg(valeur), count(*)
        FROM chomage GROUP BY ALL HAVING count(*) = 4 ORDER BY an""").fetchall()
    (dernier,) = con.execute("SELECT max(periode) FROM chomage WHERE zone = 'FR'").fetchone()
    der = dict(con.execute("SELECT zone, valeur FROM chomage WHERE periode = ?",
                           [dernier]).fetchall())
    series: dict[str, dict[str, float]] = {}
    for zone, an, v, _n in rows:
        series.setdefault(zone, {})[an] = round(v, 1)
    return {"chomage.json": {
        "source": SOURCE, "annees": sorted({r[1] for r in rows}), "france": series.pop("FR", {}),
        "departements": series, "dernier": {"periode": dernier, "valeurs": der}}}
