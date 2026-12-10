"""Comptes consolidés OFGL des collectivités : agrégats par année, sommés côté serveur."""

from __future__ import annotations

from finsim.config import OfglSource
from finsim.connectors.ods import OdsClient, odsql_any, odsql_str
from finsim.models import OfglAgregat

# Type de collectivité -> (clé de dataset dans la config, champ de filtre)
FILTRES = {
    "commune": ("commune", "insee"),
    "epci": ("epci", "siren"),
    "departement": ("departement", "dep_code"),
    "region": ("region", "reg_code"),
}


class OfglConnector:
    def __init__(self, ods: OdsClient, source: OfglSource) -> None:
        self.ods = ods
        self.source = source

    def agregats(self, niveau: str, codes: list[str], annees: list[int]) -> list[OfglAgregat]:
        """Somme des montants par (année, agrégat) pour les entités ``codes`` du ``niveau``.

        Plusieurs codes (ex. communes d'un EPCI) sont additionnés : les flux croisés entre
        entités (attributions de compensation...) ne sont pas neutralisés.
        """
        dataset_key, champ = FILTRES[niveau]
        clauses = [
            odsql_any(champ, codes),
            f"year(exer)>={min(annees)}",
            f"year(exer)<={max(annees)}",
        ]
        if self.source.budget_filter:
            clauses.append(f"type_de_budget={odsql_str(self.source.budget_filter)}")
        rows = self.ods.records(
            self.source.datasets[dataset_key],
            select="agregat,sum(montant) as montant",
            where=" and ".join(clauses),
            group_by="year(exer) as annee,agregat",
        )
        wanted = set(annees)
        out = [OfglAgregat.model_validate(r) for r in rows]
        return [r for r in out if r.annee in wanted]
