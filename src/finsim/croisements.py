"""Sources de recoupement pour la carte des départements.

Les comptes OFGL disent ce que le département a payé. Deux producteurs publics indépendants
permettent de le vérifier et d'expliquer les trous :

- DREES, indicateurs sociaux départementaux (enquête Aide sociale) : dépenses brutes de RSA, APA,
  PCH, aide sociale à l'enfance, par habitant et par bénéficiaire ;
- CNAF, allocataires par prestation et par département : foyers au RSA et montants versés chaque
  mois par les CAF. Quand le RSA est recentralisé (Seine-Saint-Denis depuis 2022,
  Pyrénées-Orientales, Ariège, outre-mer), l'OFGL affiche un montant nul ; la CNAF montre ce que
  l'État verse à la place.

Seules des séries publiées telles quelles par ces producteurs sont reprises : aucune estimation.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from typing import TYPE_CHECKING, Any

from finsim.config import publie
from finsim.connectors.ods import OdsClient, odsql_any
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)

# Indicateurs DREES repris (id -> (libellé court, unité))
INDICATEURS_DREES = {
    "ms_depenses_brutes_rsa_hab": ("RSA, dépenses brutes", "€/hab"),
    "ms_depenses_brutes_rsa_benef_new": ("RSA, dépenses brutes", "€/bénéficiaire"),
    "pa_depenses_brutes_apa_hab": ("APA, dépenses brutes", "€/hab"),
    "pa_depenses_brutes_apa_benef": ("APA, dépenses brutes", "€/bénéficiaire"),
    "ph_depenses_brutes_pch_actp_hab": ("PCH et ACTP, dépenses brutes", "€/hab"),
    "ph_depenses_brutes_pch_actp_benef": ("PCH et ACTP, dépenses brutes", "€/bénéficiaire"),
    "ase_depenses_brutes_placement_hab": ("Aide sociale à l'enfance, placements", "€/hab"),
    "cont_depenses_brutes_aide_sociale_hab": ("Aide sociale, total des dépenses brutes", "€/hab"),
}

# Codes de la nouvelle diffusion des ISD (décembre 2026 : code_isd, dep, valeur) -> nos clés
CODES_ISD = {
    "FI01": "ms_depenses_brutes_rsa_hab", "FI02": "ms_depenses_brutes_rsa_benef_new",
    "FI03": "pa_depenses_brutes_apa_hab", "FI04": "pa_depenses_brutes_apa_benef",
    "FI05": "ph_depenses_brutes_pch_actp_hab", "FI06": "ph_depenses_brutes_pch_actp_benef",
    "FI07": "ase_depenses_brutes_placement_hab", "FI11": "cont_depenses_brutes_aide_sociale_hab",
}


def lignes_drees(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Lignes ISD au format ancien (id_indicateur, code_dep, value) ou nouveau (code_isd, dep,
    valeur) ; les indicateurs hors de INDICATEURS_DREES sont ignorés."""
    rows = []
    for r in records:
        ind = r.get("id_indicateur") or CODES_ISD.get(str(r.get("code_isd")))
        dep = _dep(r.get("code_dep") if "code_dep" in r else r.get("dep"))
        val = _nombre(r.get("value") if "value" in r else r.get("valeur"))
        if ind in INDICATEURS_DREES and dep and val is not None \
                and str(r.get("annee", "")).isdigit():
            rows.append({"source": "drees", "indicateur": ind, "annee": int(r["annee"]),
                         "mois": 0, "dep": dep, "valeur": val})
    return rows


# Poste OFGL de la carte -> indicateur DREES comparable (€/hab)
CORRESPONDANCES = {
    "Allocations RSA": "ms_depenses_brutes_rsa_hab",
    "Allocations APA": "pa_depenses_brutes_apa_hab",
    "Allocations PCH": "ph_depenses_brutes_pch_actp_hab",
}


# Codes DREES -> codes OFGL de la carte.
# « 69 » DREES = Rhône + Métropole de Lyon : remplacé par 69D.
ALIAS_DREES = {"6AE": "67A", "69M": "691", "69D": "69"}
HORS_CARTE_DREES = {"69", "1000", "20R", "NA"}  # agrégats (France, Corse, territoire du Rhône)


def _nombre(v: Any) -> float | None:
    try:
        return None if v in (None, "") else float(v)
    except (TypeError, ValueError):
        return None


def _dep(code: Any) -> str | None:
    c = str(code or "").strip().upper()
    if not c:
        return None
    return c.zfill(2) if c.isdigit() and len(c) < 2 else c


