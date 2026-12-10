"""data.economie.gouv.fr : exécution budgétaire de l'État (situation mensuelle, format large)."""

from __future__ import annotations

import logging

from finsim.config import EconomieSource
from finsim.connectors.ods import OdsClient
from finsim.log import get_logger, log_event
from finsim.models import EtatLigne, OfglAgregat

log = get_logger(__name__)


class EconomieConnector:
    def __init__(self, ods: OdsClient, source: EconomieSource) -> None:
        self.ods = ods
        self.source = source

    def execution_etat(self, annees: list[int]) -> list[OfglAgregat]:
        """Montants exécutés au 31 décembre, au même format que les agrégats OFGL.

        Une année sans colonne 31_12_AAAA (année en cours ou hors série) est ignorée.
        """
        lignes = [
            EtatLigne.model_validate(r)
            for r in self.ods.records(self.source.datasets["etat"])
        ]
        out: list[OfglAgregat] = []
        for annee in annees:
            col = f"31_12_{annee}"
            if not any(col in (ligne.model_extra or {}) for ligne in lignes):
                log_event(log, "etat.annee_absente", logging.INFO, annee=annee)
                continue
            for ligne in lignes:
                montant = (ligne.model_extra or {}).get(col)
                if montant is not None:
                    out.append(
                        OfglAgregat(
                            annee=annee, agregat=ligne.ligne_d_information, montant=montant
                        )
                    )
        return out
