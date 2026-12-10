"""API Découpage administratif (geo.api.gouv.fr) : référentiel pour fiabiliser les jointures."""

from __future__ import annotations

from finsim.http import HttpClient
from finsim.models import GeoCommune, GeoEpci, GeoTerritoire

COMMUNE_FIELDS = "nom,code,siren,codeEpci,codeDepartement,population"


class GeoConnector:
    def __init__(self, http: HttpClient, base_url: str) -> None:
        self.http = http
        self.base_url = base_url.rstrip("/")

    def commune(self, insee: str) -> GeoCommune:
        data = self.http.get_json(f"{self.base_url}/communes/{insee}", {"fields": COMMUNE_FIELDS})
        return GeoCommune.model_validate(data)

    def epci(self, siren: str) -> GeoEpci:
        data = self.http.get_json(
            f"{self.base_url}/epcis/{siren}", {"fields": "nom,code,population"}
        )
        return GeoEpci.model_validate(data)

    def communes_epci(self, siren: str) -> list[GeoCommune]:
        data = self.http.get_json(
            f"{self.base_url}/epcis/{siren}/communes", {"fields": COMMUNE_FIELDS}
        )
        return [GeoCommune.model_validate(c) for c in data]

    def departement(self, code: str) -> GeoTerritoire:
        return GeoTerritoire.model_validate(
            self.http.get_json(f"{self.base_url}/departements/{code}")
        )

    def region(self, code: str) -> GeoTerritoire:
        return GeoTerritoire.model_validate(self.http.get_json(f"{self.base_url}/regions/{code}"))

    def population_communes(self, filtre: dict[str, str]) -> int:
        """Somme des populations municipales, ex. ``{"codeDepartement": "33"}``."""
        data = self.http.get_json(
            f"{self.base_url}/communes", {**filtre, "fields": "population"}
        )
        return sum(c.get("population") or 0 for c in data)
