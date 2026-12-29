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
    """Indicateurs par pays : table ``europe`` (geo, poste, annee, valeur).
    Unités dans UNITES_EUROPE."""
    src = ctx.sources.sources.eurostat
    if not src.europe:
        return True
    eu = EurostatConnector(ctx.http, src.base_url)
    jeux = {
        # toutes les fonctions COFOG : divisions (GF01…GF10) et groupes (GF0101…), pour comparer
        # le détail (hôpitaux, vieillesse, enseignement secondaire…) entre pays
        "cofog": ("gov_10a_exp", {"unit": "PC_GDP", "sector": "S13", "na_item": "TE"},
                  "cofog99"),
        "comptes": ("gov_10a_main", {"unit": "PC_GDP", "sector": "S13",
                                     "na_item": ["TR", "TE", "B9", "D2REC", "D5REC", "D61REC",
                                                 "D1PAY", "D62PAY", "D41PAY"]}, "na_item"),
        "dette": ("gov_10dd_edpt1", {"unit": "PC_GDP", "sector": "S13", "na_item": "GD"},
                  "na_item"),
        # Retraites : bénéficiaires (vieillesse + survivants) et dépenses de pensions
        "pens_ben": ("spr_pns_ben", {"unit": "PER", "sex": "T", "spdepm": "TOTAL",
                                     "spscheme": "TOTAL", "spdepb": "OLD_SRV"}, "PENS_BEN"),
        "pens_exp": ("spr_exp_pens", {"unit": "MIO_EUR", "spdepm": "TOTAL",
                                      "spdepb": ["OLD", "AOLD", "PART", "SRV"]}, "spdepb"),
        "olddep": ("demo_pjanind", {"indic_de": "OLDDEP1"}, "indic_de"),
        # Niveau de vie : PIB par habitant en standard de pouvoir d'achat (UE à 27 = référence)
        "pib_pps": ("nama_10_pc", {"na_item": "B1GQ", "unit": "CP_PPS_EU27_2020_HAB"},
                    "PIB_PPS_HAB"),
        # Taux d'emprunt public à 10 ans (critère de convergence de Maastricht), moyenne annuelle
        "taux": ("irt_lt_mcby_a", {"int_rt": "MCBY"}, "TAUX10"),
        # Dépense par élève ou étudiant (établissements publics et privés), en standard de
        # pouvoir d'achat, par niveau d'enseignement
        "educ": ("educ_uoe_fini04", {"unit": "PPS", "sector": "TOT_SEC",
                                     "isced11": ["ED02", "ED1", "ED2", "ED3_4", "ED5-8",
                                                 "ED02-8"]}, "isced11"),
    }
    ok = True
    for jeu, (dataset, filtres, dim) in jeux.items():
        try:
            obs, labels = eu.fetch(dataset, {**filtres, "geo": src.europe}, src.depuis)
        except Exception as exc:
            log_event(log, "europe.failed", logging.ERROR, jeu=jeu, error=str(exc))
            ok = False
            continue
        # dim : dimension Eurostat portant le poste, ou nom de poste fixe (en majuscules)
        fixe = dim.isupper()

        def poste(o: Any, dim: str = dim, fixe: bool = fixe, jeu: str = jeu) -> str:
            if fixe:
                return dim
            if jeu in ("pens_exp", "educ"):
                return f"{jeu.upper()}_{o.dims[dim]}"
            return o.dims[dim]

        rows = [
            {"geo": o.dims["geo"], "pays": labels["geo"].get(o.dims["geo"], o.dims["geo"]),
             "poste": poste(o),
             "libelle": dim if fixe else labels[dim].get(o.dims[dim], o.dims[dim]),
             "annee": o.annee, "valeur": o.valeur}
            for o in obs
        ]
        if rows:  # un Parquet sans colonne ne se relit pas
            lake.write_partition(ctx.lake_root, "europe", {"jeu": jeu}, rows)
    # Taux à 10 ans mensuel de la France : point de départ du simulateur de dette
    try:
        obs, _ = eu.fetch("irt_lt_mcby_m", {"geo": src.geo, "int_rt": "MCBY"}, src.depuis)
        rows = [{"geo": src.geo, "periode": f"{o.annee}-{o.mois:02d}", "valeur": o.valeur}
                for o in obs if o.mois]
        if rows:
            lake.write_partition(ctx.lake_root, "taux_mensuel", {"geo": src.geo}, rows)
    except Exception as exc:
        log_event(log, "europe.failed", logging.ERROR, jeu="taux_mensuel", error=str(exc))
        ok = False
    return ok


UNITES_EUROPE = {
    "PENS_BEN": "personnes", "PENS_EXP": "M€", "OLDDEP1": "%", "PIB_PPS_HAB": "SPA par habitant",
    "TAUX10": "%", "EDUC": "SPA par élève",
}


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
    taux = {}
    if "taux_mensuel" in vues:
        sql = "SELECT periode, valeur FROM taux_mensuel ORDER BY periode"
        taux = dict(con.execute(sql).fetchall())
    return {
        "source": "Eurostat gov_10a_exp, gov_10a_main, gov_10dd_edpt1, spr_pns_ben, spr_exp_pens, "
        "demo_pjanind, nama_10_pc, irt_lt_mcby_a, irt_lt_mcby_m, educ_uoe_fini04",
        "unite": "% du PIB, sauf postes listés dans unites", "unites": UNITES_EUROPE,
        "pays": pays, "libelles": libelles, "valeurs": valeurs, "taux_10ans_mensuel_fr": taux,
    }
