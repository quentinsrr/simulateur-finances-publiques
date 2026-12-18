"""Logement et salaires : séries de l'Insee (BDM) et de la BCE lues par identifiant.

Ingestion : table ``menages`` (jeu, source, serie, periode, valeur), une partition par jeu et par
source de ``config/menages.yml`` ; une source en échec garde sa partition précédente.
Export : ``web/data/logement.json`` et ``web/data/salaires.json``.
"""

from __future__ import annotations

import csv
import io
import logging
from typing import TYPE_CHECKING, Any

from finsim.config import load_menages
from finsim.inflation import parse_series
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
SOURCES = {
    "logement": "Insee (indices Notaires-Insee des prix des logements anciens, salaires), "
                "Banque centrale européenne (taux des crédits à l'habitat)",
    "salaires": "Insee (Smic, distribution des salaires du secteur privé en équivalent temps "
                "plein)",
}


def parse_csv_bce(texte: str) -> dict[str, float]:
    """Observations d'une réponse ``format=csvdata`` de l'API de la BCE."""
    return {r["TIME_PERIOD"]: float(r["OBS_VALUE"]) for r in csv.DictReader(io.StringIO(texte))
            if r.get("TIME_PERIOD") and r.get("OBS_VALUE") not in (None, "", "NaN")}


def ingerer_menages(ctx: Context, jeu: str) -> list[str]:
    cfg = load_menages()
    j = cfg.jeux[jeu]
    echecs = []
    if j.insee:
        try:
            par_id = {s.id: k for k, s in j.insee.items()}
            xml = ctx.http.get_text(f"{cfg.insee_url}/data/SERIES_BDM/{'+'.join(par_id)}",
                                    {"startPeriod": str(cfg.depuis)})
            rows = [{"jeu": jeu, "source": "insee", "serie": par_id[s["attrs"]["IDBANK"]],
                     "periode": p, "valeur": v}
                    for s in parse_series(xml) if s["attrs"].get("IDBANK") in par_id
                    for p, v in s["obs"].items()]
            manque = set(j.insee) - {r["serie"] for r in rows}
            if manque:
                raise ValueError(f"séries absentes : {sorted(manque)}")
            lake.write_partition(ctx.lake_root, "menages", {"jeu": jeu, "source": "insee"}, rows)
        except Exception as exc:
            log_event(log, "menages.failed", logging.ERROR, jeu=jeu, source="insee",
                      error=str(exc)[:300])
            echecs.append("insee")
    if j.bce:
        try:
            rows = []
            for k, s in j.bce.items():
                obs = parse_csv_bce(ctx.http.get_text(f"{cfg.bce_url}/data/{s.id}",
                                                      {"format": "csvdata"}))
                if not obs:
                    raise ValueError(f"{k} : aucune observation")
                rows += [{"jeu": jeu, "source": "bce", "serie": k, "periode": p, "valeur": v}
                         for p, v in obs.items()]
            lake.write_partition(ctx.lake_root, "menages", {"jeu": jeu, "source": "bce"}, rows)
        except Exception as exc:
            log_event(log, "menages.failed", logging.ERROR, jeu=jeu, source="bce",
                      error=str(exc)[:300])
            echecs.append("bce")
    return echecs


def exporter_menages(con: duckdb.DuckDBPyConnection, jeu: str) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "menages" not in vues:
        return None
    j = load_menages().jeux[jeu]
    libs = {k: s.lib for k, s in {**j.insee, **j.bce}.items()}
    series: dict[str, dict[str, Any]] = {}
    for serie, periode, valeur in con.execute(
        "SELECT serie, periode, max(valeur) FROM menages WHERE jeu = ? "
        "GROUP BY serie, periode ORDER BY periode", [jeu]
    ).fetchall():
        if serie in libs:
            series.setdefault(serie, {"lib": libs[serie], "obs": {}})["obs"][periode] = round(
                valeur, 3)
    if not series:
        return None
    return {"source": SOURCES[jeu], "series": {k: series[k] for k in libs if k in series}}
