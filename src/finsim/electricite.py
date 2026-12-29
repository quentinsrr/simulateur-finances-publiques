"""Tarif réglementé de vente d'électricité (tarif bleu résidentiel, option Base) : historique
de la Commission de régulation de l'énergie (CRE), depuis août 2012.

Ingestion : table ``electricite`` (debut, fin, kva, fixe_ttc, kwh_ttc) : abonnement annuel et
prix du kWh, toutes taxes comprises, pour chaque période de validité et puissance souscrite.
Export : ``web/data/electricite.json`` ; la page calcule la facture annuelle pour la puissance
et la consommation choisies.
"""

from __future__ import annotations

import csv
import io
import logging
from datetime import datetime
from typing import TYPE_CHECKING, Any

from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
URL = "https://www.cre.fr/fileadmin/Documents/Open_data/Marches_de_detail/Option_Base.csv"
SOURCE = ("Commission de régulation de l'énergie, historique des tarifs réglementés de vente "
          "d'électricité (tarif bleu résidentiel, option Base), toutes taxes comprises")


def _date(v: str) -> str | None:
    v = (v or "").strip()
    return datetime.strptime(v, "%d/%m/%Y").date().isoformat() if v else None


def _num(v: str) -> float:
    return float(v.strip().replace(",", "."))


def lire(contenu: bytes) -> list[dict[str, Any]]:
    texte = contenu.decode("utf-8-sig", errors="replace")
    out = []
    for r in csv.DictReader(io.StringIO(texte), delimiter=";"):
        try:
            out.append({"debut": _date(r["DATE_DEBUT"]), "fin": _date(r["DATE_FIN"]),
                        "kva": int(r["P_SOUSCRITE"]), "fixe_ttc": _num(r["PART_FIXE_TTC"]),
                        "kwh_ttc": _num(r["PART_VARIABLE_TTC"])})
        except (KeyError, ValueError, AttributeError):
            continue
    return [r for r in out if r["debut"]]


def ingerer_electricite(ctx: Context) -> bool:
    dest = ctx.cache_dir / "electricite" / "option_base.csv"
    try:
        ctx.http.download(URL, dest)
        rows = lire(dest.read_bytes())
        if len(rows) < 50:
            raise ValueError(f"{len(rows)} lignes seulement")
    except Exception as exc:
        log_event(log, "electricite.failed", logging.ERROR, error=str(exc)[:300])
        return False
    lake.write_partition(ctx.lake_root, "electricite", {"source": "cre"}, rows)
    return True


def exporter_electricite(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "electricite" not in vues:
        return {}
    rows = con.execute("SELECT debut, kva, fixe_ttc, kwh_ttc FROM electricite "
                       "ORDER BY debut, kva").fetchall()
    periodes: dict[str, dict[str, list[float]]] = {}
    for debut, kva, fixe, kwh in rows:
        periodes.setdefault(str(debut), {})[str(kva)] = [round(fixe, 2), round(kwh, 4)]
    return {"electricite.json": {"source": SOURCE, "periodes": [
        {"debut": d, "tarifs": t} for d, t in sorted(periodes.items())]}}
