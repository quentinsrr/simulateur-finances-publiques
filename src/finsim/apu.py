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
    # clé = nom de partition ; valeur = (jeu Eurostat, filtres, dimension portant le poste)
    jeux = {
        # gov_10q_ggdebt (4e trimestre = fin d'année) : seule série de dette Maastricht
        # couvrant chaque sous-secteur depuis 2010 (edpt1/ggd ne les donnent que depuis 2020-21)
        "gov_10q_ggdebt": (
            "gov_10q_ggdebt",
            {"geo": src.geo, "unit": UNITES, "sector": src.secteurs, "na_item": "GD"},
            "na_item",
        ),
        "gov_10a_main_secteurs": (
            "gov_10a_main",
            {"geo": src.geo, "unit": "MIO_EUR", "sector": src.secteurs,
             "na_item": src.postes_secteurs},
            "na_item",
        ),
        "gov_10a_exp": (
            "gov_10a_exp",
            {"geo": src.geo, "unit": UNITES, "sector": src.secteurs, "na_item": "TE"},
            "cofog99",
        ),
        "gov_10a_main": (
            "gov_10a_main",
            {"geo": src.geo, "unit": UNITES, "sector": "S13", "na_item": src.postes_comptes},
            "na_item",
        ),
        "tps00001": ("tps00001", {"geo": src.geo, "indic_de": "JAN"}, "indic_de"),
    }
    if src.postes_impots:
        # impôts et cotisations, par administration qui les perçoit (S212 : Union européenne)
        jeux["gov_10a_taxag"] = (
            "gov_10a_taxag",
            {"geo": src.geo, "unit": "MIO_EUR", "sector": [*src.secteurs, "S212"],
             "na_item": src.postes_impots},
            "na_item",
        )
    ok = True
    for jeu, (dataset, filtres, dim_poste) in jeux.items():
        try:
            obs, labels = eu.fetch(dataset, filtres, src.depuis)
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
    soldes: dict = defaultdict(lambda: defaultdict(dict))
    dette: dict = defaultdict(lambda: defaultdict(dict))
    impots: dict = defaultdict(lambda: defaultdict(dict))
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
        elif jeu == "gov_10a_main_secteurs":
            soldes[secteur][poste][str(annee)] = valeur
        elif jeu == "gov_10q_ggdebt":
            dette[secteur][unite][str(annee)] = valeur
        elif jeu == "gov_10a_taxag":
            impots[secteur][poste][str(annee)] = valeur
        else:
            population[str(annee)] = valeur
    # Années completes seulement : le total COFOG des APU doit être publié.
    completes = sorted(
        a for a in annees if str(a) in depenses["S13"]["MIO_EUR"].get("TOTAL", {})
    )
    return {
        "source": "Eurostat gov_10a_exp, gov_10a_main, gov_10q_ggdebt, gov_10a_taxag, tps00001",
        "annees": completes,
        "population": population,
        "libelles": libelles,
        "depenses": depenses,
        "comptes": comptes,
        "soldes": soldes,  # TR, TE, B9 par sous-secteur, M€
        "dette": dette,  # dette Maastricht par sous-secteur, M€ et % du PIB
        "impots": impots,  # impôts et cotisations par administration bénéficiaire, M€
    }


# --- comparaison européenne ---------------------------------------------------------------

def ingerer_europe(ctx: Context) -> bool:
    """Indicateurs en % du PIB par pays : table ``europe`` (geo, poste, annee, valeur)."""
    src = ctx.sources.sources.eurostat
    if not src.europe:
        return True
    eu = EurostatConnector(ctx.http, src.base_url)
    cofog = ["TOTAL", *[f"GF{i:02d}" for i in range(1, 11)]]
    jeux = {
        "cofog": ("gov_10a_exp", {"unit": "PC_GDP", "sector": "S13", "na_item": "TE",
                                  "cofog99": cofog}, "cofog99"),
        "comptes": ("gov_10a_main", {"unit": "PC_GDP", "sector": "S13",
                                     "na_item": ["TR", "TE", "B9", "D2REC", "D5REC", "D61REC",
                                                 "D1PAY", "D62PAY", "D41PAY"]}, "na_item"),
        "dette": ("gov_10dd_edpt1", {"unit": "PC_GDP", "sector": "S13", "na_item": "GD"},
                  "na_item"),
    }
    ok = True
    for jeu, (dataset, filtres, dim) in jeux.items():
        try:
            obs, labels = eu.fetch(dataset, {**filtres, "geo": src.europe}, src.depuis)
        except Exception as exc:
            log_event(log, "europe.failed", logging.ERROR, jeu=jeu, error=str(exc))
            ok = False
            continue
        rows = [
            {"geo": o.dims["geo"], "pays": labels["geo"].get(o.dims["geo"], o.dims["geo"]),
             "poste": o.dims[dim], "libelle": labels[dim].get(o.dims[dim], o.dims[dim]),
             "annee": o.annee, "valeur": o.valeur}
            for o in obs
        ]
        lake.write_partition(ctx.lake_root, "europe", {"jeu": jeu}, rows)
    return ok


def exporter_europe(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "europe" not in vues:
        return None
    pays: dict[str, str] = {}
    libelles: dict[str, str] = {}
    valeurs: dict = defaultdict(lambda: defaultdict(dict))
    for geo, nom, poste, lib, annee, v in con.execute(
        "SELECT geo, pays, poste, libelle, annee, valeur FROM europe ORDER BY annee"
    ).fetchall():
        pays[geo], libelles[poste] = nom, lib
        valeurs[poste][geo][str(annee)] = v
    return {
        "source": "Eurostat gov_10a_exp, gov_10a_main, gov_10dd_edpt1",
        "unite": "% du PIB", "pays": pays, "libelles": libelles, "valeurs": valeurs,
    }
