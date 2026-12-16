"""Impôt sur le revenu par commune (DGFiP, IRCOM), sur data.gouv.fr.

Un zip par millésime ; on lit le classeur « ircom_communes_complet » (une ligne « Total »
par commune, puis des lignes par tranche de revenu fiscal de référence). Montants en milliers
d'euros ; « n.c. » = secret statistique. On garde le dernier millésime et celui de
``ecart_annees`` avant, pour l'évolution. Faits ``ircom`` joints aux fiches des communes.
"""

from __future__ import annotations

import io
import logging
import re
import zipfile
from typing import TYPE_CHECKING, Any

from finsim.faits import Fait, ecrire_faits
from finsim.impots import lire_xlsx
from finsim.log import get_logger, log_event

if TYPE_CHECKING:
    from finsim.pipeline import Context

log = get_logger(__name__)
COLONNES = {5: ("foyers", "Foyers fiscaux", "NB", 1), 6: ("rfr", "Revenu fiscal de référence",
            "EUR", 1000), 7: ("impot", "Impôt sur le revenu net", "EUR", 1000),
            8: ("imposes", "Foyers imposés", "NB", 1)}


def _nombre(x: str | None) -> float | None:
    try:
        return float(x) if x not in (None, "", "n.c.", "n.d.") else None
    except ValueError:
        return None


def code_insee(dep: str, commune: str) -> str:
    """« 010 » + « 004 » -> 01004 ; « 2A0 » -> 2A… ; « 971 » + « 101 » -> 97101."""
    return dep[:2] + commune.zfill(3)


def faits_ircom(annee: int, lignes: list[list[str | None]]) -> list[Fait]:
    out = []
    for r in lignes:
        if len(r) < 9 or r[4] != "Total" or not r[1] or not r[2]:
            continue
        insee = code_insee(str(r[1]), str(r[2]))
        for i, (code, lib, unite, mult) in COLONNES.items():
            v = _nombre(r[i])
            if v is not None:
                out.append(Fait(annee=annee, source="DGFiP (IRCOM)", referentiel="budgetaire",
                                perimetre=f"commune:{insee}", nomenclature="ircom", code=code,
                                libelle=lib, flux="effectif" if unite == "NB" else "recette",
                                montant=v * mult, unite=unite,  # type: ignore[arg-type]
                                dims={"nom": r[3]}))
    return out


def millesimes(resources: list[dict[str, Any]]) -> dict[int, str]:
    """Année des revenus -> URL du zip, d'après les titres « IRCOM 2025 » / noms de fichiers."""
    out = {}
    for res in resources:
        m = re.search(r"revenus-(\d{4})\.zip$", res.get("url", ""))
        if m:
            out[int(m.group(1))] = res["url"]
    return out


def ingerer_ircom(ctx: Context) -> bool:
    src = ctx.sources.sources.ircom
    if src is None:
        return True
    try:
        meta = ctx.http.get_json(f"https://www.data.gouv.fr/api/1/datasets/{src.dataset}/")
        urls = millesimes(meta.get("resources", []))
        dernier = max(urls)
        faits: list[Fait] = []
        for an in sorted({dernier - src.ecart_annees, dernier} & set(urls)):
            z = zipfile.ZipFile(io.BytesIO(ctx.http.get_bytes(urls[an])))
            nom = next(n for n in z.namelist() if "communes_complet" in n and n.endswith(".xlsx"))
            faits += faits_ircom(an, lire_xlsx(z.read(nom)))
    except Exception as exc:
        log_event(log, "ircom.failed", logging.ERROR, error=str(exc)[:300])
        return False
    if not faits:
        return False
    ecrire_faits(ctx.lake_root, "ircom", faits)
    return True
