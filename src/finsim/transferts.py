"""Argent qui part à l'étranger et qui en vient : envois de fonds des ménages et aide publique.

- Eurostat ``bop_rem6`` (balance des paiements, Banque de France) : envois de fonds des
  travailleurs (D752W, transferts courants entre ménages : Western Union, virements, mandats…)
  et rémunération des salariés (D1, frontaliers), au débit (sortant) et au crédit (entrant),
  par pays ou région partenaire. Millions d'euros.
- OCDE, statistiques du CAD (``DF_DAC1``) : aide publique au développement de la France, en
  équivalent-don (mesure officielle depuis 2018), en euros courants, et en % du RNB.
"""

from __future__ import annotations

import contextlib
import csv
import io
from collections import defaultdict
from typing import TYPE_CHECKING, Any

from finsim.connectors.eurostat import EurostatConnector
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

POSTES_BOP = ["D752W", "D1"]
# Mesures CAD (DF_DAC1) reprises, flux « équivalent-don » (1160), euros courants (XDC, V)
MESURES_APD = {
    "1010": "APD totale",
    "1015": "APD bilatérale",
    "2000": "APD multilatérale",
    "2102": "dont institutions de l'UE",
    "1820": "dont accueil des réfugiés en France",
    "1500": "dont bourses et frais d'étudiants en France",
}


def lignes_apd(texte: str) -> list[dict[str, Any]]:
    """CSV SDMX de l'OCDE -> lignes du lac (millions d'euros ; % du RNB pour la mesure ratio)."""
    rows: list[dict[str, Any]] = []
    for x in csv.DictReader(io.StringIO(texte)):
        try:
            v, an = float(x["OBS_VALUE"]), int(x["TIME_PERIOD"])
        except (KeyError, ValueError):
            continue
        m, flux, unite = x.get("MEASURE"), x.get("FLOW_TYPE"), x.get("UNIT_MEASURE")
        if flux == "1160" and unite == "XDC" and x.get("PRICE_BASE") == "V" and m in MESURES_APD:
            mult = int(x.get("UNIT_MULT") or 6)
            rows.append({"source": "ocde", "poste": m, "sens": "DEB", "partenaire": "_Z",
                         "annee": an, "valeur": v * 10 ** (mult - 6)})
        elif m == "11002" and flux == "1160" and unite == "PT_B5G":
            rows.append({"source": "ocde", "poste": "PT_RNB", "sens": "DEB", "partenaire": "_Z",
                         "annee": an, "valeur": v})
    return rows


def ingerer_transferts(ctx: Context) -> bool:
    src = ctx.sources.sources.transferts
    if src is None:
        return True
    eurostat = EurostatConnector(ctx.http, ctx.sources.sources.eurostat.base_url)
    obs, labels = eurostat.fetch(src.dataset_bop, {"geo": "FR", "currency": "MIO_EUR",
                                                   "bop_item": POSTES_BOP}, src.depuis)
    libs = labels.get("partner", {})
    rows = [{"source": "eurostat", "poste": o.dims["bop_item"], "sens": o.dims["stk_flow"],
             "partenaire": o.dims["partner"], "partenaire_lib": libs.get(o.dims["partner"]),
             "annee": o.annee, "valeur": o.valeur}
            for o in obs if o.dims.get("stk_flow") in ("DEB", "CRE")]
    # L'APD est un complément : en cas d'échec de l'OCDE, les envois de fonds restent publiés
    with contextlib.suppress(Exception):
        params = {"startPeriod": str(src.depuis), "format": "csvfilewithlabels"}
        rows += lignes_apd(ctx.http.get_text(src.ocde_apd_url, params))
    if not rows:
        return False
    lake.write_partition(ctx.lake_root, "transferts", {"jeu": "transferts"}, rows)
    return True


def exporter_transferts(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "transferts" not in vues:
        return None
    bop: dict = defaultdict(dict)  # "poste|sens|partenaire" -> {annee: valeur}
    libelles: dict[str, str] = {}
    apd: dict = defaultdict(dict)
    for source, poste, sens, part, lib, an, v in con.execute(
        "SELECT source, poste, sens, partenaire, any_value(partenaire_lib), annee, max(valeur) "
        "FROM transferts GROUP BY ALL ORDER BY annee"
    ).fetchall():
        if source == "eurostat":
            bop[f"{poste}|{sens}|{part}"][str(an)] = v
            if lib:
                libelles[part] = lib
        else:
            apd[poste][str(an)] = round(v, 2)
    if not bop:
        return None
    return {
        "source": "Eurostat bop_rem6 (balance des paiements, Banque de France) ; OCDE, CAD "
                  "(DF_DAC1), aide publique au développement en équivalent-don",
        "unite": "millions d'euros courants (APD : idem ; PT_RNB en % du RNB)",
        "bop": bop, "libelles": libelles, "apd": apd, "apd_libelles": MESURES_APD,
    }
