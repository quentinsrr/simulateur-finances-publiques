"""Résolution d'un périmètre configuré en entité identifiée (libellé, SIREN, membres, population)
à partir du référentiel geo.api.gouv.fr."""

from __future__ import annotations

from finsim.config import PerimetreConfig
from finsim.connectors.geo import GeoConnector
from finsim.models import Perimetre


def resoudre(cfg: PerimetreConfig, geo: GeoConnector) -> Perimetre:
    base = {"id": cfg.id, "type": cfg.type, "code": cfg.code}
    match cfg.type:
        case "etat":
            return Perimetre(**base, libelle="État – budget général", famille="etat")
        case "commune":
            c = geo.commune(cfg.code)
            return Perimetre(
                **base,
                libelle=c.nom,
                famille="collectivite",
                siren=[c.siren] if c.siren else [],
                membres_insee=[c.code],
                population=c.population,
            )
        case "epci":
            e = geo.epci(cfg.code)
            return Perimetre(
                **base,
                libelle=e.nom,
                famille="collectivite",
                siren=[e.code],
                population=e.population,
            )
        case "bloc_communal":
            e = geo.epci(cfg.code)
            communes = geo.communes_epci(cfg.code)
            return Perimetre(
                **base,
                libelle=f"Bloc communal – {e.nom}",
                famille="collectivite",
                siren=[e.code] + [c.siren for c in communes if c.siren],
                membres_insee=sorted(c.code for c in communes),
                population=e.population,
            )
        case "departement":
            d = geo.departement(cfg.code)
            return Perimetre(
                **base,
                libelle=f"Département – {d.nom}",
                famille="collectivite",
                population=geo.population_communes({"codeDepartement": cfg.code}),
            )
        case "region":
            r = geo.region(cfg.code)
            return Perimetre(
                **base,
                libelle=f"Région – {r.nom}",
                famille="collectivite",
                population=geo.population_communes({"codeRegion": cfg.code}),
            )
    raise ValueError(f"type de périmètre non géré : {cfg.type}")
