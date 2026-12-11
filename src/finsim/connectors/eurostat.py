"""Eurostat (API de diffusion, JSON-stat 2.0) : comptes des administrations publiques.

Utilisé pour la vue d'ensemble « d'où vient et où va l'argent » : dépenses par fonction
(COFOG, ``gov_10a_exp``), recettes et dépenses par nature (``gov_10a_main``), population.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict

from finsim.http import HttpClient
from finsim.log import get_logger, log_event

log = get_logger(__name__)


class Observation(BaseModel):
    model_config = ConfigDict(frozen=True)
    dims: dict[str, str]  # code par dimension (hors temps)
    annee: int
    valeur: float
    mois: int | None = None  # séries mensuelles (AAAA-MM)


def parse_jsonstat(doc: dict[str, Any]) -> tuple[list[Observation], dict[str, dict[str, str]]]:
    """Décompose l'index plat JSON-stat en observations ; renvoie aussi les libellés."""
    ids: list[str] = doc["id"]
    sizes: list[int] = doc["size"]
    cats = []
    for dim in ids:
        index = doc["dimension"][dim]["category"]["index"]
        # index peut être un dict {code: position} ou une liste de codes
        codes = sorted(index, key=index.get) if isinstance(index, dict) else list(index)
        cats.append(codes)
    labels = {dim: doc["dimension"][dim]["category"].get("label", {}) for dim in ids}

    out: list[Observation] = []
    for flat, valeur in doc.get("value", {}).items():
        if valeur is None:
            continue
        rest, pos = int(flat), {}
        for dim, size, codes in zip(reversed(ids), reversed(sizes), reversed(cats), strict=True):
            pos[dim] = codes[rest % size]
            rest //= size
        periode = pos.pop("time")
        mois = None
        if len(periode) == 7 and periode[4] == "-" and periode[5:].isdigit():  # mensuel AAAA-MM
            mois, periode = int(periode[5:]), periode[:4]
        elif "-Q" in periode:  # série trimestrielle : on garde le 4e trimestre (fin d'année)
            if not periode.endswith("Q4"):
                continue
            periode = periode[:4]
        annee = int(periode)
        out.append(Observation(dims=pos, annee=annee, valeur=float(valeur), mois=mois))
    return out, labels


class EurostatConnector:
    def __init__(self, http: HttpClient, base_url: str) -> None:
        self.http = http
        self.base_url = base_url.rstrip("/")

    def fetch(
        self, dataset: str, filtres: dict[str, str | list[str]], depuis: int, lang: str = "FR"
    ) -> tuple[list[Observation], dict[str, dict[str, str]]]:
        params: list[tuple[str, str]] = [("sinceTimePeriod", str(depuis)), ("lang", lang)]
        for k, v in filtres.items():
            for x in [v] if isinstance(v, str) else v:
                params.append((k, x))
        doc = self.http.get_json(f"{self.base_url}/{dataset}", params)  # type: ignore[arg-type]
        obs, labels = parse_jsonstat(doc)
        log_event(log, "eurostat.fetch", dataset=dataset, observations=len(obs))
        return obs, labels
