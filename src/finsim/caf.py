"""Prestations de la Caf par commune : foyers allocataires des aides au logement, du RSA et de la
prime d'activité, au 31 décembre de chaque année (data.caf.fr, jeu « toutes prestations »).

Les petits effectifs sont masqués par la Caf (secret statistique) : les totaux départementaux
sont des sommes de communes, légèrement inférieurs aux chiffres officiels du département.
Ingestion : table ``caf`` (annee, insee, al, rsa, ppa, tous, mtt_al, mtt_rsa, mtt_ppa).
Export : ``web/data/caf.json`` (France et départements) et ``web/data/caf/<dep>.json``
(communes), en foyers pour 100 habitants ; population : REI (table ``foncier``) de la même
année, ou de l'année la plus proche.
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from finsim.connectors.ods import OdsClient
from finsim.foncier import ARRONDISSEMENTS
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
BASE_URL = "https://data.caf.fr/api/explore/v2.1"
DATASET = "s_ben_com_f"
CHAMPS = {"tous": "indfoy_ndur", "al": "indfoy_ndural", "rsa": "indfoy_rsa",
          "ppa": "indfoy_ppa", "mtt_al": "indmtt_ndural", "mtt_rsa": "indmtt_rsa",
          "mtt_ppa": "indmtt_ppa"}
PRESTATIONS = ("al", "rsa", "ppa")

SOURCE = ("Caf, foyers allocataires par commune au 31 décembre (aides au logement, RSA, prime "
          "d'activité), rapportés à la population DGFiP de la commune")


def ligne(r: dict[str, Any]) -> dict[str, Any] | None:
    code, date = (r.get("numcomdo") or "").strip(), r.get("dtreffre") or ""
    if len(code) != 5 or len(date) < 4:
        return None
    return {"annee": int(date[:4]), "insee": code,
            **{k: (float(r[c]) if r.get(c) is not None else None) for k, c in CHAMPS.items()}}


def ingerer_caf(ctx: Context) -> bool:
    try:
        ods = OdsClient(ctx.http, BASE_URL)
        rows = [x for x in map(ligne, ods.records(
            DATASET, select=",".join(["numcomdo", "dtreffre", *CHAMPS.values()]))) if x]
        if len({r["insee"] for r in rows}) < 30000:
            raise ValueError(f"{len(rows)} lignes seulement")
    except Exception as exc:
        log_event(log, "caf.failed", logging.ERROR, error=str(exc)[:300])
        return False
    lake.write_partition(ctx.lake_root, "caf", {"source": "caf"}, rows)
    return True


def _dep(code: str) -> str:
    return code[:3] if code.startswith("97") else code[:2]


def exporter_caf(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if not {"caf", "foncier"} <= vues:
        return {}
    # population de l'année la plus proche (REI : 2021 et suivantes)
    rows = con.execute("""
        WITH p AS (SELECT annee, insee, max(pop) AS pop FROM foncier WHERE pop > 0 GROUP BY ALL),
        c AS (SELECT annee, CASE WHEN insee LIKE '751%' THEN '75056'
                                 WHEN insee LIKE '6938%' THEN '69123'
                                 WHEN insee LIKE '132%' THEN '13055' ELSE insee END AS insee,
                     sum(al) AS al, sum(rsa) AS rsa, sum(ppa) AS ppa
              FROM caf GROUP BY ALL)
        SELECT CAST(c.annee AS VARCHAR), c.insee, c.al, c.rsa, c.ppa,
               (SELECT pop FROM p WHERE p.insee = c.insee
                ORDER BY abs(p.annee - c.annee) LIMIT 1) AS pop
        FROM c ORDER BY c.insee""").fetchall()
    ans = sorted({r[0] for r in rows})
    communes: dict[str, dict[str, dict[str, float]]] = {}
    acc: dict[tuple[str, str, str], list[float]] = {}
    for an, code, *vals, pop in rows:
        if not pop:
            continue
        c = communes.setdefault(code, {k: {} for k in PRESTATIONS})
        for k, v in zip(PRESTATIONS, vals, strict=True):
            if v is None:
                continue
            c[k][an] = round(100 * v / pop, 2)
            for zone in (_dep(code), "FR"):
                a = acc.setdefault((zone, k, an), [0.0, 0.0])
                a[0] += v
                a[1] += pop
    moy = lambda z: {k: {a: round(100 * acc[(z, k, a)][0] / acc[(z, k, a)][1], 2)  # noqa: E731
                         for a in ans if acc.get((z, k, a), [0, 0])[1] > 0}
                     for k in PRESTATIONS}
    # Paris, Lyon, Marseille : taux de la ville reporté sur chaque arrondissement
    for ville, arr in ARRONDISSEMENTS.items():
        if ville in communes:
            for x in arr:
                communes[x] = communes[ville]
            del communes[ville]
    deps = sorted({_dep(c) for c in communes})
    out: dict[str, Any] = {"caf.json": {
        "source": SOURCE, "annees": ans, "france": moy("FR"),
        "departements": {d: moy(d) for d in deps}}}
    for d in deps:
        out[f"caf/{d}.json"] = {"dep": d, "annees": ans, "communes": [
            [c, *[[s[k].get(a) for a in ans] for k in PRESTATIONS]]
            for c, s in sorted(communes.items()) if _dep(c) == d]}
    return out
