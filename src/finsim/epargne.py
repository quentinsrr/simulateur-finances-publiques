"""Épargne des ménages : taux réglementés, fiscalité, encours, inflation et coût des niches.

Ingestion : table ``epargne_inflation`` (indice des prix harmonisé, moyenne annuelle, Eurostat).
Export : ``web/data/epargne.json``, qui réunit ``config/epargne.yml`` (tenu à la main et sourcé),
l'inflation et le coût des exonérations d'épargne (dépenses fiscales du PLF, table
``depenses_fiscales`` écrite par le jeu « impots »).
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from finsim.config import load_epargne
from finsim.connectors.eurostat import EurostatConnector
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context


def ingerer_epargne(ctx: Context) -> bool:
    cfg = load_epargne().inflation
    eurostat = EurostatConnector(ctx.http, ctx.sources.sources.eurostat.base_url)
    obs, _ = eurostat.fetch(cfg.dataset, {"geo": "FR", "coicop": "CP00", "unit": "RCH_A_AVG"},
                            cfg.depuis)
    rows = [{"annee": o.annee, "inflation": o.valeur} for o in obs if o.mois is None]
    if not rows:
        return False
    lake.write_partition(ctx.lake_root, "epargne_inflation", {"jeu": "eurostat"}, rows)
    return True


def _niches(con: duckdb.DuckDBPyConnection, codes: set[str]) -> list[dict[str, Any]]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "depenses_fiscales" not in vues or not codes:
        return []
    cols = [c[0] for c in con.execute("DESCRIBE depenses_fiscales").fetchall()]
    montants = sorted(c for c in cols if c.startswith("montant_"))
    # dernière édition du PLF ; le budget vert découpe certaines niches en parts : on les somme
    lignes = con.execute(
        f"SELECT code, min(regexp_replace(libelle, '\\s+-\\s+part\\b.*$', '', 'i')), "
        f"{', '.join(f'sum({c})' for c in montants)} FROM depenses_fiscales "
        f"WHERE annee = (SELECT max(annee) FROM depenses_fiscales) "
        f"AND code IN ({', '.join('?' * len(codes))}) GROUP BY code",
        sorted(codes),
    ).fetchall()
    return [{"code": code, "lib": lib,
             "m": {c.removeprefix("montant_"): round(v) for c, v in zip(montants, vals, strict=True)
                   if v is not None}}
            for code, lib, *vals in sorted(lignes)]


def exporter_epargne(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    cfg = load_epargne()
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    inflation = {}
    if "epargne_inflation" in vues:
        inflation = {str(a): v for a, v in con.execute(
            "SELECT annee, max(inflation) FROM epargne_inflation GROUP BY 1 ORDER BY 1"
        ).fetchall()}
    codes = {c for lv in cfg.livrets.values() for c in lv.niches}
    codes |= set(cfg.pel.niches) | set(cfg.niches_autres)
    return {"epargne.json": {
        **cfg.model_dump(exclude={"inflation"}),
        "inflation": inflation,
        "inflation_source": "Eurostat, indice des prix à la consommation harmonisé "
                            "(prc_hicp_aind), France, variation annuelle moyenne",
        "niches": _niches(con, codes),
    }}
