"""Emploi salarié privé par commune : Urssaf, établissements employeurs et effectifs salariés
au 31 décembre, par commune et activité (open.urssaf.fr), agrégés par commune.

Champ : secteur privé hors agriculture (MSA) et hors particuliers employeurs. Les effectifs sont
comptés au lieu de travail, pas au domicile.
Ingestion : table ``emploi`` (annee, insee, effectifs).
Export : ``web/data/emploi.json`` (France et départements) et ``web/data/emploi/<dep>.json``
(communes, chargé à la demande).
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from finsim.connectors.ods import OdsClient
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
BASE_URL = "https://open.urssaf.fr/api/explore/v2.1"
DATASET = "etablissements-et-effectifs-salaries-au-niveau-commune-x-ape-last"
ANNEES = (2006, 2010, 2015, 2019, 2020, 2021, 2022, 2023, 2024, 2025)
SOURCE = ("Urssaf, effectifs salariés du secteur privé au 31 décembre, par commune du lieu de "
          "travail (hors agriculture et particuliers employeurs)")


def _dep(code: str) -> str:
    return code[:3] if code.startswith("97") else code[:2]


def lignes(r: dict[str, Any], annees: tuple[int, ...] = ANNEES) -> list[dict[str, Any]]:
    code = (r.get("code_commune") or "").strip()
    if len(code) != 5:
        return []
    return [{"annee": a, "insee": code, "effectifs": float(r[f"e{a}"])}
            for a in annees if r.get(f"e{a}")]


def ingerer_emploi(ctx: Context) -> bool:
    try:
        ods = OdsClient(ctx.http, BASE_URL)
        sel = "code_commune," + ",".join(f"sum(effectifs_salaries_{a}) as e{a}" for a in ANNEES)
        rows = [x for r in ods.records(DATASET, select=sel, group_by="code_commune")
                for x in lignes(r)]
        if len({r["insee"] for r in rows}) < 25000:
            raise ValueError(f"{len(rows)} lignes seulement")
    except Exception as exc:
        log_event(log, "emploi.failed", logging.ERROR, error=str(exc)[:300])
        return False
    lake.write_partition(ctx.lake_root, "emploi", {"source": "urssaf"}, rows)
    return True


def exporter_emploi(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "emploi" not in vues:
        return {}
    rows = con.execute("SELECT CAST(annee AS VARCHAR), insee, effectifs FROM emploi "
                       "WHERE insee NOT IN ('75056', '69123', '13055') ORDER BY insee").fetchall()
    ans = sorted({r[0] for r in rows})
    communes: dict[str, dict[str, float]] = {}
    tot: dict[str, dict[str, float]] = {}
    for an, code, n in rows:
        communes.setdefault(code, {})[an] = n
        for z in (_dep(code), "FR"):
            tot.setdefault(z, {}).setdefault(an, 0.0)
            tot[z][an] += n
    entier = lambda s: {a: round(v) for a, v in s.items()}  # noqa: E731
    deps = sorted({_dep(c) for c in communes})
    out: dict[str, Any] = {"emploi.json": {
        "source": SOURCE, "annees": ans, "france": entier(tot.get("FR", {})),
        "departements": {d: entier(tot[d]) for d in deps}}}
    for d in deps:
        out[f"emploi/{d}.json"] = {"dep": d, "annees": ans, "communes": [
            [c, [round(s[a]) if a in s else None for a in ans]]
            for c, s in communes.items() if _dep(c) == d]}
    return out
