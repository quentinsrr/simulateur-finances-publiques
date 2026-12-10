"""Client générique Opendatasoft Explore API v2.1 (OFGL, data.economie.gouv.fr...).

Pagination par offset (100 lignes max par page, fenêtre limitée à 10 000 lignes) ;
au-delà, bascule automatique sur l'endpoint /exports/json qui n'a pas de plafond.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from finsim.http import HttpClient
from finsim.log import get_logger, log_event

log = get_logger(__name__)

PAGE_MAX = 100
WINDOW_MAX = 10_000


def odsql_str(value: str) -> str:
    """Littéral chaîne ODSQL échappé."""
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def odsql_any(field: str, values: list[str]) -> str:
    """``(field="a" or field="b")`` : forme acceptée par toutes les versions d'ODSQL."""
    if not values:
        raise ValueError(f"liste vide pour le filtre {field}")
    return "(" + " or ".join(f"{field}={odsql_str(v)}" for v in values) + ")"


class OdsClient:
    def __init__(self, http: HttpClient, base_url: str) -> None:
        self.http = http
        self.base_url = base_url.rstrip("/")

    def records(
        self,
        dataset_id: str,
        *,
        select: str | None = None,
        where: str | None = None,
        group_by: str | None = None,
        order_by: str | None = None,
    ) -> Iterator[dict[str, Any]]:
        params = {
            k: v
            for k, v in {
                "select": select,
                "where": where,
                "group_by": group_by,
                "order_by": order_by,
            }.items()
            if v
        }
        url = f"{self.base_url}/catalog/datasets/{dataset_id}/records"
        # Avec group_by, total_count vaut le nombre de lignes de la page, pas le total :
        # on pagine donc jusqu'à une page incomplète plutôt que de se fier à total_count.
        rows: list[dict[str, Any]] = []
        offset = 0
        while True:
            if offset + PAGE_MAX > WINDOW_MAX:
                yield from self._export(dataset_id, params)
                return
            page = self.http.get_json(url, {**params, "limit": PAGE_MAX, "offset": offset})
            results = page.get("results", [])
            if offset == 0 and not group_by and int(page.get("total_count", 0)) > WINDOW_MAX:
                yield from self._export(dataset_id, params)
                return
            rows.extend(results)
            if len(results) < PAGE_MAX:
                break
            offset += PAGE_MAX
        log_event(log, "ods.query", dataset=dataset_id, rows=len(rows), where=where)
        yield from rows

    def _export(self, dataset_id: str, params: dict[str, str]) -> Iterator[dict[str, Any]]:
        url = f"{self.base_url}/catalog/datasets/{dataset_id}/exports/json"
        log_event(log, "ods.export_fallback", dataset=dataset_id)
        data = self.http.get_json(url, params)
        if not isinstance(data, list):
            raise ValueError(f"export inattendu pour {dataset_id} : {type(data).__name__}")
        yield from data
