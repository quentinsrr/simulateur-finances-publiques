"""Fonction publique : effectifs, salaires, métiers, point d'indice (Insee).

- BDM (SDMX) : effectifs des trois versants au 31 décembre, par ministère (État), par type
  d'employeur (territoriale, hospitalière), par département et région, pour 100 habitants et pour
  100 salariés (source SIASP) ; indice de traitement brut et net par catégorie A, B, C.
- Melodi : séries longues des salaires nets en équivalent temps plein (euros constants) par
  versant, statut, sexe, âge et déciles ; effectifs et salaires par métier (PCS détaillée) pour la
  dernière année publiée.
"""

from __future__ import annotations

import csv
import io
import logging
import re
import zipfile
from collections import defaultdict
from typing import TYPE_CHECKING, Any

from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)

_SERIE = re.compile(r"<Series ([^>]*)>(.*?)</Series>", re.S)
_ATTR = re.compile(r'(\w+)="([^"]*)"')
_OBS = re.compile(r'<Obs TIME_PERIOD="([^"]+)" OBS_VALUE="([^"]*)"')


def parse_bdm(flux: str, xml: str) -> list[dict[str, Any]]:
    rows = []
    for attrs, corps in _SERIE.findall(xml):
        a = dict(_ATTR.findall(attrs))
        zone = a.get("REF_AREA", "")
        if zone.startswith("97X"):
            continue
        titre = a.get("TITLE_FR", "")
        for periode, v in _OBS.findall(corps):
            try:
                val = float(v)
            except ValueError:
                continue
            if val != val:  # NaN
                continue
            rows.append({"flux": flux, "zone": zone, "titre": titre,
                         "unite": a.get("UNIT_MEASURE", ""), "periode": periode, "valeur": val})
    return rows


def _csv_zip(contenu: bytes, suffixe: str = "_data.csv") -> list[dict[str, str]]:
    z = zipfile.ZipFile(io.BytesIO(contenu))
    nom = next(n for n in z.namelist() if n.endswith(suffixe))
    return list(csv.DictReader(io.StringIO(z.read(nom).decode("utf-8-sig")), delimiter=";"))


def _melodi(ctx: Context, base: str, jeu: str, fichier: str) -> bytes:
    return ctx.http.get_bytes(f"{base}/file/{jeu}/{fichier}")


def ingerer_fonctionnaires(ctx: Context) -> list[str]:
    src = ctx.sources.sources.fonction_publique
    if src is None:
        return []
    echecs = []
    try:
        rows = []
        for flux in src.bdm_flux:
            rows += parse_bdm(flux, ctx.http.get_text(f"{src.bdm_url}/data/{flux}"))
        if not rows:
            raise ValueError("BDM : aucune série")
        lake.write_partition(ctx.lake_root, "fp_bdm", {"jeu": "bdm"}, rows)
    except Exception as exc:  # noqa: BLE001 - journalisé, les autres jeux continuent
        log_event(log, "fp.failed", logging.ERROR, job="bdm", error=str(exc)[:300])
        echecs.append("bdm")
    try:
        brut = _csv_zip(_melodi(ctx, src.melodi_url, src.salaires_series,
                                f"{src.salaires_series}_CSV_FR"))
        rows = [{k.lower(): r.get(k, "") for k in (
                    "DERA_MEASURE", "PUBLIC_LEGAL_FORM", "CIVILSERVANT_STATUS", "SEX", "AGE",
                    "QUANTILE")} | {"annee": int(r["TIME_PERIOD"]), "valeur": float(r["OBS_VALUE"])}
                for r in brut if r.get("OBS_VALUE")]
        lake.write_partition(ctx.lake_root, "fp_salaires", {"jeu": "series"}, rows)
    except Exception as exc:  # noqa: BLE001
        log_event(log, "fp.failed", logging.ERROR, job="salaires", error=str(exc)[:300])
        echecs.append("salaires")
    try:
        # Fichier millésimé : on cherche la dernière année publiée en remontant depuis l'an passé
        from datetime import date

        brut: list[dict[str, str]] = []
        libs: dict[str, str] = {}
        for an in range(date.today().year, date.today().year - 4, -1):
            try:
                z = _melodi(ctx, src.melodi_url, src.salaires_metiers,
                            f"{src.salaires_metiers}_{an}_CSV_FR")
                brut = _csv_zip(z)
                libs = {m["COD_MOD"]: m["LIB_MOD"] for m in _csv_zip(z, "_metadata.csv")
                        if m.get("COD_VAR") == "PCS_ESE"}
                break
            except Exception:  # noqa: BLE001 - millésime absent : on essaie le précédent
                continue
        rows = [{k.lower(): r.get(k, "") for k in (
                    "DERA_MEASURE", "PUBLIC_LEGAL_FORM", "CIVILSERVANT_STATUS", "SEX", "AGE",
                    "WKTIME", "PCS_ESE")} | {"annee": int(r["TIME_PERIOD"]),
                                             "valeur": float(r["OBS_VALUE"]),
                                             "pcs_lib": libs.get(r.get("PCS_ESE", ""), "")}
                for r in brut if r.get("OBS_VALUE")]
        if not rows:
            raise ValueError("Melodi : aucun millésime de salaires par métier")
        lake.write_partition(ctx.lake_root, "fp_metiers", {"jeu": "pcs"}, rows)
    except Exception as exc:  # noqa: BLE001
        log_event(log, "fp.failed", logging.ERROR, job="metiers", error=str(exc)[:300])
        echecs.append("metiers")
    return echecs


