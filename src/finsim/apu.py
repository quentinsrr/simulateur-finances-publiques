"""Vue d'ensemble des administrations publiques (APU) à partir d'Eurostat.

Ingestion : trois jeux -> table ``apu`` du lac (une partition par jeu, remplacée à chaque run).
Export : ``web/data/apu.json``, consommé par les pages « où va l'argent », « qui dépense » et
les pages par fonction (retraites, santé, enseignement...).

Colonnes de la table : jeu, secteur, poste, libelle, unite, annee, valeur.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from typing import TYPE_CHECKING, Any

from finsim.connectors.eurostat import EurostatConnector
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)

UNITES = ["MIO_EUR", "PC_GDP"]  # millions d'euros, % du PIB


def ingerer_apu(ctx: Context) -> bool:
    src = ctx.sources.sources.eurostat
    eu = EurostatConnector(ctx.http, src.base_url)
    jeux = {
        "gov_10a_exp": (
            {"geo": src.geo, "unit": UNITES, "sector": src.secteurs, "na_item": "TE"},
            "cofog99",
        ),
        "gov_10a_main": (
            {"geo": src.geo, "unit": UNITES, "sector": "S13", "na_item": src.postes_comptes},
            "na_item",
        ),
        "tps00001": ({"geo": src.geo, "indic_de": "JAN"}, "indic_de"),
    }
    ok = True
    for jeu, (filtres, dim_poste) in jeux.items():
        try:
            obs, labels = eu.fetch(jeu, filtres, src.depuis)
        except Exception as exc:  # un jeu en échec n'empêche pas les autres
            log_event(log, "apu.failed", logging.ERROR, jeu=jeu, error=str(exc))
            ok = False
            continue
        rows = [
            {
                "secteur": o.dims.get("sector", src.geo),
                "poste": o.dims[dim_poste],
                "libelle": labels[dim_poste].get(o.dims[dim_poste], o.dims[dim_poste]),
                "unite": o.dims.get("unit", "NR"),
                "annee": o.annee,
                "valeur": o.valeur,
            }
            for o in obs
        ]
        lake.write_partition(ctx.lake_root, "apu", {"jeu": jeu}, rows)
    return ok


def exporter_apu(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    """Structure compacte : valeurs indexées par année (chaîne), montants en M€ ou % du PIB."""
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "apu" not in vues:
        return None
    rows = con.execute(
        "SELECT jeu, secteur, poste, libelle, unite, annee, valeur FROM apu ORDER BY annee"
    ).fetchall()
    depenses: dict = defaultdict(lambda: defaultdict(lambda: defaultdict(dict)))
    comptes: dict = defaultdict(lambda: defaultdict(dict))
    population: dict[str, float] = {}
    libelles: dict[str, str] = {}
    annees: set[int] = set()
    for jeu, secteur, poste, libelle, unite, annee, valeur in rows:
        libelles[poste] = libelle
        if jeu == "gov_10a_exp":
            depenses[secteur][unite][poste][str(annee)] = valeur
            annees.add(annee)
        elif jeu == "gov_10a_main":
            comptes[unite][poste][str(annee)] = valeur
        else:
            population[str(annee)] = valeur
    # Années completes seulement : le total COFOG des APU doit être publié.
    completes = sorted(
        a for a in annees if str(a) in depenses["S13"]["MIO_EUR"].get("TOTAL", {})
    )
    return {
        "source": "Eurostat gov_10a_exp, gov_10a_main, tps00001",
        "annees": completes,
        "population": population,
        "libelles": libelles,
        "depenses": depenses,
        "comptes": comptes,
    }
