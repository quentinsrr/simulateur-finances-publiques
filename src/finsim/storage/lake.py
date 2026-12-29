"""Stockage analytique : Parquet partitionné (style Hive) + vues DuckDB.

Idempotence : chaque écriture remplace entièrement sa partition (ex. ``perimetre=epci-...``).
Relancer un job avec les mêmes entrées produit exactement le même état, sans doublon.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq

from finsim.log import get_logger, log_event

log = get_logger(__name__)

TABLES = (
    "perimetres", "faits", "commande_publique", "apu", "protection_sociale", "sante", "budget_etat",
    "execution_etat", "europe", "budget_pensions", "insee", "taux_mensuel", "departements",
    "regions", "villes", "impots_insee", "taxes_affectees", "depenses_fiscales", "journal",
    "croisements", "pensions_distrib", "fp_bdm", "fp_salaires", "fp_metiers", "transferts",
    "operateurs", "programmes", "faits_publics", "budget_ue", "dette_detenteurs",
    "epargne_inflation", "inflation", "menages", "loyers", "dvf", "revenus", "foncier", "caf",
    "electricite", "chomage", "emploi", "associations",
    "amendements", "an_groupes",
)


def write_partition(
    root: Path, table: str, partition: dict[str, str], rows: list[dict[str, Any]]
) -> Path:
    """Remplace la partition ``table/k=v/...`` par ``rows`` (écriture atomique)."""
    if table not in TABLES:
        raise ValueError(f"table inconnue : {table}")
    part_dir = root / table
    for key, value in partition.items():
        if "/" in value or value.startswith("."):
            raise ValueError(f"valeur de partition invalide : {value!r}")
        part_dir = part_dir / f"{key}={value}"
    part_dir.mkdir(parents=True, exist_ok=True)

    target = part_dir / "data.parquet"
    tmp = part_dir / ".data.parquet.tmp"
    pq.write_table(pa.Table.from_pylist(rows), tmp, compression="zstd")
    tmp.replace(target)
    for stale in part_dir.glob("*.parquet"):  # anciens fichiers d'une autre version
        if stale != target:
            stale.unlink()
    log_event(log, "lake.partition_written", table=table, partition=partition, rows=len(rows))
    return target


def connect(db_path: Path, lake_root: Path) -> duckdb.DuckDBPyConnection:
    """Ouvre la base DuckDB et (re)crée une vue par table présente dans le lac."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(str(db_path))
    for table in TABLES:
        if any((lake_root / table).glob("**/*.parquet")):
            pattern = str(lake_root / table / "**" / "*.parquet")
            con.execute(
                f"CREATE OR REPLACE VIEW {table} AS "
                f"SELECT * FROM read_parquet('{pattern}', hive_partitioning = true)"
            )
    return con
