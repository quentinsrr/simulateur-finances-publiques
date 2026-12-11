"""Séries longues de l'Insee (BDM, API SDMX) : PIB et déflateur depuis 1949.

Ingestion : table ``insee`` (serie, annee, valeur). Export : ``web/data/macro.json``.
"""

from __future__ import annotations

import logging
import xml.etree.ElementTree as ET
from typing import TYPE_CHECKING, Any

from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)


def parse_sdmx(xml: str) -> dict[int, float]:
    """Observations annuelles d'une série SDMX-ML, multipliées par UNIT_MULT."""
    racine = ET.fromstring(xml)
    out: dict[int, float] = {}
    for serie in racine.iter():
        if not serie.tag.endswith("Series"):
            continue
        mult = 10 ** int(serie.get("UNIT_MULT", "0"))
        for obs in serie:
            periode, valeur = obs.get("TIME_PERIOD"), obs.get("OBS_VALUE")
            if periode and valeur not in (None, "", "NaN") and periode.isdigit():
                out[int(periode)] = float(valeur) * mult
    return out


def ingerer_insee(ctx: Context) -> bool:
    src = ctx.sources.sources.insee
    if src is None:
        return True
    ok = True
    for nom, idbank in src.series.items():
        try:
            obs = parse_sdmx(ctx.http.get_text(f"{src.base_url}/data/SERIES_BDM/{idbank}"))
            if not obs:
                raise ValueError("série vide")
        except Exception as exc:
            log_event(log, "insee.failed", logging.ERROR, serie=nom, error=str(exc)[:300])
            ok = False
            continue
        rows = [
            {"serie": nom, "idbank": idbank, "annee": a, "valeur": v}
            for a, v in sorted(obs.items())
        ]
        lake.write_partition(ctx.lake_root, "insee", {"serie": nom}, rows)
    return ok


def exporter_insee(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "insee" not in vues:
        return None
    series: dict[str, dict[str, float]] = {}
    requete = "SELECT serie, annee, valeur FROM insee ORDER BY annee"
    for nom, annee, v in con.execute(requete).fetchall():
        series.setdefault(nom, {})[str(annee)] = v
    return {
        "source": "Insee, comptes nationaux annuels base 2020 (BDM)",
        "unites": {"pib": "€ courants", "prix_pib": "indice base 100 en 2020"},
        **series,
    }