def _theme(titre: str) -> str:
    """« Effectifs de la justice - Total - Ain » -> « Effectifs de la justice - Total »."""
    return titre.rsplit(" - ", 1)[0].strip()


def exporter_fonctionnaires(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    out: dict[str, Any] = {"source": "Insee : SIASP (effectifs au 31 décembre, BDM), séries "
                                     "longues et salaires par métier (Melodi), indice de "
                                     "traitement de la fonction publique"}
    if "fp_bdm" in vues:
        nat: dict = defaultdict(dict)
        dep: dict = defaultdict(lambda: defaultdict(dict))
        indice: dict = defaultdict(dict)
        for flux, zone, titre, unite, periode, v in con.execute(
            "SELECT flux, zone, titre, unite, periode, valeur FROM fp_bdm ORDER BY periode"
        ).fetchall():
            th = _theme(titre)
            if flux == "INDICE-TRAITEMENT-FP":
                indice[titre][periode] = v
            elif zone == "FE":
                nat[f"{flux}|{th}"][periode] = round(v * 1000) if unite == "E1000" else v
            elif zone.startswith("D") and flux == "TCRED-TRAVAIL-EMPLOI-EFF-FP-RATIO":
                dep[periode][zone[1:]][th] = round(v * 1000) if unite == "E1000" else v
        derniere = max(dep, default=None)
        out["effectifs"] = nat
        out["departements"] = ({"annee": derniere, "valeurs": dep.get(derniere, {})}
                               if derniere else None)
        out["indice"] = indice
    if "fp_salaires" in vues:
        series: dict = defaultdict(dict)
        deciles: dict = defaultdict(dict)
        for _mesure, versant, statut, sexe, age, q, annee, v in con.execute(
            "SELECT dera_measure, public_legal_form, civilservant_status, sex, age, quantile, "
            "annee, valeur FROM fp_salaires "
            "WHERE dera_measure = 'SALAIRE_NET_EQTP_MENSUEL_MOYEN_EUROS_CONSTANTS' ORDER BY annee"
        ).fetchall():
            if q != "_T":
                deciles[f"{versant}|{q}"][str(annee)] = v
            else:
                series[f"{versant}|{statut}|{sexe}|{age}"][str(annee)] = v
        out["salaires"] = {"unite": "euros nets par mois, équivalent temps plein, euros constants "
                                    "de la dernière année", "series": series, "deciles": deciles}
    if "fp_metiers" in vues:
        m: dict = defaultdict(dict)
        statuts: dict = defaultdict(dict)
        annee = None
        libs: dict[str, str] = {}
        for mesure, versant, statut, pcs, lib, an, v in con.execute(
            "SELECT dera_measure, public_legal_form, civilservant_status, pcs_ese, pcs_lib, "
            "annee, valeur "
            "FROM fp_metiers WHERE sex = '_T' AND age = '_T' AND wktime = '_T'"
        ).fetchall():
            cle = "eqtp" if mesure == "EFFECTIFS_EQTP" else "salaire"
            libs[pcs], annee = lib, an
            if pcs != "_T" and statut == "_T":
                m[f"{versant}|{pcs}"][cle] = round(v, 1)
            elif pcs == "_T":
                statuts[f"{versant}|{statut}"][cle] = round(v, 1)
        out["metiers"] = {"annee": annee, "pcs": m, "statuts": statuts,
                          "libelles": {k: v for k, v in libs.items() if k != "_T"}}
    return out if len(out) > 1 else None
