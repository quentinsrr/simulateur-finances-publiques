"""Barèmes fiscaux historiques : paramètres législatifs d'OpenFisca France.

Ces paramètres reprennent les barèmes de l'Institut des politiques publiques (IPP) et sont
tenus à jour à chaque loi de finances (dépôt openfisca/openfisca-france, fichiers YAML).
- barème progressif de l'impôt sur le revenu depuis 1945 (seuils par part, revenus de l'année) ;
- taux de TVA et d'impôt sur les sociétés.
Les seuils sont convertis en euros : anciens francs avant 1960, francs de 1960 à 2000
(le barème des revenus 2001 est déjà en euros).
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

import yaml

from finsim.faits import Fait, ecrire_faits
from finsim.log import get_logger, log_event

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
FRF_PAR_EUR = 6.55957


def en_euros(montant: float, annee: int) -> float:
    if annee < 1960:
        return montant / (FRF_PAR_EUR * 100)
    if annee < 2001:  # le barème des revenus 2001 est déjà fixé en euros
        return montant / FRF_PAR_EUR
    return montant


def _valeurs(serie: dict[str, Any]) -> dict[str, float | None]:
    """{date: valeur} d'un paramètre OpenFisca ({date: {value: x}} ou {date: x})."""
    out = {}
    for d, v in (serie or {}).items():
        out[str(d)] = v.get("value") if isinstance(v, dict) else v
    return out


def baremes_ir(doc: dict[str, Any], derniere_annee: int) -> dict[int, list[tuple[float, float]]]:
    """Barème en vigueur chaque année : [(seuil en euros, taux marginal), …]."""
    tranches = [(_valeurs(b.get("threshold", {})), _valeurs(b.get("rate", {})))
                for b in doc["brackets"]]
    dates = [int(d[:4]) for s, t in tranches for d in (*s, *t)]
    out = {}
    for an in range(min(dates), min(max(dates), derniere_annee) + 1):
        cle = f"{an}-12-31"
        bareme = []
        for seuils, taux in tranches:
            s = [v for d, v in sorted(seuils.items()) if d <= cle]
            t = [v for d, v in sorted(taux.items()) if d <= cle]
            if s and t and s[-1] is not None and t[-1] is not None:
                bareme.append((round(en_euros(float(s[-1]), an), 2), float(t[-1])))
        if bareme:
            out[an] = sorted(set(bareme))
    return out


def faits_baremes(ir: dict[int, list[tuple[float, float]]],
                  taux: dict[str, tuple[str, dict[str, float | None]]]) -> list[Fait]:
    src = "OpenFisca France (barèmes IPP)"
    out = [Fait(annee=an, source=src, referentiel="budgetaire", perimetre="etat",
                nomenclature="bareme_ir", code=f"tranche{i}", libelle="Impôt sur le revenu",
                flux="taux", montant=round(t * 100, 4), unite="PCT", dims={"seuil_eur": s})
           for an, b in ir.items() for i, (s, t) in enumerate(b)]
    for code, (lib, valeurs) in taux.items():
        for d, v in valeurs.items():
            if v is not None:
                out.append(Fait(annee=int(d[:4]), periode=d, source=src,
                                referentiel="budgetaire", perimetre="etat",
                                nomenclature="bareme_taux", code=code, libelle=lib, flux="taux",
                                montant=round(float(v) * 100, 4), unite="PCT"))
    return out


def ingerer_baremes(ctx: Context) -> bool:
    src = ctx.sources.sources.baremes
    if src is None:
        return True
    from datetime import date
    try:
        ir = baremes_ir(yaml.safe_load(ctx.http.get_text(f"{src.base_url}/{src.ir}")),
                        date.today().year)
        taux = {}
        for code, (lib, chemin) in src.taux.items():
            doc = yaml.safe_load(ctx.http.get_text(f"{src.base_url}/{chemin}"))
            taux[code] = (lib, _valeurs(doc.get("values", {})))
    except Exception as exc:
        log_event(log, "baremes.failed", logging.ERROR, error=str(exc)[:300])
        return False
    ecrire_faits(ctx.lake_root, "baremes", faits_baremes(ir, taux))
    return True


def exporter_baremes(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    try:
        rows = con.execute(
            "SELECT nomenclature, annee, periode, code, libelle, montant, dims "
            "FROM faits_publics WHERE jeu = 'baremes' ORDER BY 1, 2, 3, 4").fetchall()
    except Exception:
        return {}
    import json
    ir: dict[str, list[list[float]]] = {}
    taux: dict[str, dict[str, Any]] = {}
    for nom, an, per, code, lib, v, dims in rows:
        if nom == "bareme_ir":
            ir.setdefault(str(an), []).append([json.loads(dims)["seuil_eur"], v])
        else:
            taux.setdefault(code, {"libelle": lib, "valeurs": []})["valeurs"].append([per, v])
    if not ir:
        return {}
    return {"baremes.json": {
        "source": "Paramètres législatifs d'OpenFisca France, d'après les barèmes IPP",
        "note_ir": "Seuils par part de quotient familial, en euros courants (francs convertis "
                   "à 6,55957 F pour 1 €), appliqués aux revenus de l'année.",
        "ir": {a: sorted(b) for a, b in ir.items()}, "taux": taux}}
