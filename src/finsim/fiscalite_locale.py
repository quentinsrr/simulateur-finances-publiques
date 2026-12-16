"""Fiscalité locale par commune (DGFiP, REI) : taux votés, toutes collectivités confondues.

Jeux « fiscalité locale des particuliers / des entreprises » de data.economie.gouv.fr (extraits
du recensement des éléments d'imposition). Taux globaux en % : taxe foncière sur le bâti (TFB)
et le non-bâti (TFNB), taxe d'enlèvement des ordures ménagères (TEOM), cotisation foncière des
entreprises hors zone (CFE), taxe d'habitation sur les résidences secondaires (TH).
Écrits dans ``faits_publics`` ; l'export les joint aux fiches des communes (collectivites.py).
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from finsim.connectors.ods import OdsClient
from finsim.faits import Fait, ecrire_faits
from finsim.log import get_logger, log_event

if TYPE_CHECKING:
    from finsim.pipeline import Context

log = get_logger(__name__)
TAUX = {  # champ -> (code, libellé, jeu)
    "taux_global_tfb": ("TFB", "Taxe foncière sur le bâti", "entreprises"),
    "taux_global_tfnb": ("TFNB", "Taxe foncière sur le non-bâti", "entreprises"),
    "taux_plein_teom": ("TEOM", "Taxe d'enlèvement des ordures ménagères", "entreprises"),
    "taux_global_cfe_hz": ("CFE", "Cotisation foncière des entreprises", "entreprises"),
    "taux_global_th": ("TH", "Taxe d'habitation (résidences secondaires)", "particuliers"),
}


def faits_rei(r: dict[str, Any], champs: list[str]) -> list[Fait]:
    out = []
    for champ in champs:
        v = r.get(champ)
        if v is None:
            continue
        code, lib, _ = TAUX[champ]
        out.append(Fait(annee=int(r["exercice"]), source="DGFiP (REI)", referentiel="budgetaire",
                        perimetre=f"commune:{r['insee_com']}", nomenclature="rei", code=code,
                        libelle=lib, flux="taux", montant=float(v), unite="PCT",
                        dims={"nom": r.get("libcom"), "dep": r.get("dep")}))
    return out


def ingerer_fiscalite_locale(ctx: Context) -> bool:
    src = ctx.sources.sources.fiscalite_locale
    if src is None:
        return True
    ods = OdsClient(ctx.http, ctx.sources.sources.economie.base_url)
    faits: list[Fait] = []
    ok = True
    for jeu, dataset in (("entreprises", src.dataset_entreprises),
                         ("particuliers", src.dataset_particuliers)):
        champs = [c for c, (_, _, j) in TAUX.items() if j == jeu]
        try:
            ans = sorted(r["exercice"] for r in ods.records(dataset, select="exercice",
                                                            group_by="exercice"))
            garder = [ans[0], ans[-1]] if len(ans) > 1 else ans
            where = " or ".join(f'exercice = "{a}"' for a in garder)
            for r in ods.records(dataset, select=",".join(["exercice", "insee_com", "libcom",
                                                           "dep", *champs]), where=where):
                faits += faits_rei(r, champs)
        except Exception as exc:
            log_event(log, "fiscalite_locale.failed", logging.ERROR, jeu=jeu, error=str(exc)[:300])
            ok = False
    if not faits:
        return False
    ecrire_faits(ctx.lake_root, "fiscalite_locale", faits)
    return ok