def ingerer_croisements(ctx: Context) -> list[str]:
    src = ctx.sources.sources.croisements
    if src is None:
        return []
    echecs = []
    try:
        ods = OdsClient(ctx.http, src.drees_base_url)
        # la DREES a changé le format des ISD en décembre 2026 : on lit l'un ou l'autre
        champs = {f["name"] for f in ctx.http.get_json(
            f"{src.drees_base_url}/catalog/datasets/{src.drees_isd}").get("fields", [])}
        if "code_isd" in champs:
            if not {"dep", "valeur"} <= champs:
                raise ValueError(f"DREES : {src.drees_isd} publié sans colonnes dep et valeur "
                                 f"(champs : {sorted(champs)}) ; données précédentes conservées")
            filtre = odsql_any("code_isd", list(CODES_ISD))
        else:
            filtre = odsql_any("id_indicateur", list(INDICATEURS_DREES))
        rows = lignes_drees(list(ods.records(src.drees_isd, where=filtre)))
        if not rows:
            raise ValueError("DREES : aucun indicateur")
        lake.write_partition(ctx.lake_root, "croisements", {"jeu": "drees"}, rows)
    except Exception as exc:  # noqa: BLE001 - signalé au journal, l'autre source continue
        log_event(log, "croisement.failed", logging.ERROR, job="drees", error=str(exc)[:300])
        echecs.append("drees")
    try:
        ods = OdsClient(ctx.http, src.cnaf_base_url)
        vus: set[tuple] = set()
        rows = []
        for r in ods.records(src.cnaf_ben_dep, select="dtreffre,numdep,indfoy_rsa,indmtt_rsa"):
            dep, mois = _dep(r.get("numdep")), str(r.get("dtreffre") or "")[:7]
            if not dep or len(mois) != 7 or (dep, mois) in vus:
                continue  # la CNAF publie certains mois sous l'ancien et le nouveau nom de région
            vus.add((dep, mois))
            a, m = int(mois[:4]), int(mois[5:7])
            for ind, champ in (("cnaf_rsa_foyers", "indfoy_rsa"),
                               ("cnaf_rsa_montant", "indmtt_rsa")):
                val = _nombre(r.get(champ))
                if val is not None:
                    rows.append({"source": "cnaf", "indicateur": ind, "annee": a, "mois": m,
                                 "dep": dep, "valeur": val})
        if not rows:
            raise ValueError("CNAF : aucune ligne")
        lake.write_partition(ctx.lake_root, "croisements", {"jeu": "cnaf"}, rows)
    except Exception as exc:  # noqa: BLE001
        log_event(log, "croisement.failed", logging.ERROR, job="cnaf", error=str(exc)[:300])
        echecs.append("cnaf")
    return echecs


def exporter_croisements(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "croisements" not in vues:
        return None
    valeurs: dict = defaultdict(lambda: defaultdict(dict))
    for ind, annee, dep, val in con.execute(
        "SELECT indicateur, annee, dep, valeur FROM croisements WHERE source = 'drees'"
    ).fetchall():
        if dep not in HORS_CARTE_DREES:
            valeurs[ind][str(annee)][ALIAS_DREES.get(dep, dep)] = round(val, 2)
    # DREES absente du lac (source en échec, ou jeu republié sans valeurs) : on garde les
    # valeurs DREES de la dernière version publiée plutôt que de vider la colonne de la carte
    if not any(k in valeurs for k in INDICATEURS_DREES):
        avant = (publie("croisements.json") or {}).get("valeurs", {})
        for k in INDICATEURS_DREES:
            if k in avant:
                valeurs[k] = avant[k]
    # CNAF : année civile complète seulement ; montant = somme des 12 mois, foyers = moyenne
    for annee, dep, montant, foyers in con.execute(
        "SELECT annee, dep, "
        "sum(valeur) FILTER (WHERE indicateur = 'cnaf_rsa_montant'), "
        "avg(valeur) FILTER (WHERE indicateur = 'cnaf_rsa_foyers') "
        "FROM croisements WHERE source = 'cnaf' GROUP BY annee, dep "
        "HAVING count(DISTINCT mois) = 12 ORDER BY annee"
    ).fetchall():
        if montant is not None:
            valeurs["cnaf_rsa_montant"][str(annee)][dep] = round(montant)
        if foyers is not None:
            valeurs["cnaf_rsa_foyers"][str(annee)][dep] = round(foyers)
    if not valeurs:
        return None
    libelles = {k: {"lib": lib, "unite": u, "source": "DREES, enquête Aide sociale (ISD)"}
                for k, (lib, u) in INDICATEURS_DREES.items()}
    cnaf = "CNAF, allocataires par prestation et par département (s_ben_dep)"
    libelles["cnaf_rsa_montant"] = {"lib": "RSA versé par les CAF (année)", "unite": "€",
                                   "source": cnaf}
    libelles["cnaf_rsa_foyers"] = {"lib": "Foyers au RSA (moyenne mensuelle)", "unite": "foyers",
                                  "source": cnaf}
    return {
        "source": "DREES (indicateurs sociaux départementaux) et CNAF (data.caf.fr)",
        "indicateurs": libelles,
        "correspondances": CORRESPONDANCES,
        "valeurs": valeurs,
    }
