"""API tabulaire data.gouv.fr avec repli sur le téléchargement direct du fichier.

Stratégie :
1. interroger ``/resources/{id}/data/`` avec un filtre par valeur, en suivant ``links.next`` ;
2. basculer sur le téléchargement (``/datasets/r/{id}``) si la ressource n'est pas indexée
   (404, erreur de base côté API) ou si le volume dépasse ``max_rows_api`` ;
3. dans les deux cas, les lignes finissent dans une table DuckDB avec la même sémantique de
   filtre (préfixe), si bien que l'agrégation en aval est identique quel que soit le mode.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Literal

import duckdb
import pyarrow as pa

from finsim.config import TabularResource, TabularSource
from finsim.http import HttpClient, HttpError
from finsim.log import get_logger, log_event

log = get_logger(__name__)

Mode = Literal["api", "download"]


class _TropVolumineux(Exception):
    pass


def _ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _lit(value: str) -> str:
    """Littéral SQL échappé (DuckDB ne prépare pas les CREATE ... AS paramétrés)."""
    return "'" + value.replace("'", "''") + "'"


class TabularConnector:
    def __init__(self, http: HttpClient, source: TabularSource, cache_dir: Path) -> None:
        self.http = http
        self.source = source
        self.cache_dir = cache_dir

    def load_filtered(
        self,
        con: duckdb.DuckDBPyConnection,
        resource: TabularResource,
        table: str,
        column: str,
        prefixes: list[str],
    ) -> Mode:
        """Crée ``table`` dans ``con`` avec les lignes dont ``column`` commence par un préfixe."""
        assert resource.resource_id
        try:
            rows = self._via_api(resource.resource_id, column, prefixes)
        except (HttpError, _TropVolumineux, KeyError) as exc:
            log_event(
                log,
                "tabular.fallback_download",
                logging.WARNING,
                resource=resource.resource_id,
                reason=f"{type(exc).__name__}: {exc}"[:300],
            )
            self._via_download(con, resource, table, column, prefixes)
            return "download"
        con.execute(f"DROP TABLE IF EXISTS {_ident(table)}")
        if rows:
            con.register("_tabular_rows", pa.Table.from_pylist(rows))
            con.execute(f"CREATE TABLE {_ident(table)} AS SELECT * FROM _tabular_rows")
            con.unregister("_tabular_rows")
        else:
            con.execute(f"CREATE TABLE {_ident(table)} ({_ident(column)} VARCHAR)")
        log_event(log, "tabular.api_done", resource=resource.resource_id, rows=len(rows))
        return "api"

    # -- mode API -----------------------------------------------------------------------

    def _via_api(self, resource_id: str, column: str, prefixes: list[str]) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for prefix in prefixes:
            url: str | None = f"{self.source.base_url}/resources/{resource_id}/data/"
            params: dict[str, Any] | None = {
                f"{column}__contains": prefix,
                "page_size": self.source.page_size,
            }
            while url:
                page = self.http.get_json(url, params)
                total = page.get("meta", {}).get("total", 0)
                if total > self.source.max_rows_api:
                    raise _TropVolumineux(f"{total} lignes > max_rows_api")
                # __contains est plus large qu'un préfixe : on resserre ici.
                out.extend(
                    r for r in page["data"] if str(r.get(column) or "").startswith(prefix)
                )
                url, params = page.get("links", {}).get("next"), None  # next inclut les params
        return out

    # -- mode téléchargement ------------------------------------------------------------

    def _via_download(
        self,
        con: duckdb.DuckDBPyConnection,
        resource: TabularResource,
        table: str,
        column: str,
        prefixes: list[str],
    ) -> None:
        assert resource.resource_id
        dest = self.cache_dir / f"{resource.resource_id}.{resource.format}"
        self.http.download(self.source.download_url.format(resource_id=resource.resource_id), dest)
        reader = "read_parquet" if resource.format == "parquet" else "read_csv_auto"
        cond = " OR ".join(
            f"starts_with(CAST({_ident(column)} AS VARCHAR), {_lit(p)})" for p in prefixes
        )
        con.execute(f"DROP TABLE IF EXISTS {_ident(table)}")
        con.execute(
            f"CREATE TABLE {_ident(table)} AS SELECT * FROM {reader}({_lit(str(dest))}) "
            f"WHERE {cond}"
        )
