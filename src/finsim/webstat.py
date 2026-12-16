"""Banque de France (Webstat) : séries de taux et de dette, si une clé d'API est fournie.

Webstat expose chaque série comme un jeu Opendatasoft (identifiant = clé de la série en
minuscules, points remplacés par des tirets). Les observations ne sont servies qu'avec une
clé personnelle (gratuite, compte sur webstat.banque-france.fr) : variable ``BDF_API_KEY``,
secret du dépôt en CI. Sans clé, le jeu est sauté sans erreur et la page garde ses autres
sources (Eurostat pour les taux à 10 ans).
"""

from __future__ import annotations

import logging
import os
from typing import TYPE_CHECKING, Any

from finsim.faits import Fait, ecrire_faits
from finsim.log import get_logger, log_event

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
CHAMPS_DATE = ("time_period", "time_period_start", "date", "period")
CHAMPS_VALEUR = ("obs_value", "value", "valeur")


def _champ(r: dict[str, Any], noms: tuple[str, ...]) -> Any:
    return next((r[n] for n in noms if r.get(n) is not None), None)


def faits_serie(serie: str, libelle: str, unite: str, rows: list[dict[str, Any]]) -> list[Fait]:
    out = []
    for r in rows:
        d, v = _champ(r, CHAMPS_DATE), _champ(r, CHAMPS_VALEUR)
        if d is None or v is None:
            continue
        d = str(d)
        try:
            montant = float(v)
            an = int(d[:4])
        except ValueError:
            continue
        out.append(Fait(annee=an, periode=d[:10] if len(d) > 4 else None,
                        source="Banque de France (Webstat)", referentiel="national",
                        perimetre="france", nomenclature="webstat", code=serie, libelle=libelle,
                        flux="taux" if unite == "PCT" else "encours", montant=montant,
                        unite=unite))  # type: ignore[arg-type]
    return out


def ingerer_webstat(ctx: Context) -> bool:
    src = ctx.sources.sources.webstat
    cle = os.environ.get("BDF_API_KEY")
    if src is None or not cle:
        log_event(log, "webstat.skipped", logging.INFO, raison="pas de BDF_API_KEY")
        return True
    faits: list[Fait] = []
    for s in src.series:
        url = f"{src.base_url}/catalog/datasets/{s.serie}/records"
        try:
            rows: list[dict[str, Any]] = []
            offset = 0
            while True:
                page = ctx.http.get_json(url, {"limit": 100, "offset": offset,
                                               "order_by": "time_period"},
                                         headers={"Authorization": f"Apikey {cle}"})
                lot = page.get("results", [])
                rows += lot
                offset += len(lot)
                if len(lot) < 100 or offset >= 10_000:
                    break
            faits += faits_serie(s.serie, s.libelle, s.unite, rows)
        except Exception as exc:  # une série en échec n'arrête pas les autres
            log_event(log, "webstat.failed", logging.WARNING, serie=s.serie, error=str(exc)[:300])
    if not faits:
        return False
    ecrire_faits(ctx.lake_root, "webstat", faits)
    return True


def exporter_webstat(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    try:
        rows = con.execute(
            "SELECT code, libelle, unite, coalesce(periode, CAST(annee AS VARCHAR)), montant "
            "FROM faits_publics WHERE jeu = 'webstat' ORDER BY 1, 4").fetchall()
    except Exception:
        return {}
    series: dict[str, dict[str, Any]] = {}
    for code, lib, unite, per, v in rows:
        series.setdefault(code, {"libelle": lib, "unite": unite, "obs": []})["obs"].append(
            [per, round(v, 4)])
    return {"webstat.json": {"series": series}} if series else {}
