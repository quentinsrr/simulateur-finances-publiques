"""Taxe foncière sur les propriétés bâties par commune : DGFiP, fiscalité locale des entreprises
(extrait du recensement des éléments d'imposition, REI), sur data.economie.gouv.fr.

Taux global de la taxe foncière sur le bâti (commune, intercommunalité, syndicats, taxes
spéciales) et taux plein de la taxe d'enlèvement des ordures ménagères (TEOM). Depuis 2021, la
part départementale est transférée aux communes : la série commence en 2021 et reste comparable.

Ingestion : table ``foncier`` (annee, insee, dep, pop, tfb, teom).
Export : ``web/data/foncier.json`` (France et départements, taux moyens pondérés par la
population) et ``web/data/foncier/<dep>.json`` (communes, chargé à la demande).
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
TAUX = {"tfb": "taux_global_tfb", "teom": "taux_plein_teom"}
# Paris, Lyon, Marseille : un seul taux, reporté sur chaque arrondissement (cartes des communes)
ARRONDISSEMENTS = {"75056": [f"751{i:02d}" for i in range(1, 21)],
                   "69123": [f"6938{i}" for i in range(1, 10)],
                   "13055": [f"132{i:02d}" for i in range(1, 17)]}
SOURCE = ("DGFiP, recensement des éléments d'imposition (REI) : taux global de la taxe foncière "
          "sur les propriétés bâties (commune, intercommunalité, syndicats, taxes spéciales) et "
          "taux plein de la taxe d'enlèvement des ordures ménagères, en %")


def ligne(r: dict[str, Any]) -> dict[str, Any] | None:
    code = (r.get("insee_com") or "").strip()
    if len(code) != 5 or not r.get("exercice"):
        return None
    return {"annee": int(r["exercice"]), "insee": code,
            "dep": code[:3] if code.startswith("97") else code[:2],
            "pop": float(r.get("mpoid") or 0),
            **{k: (float(r[c]) if r.get(c) not in (None, "") else None) for k, c in TAUX.items()}}


def ingerer_foncier(ctx: Context) -> bool:
    src = ctx.sources.sources.fiscalite_locale
    if src is None:
        return True
    try:
        ods = OdsClient(ctx.http, ctx.sources.sources.economie.base_url)
        ans = [r["exercice"] for r in ods.records(src.dataset_entreprises, select="exercice",
                                                   group_by="exercice") if r["exercice"] >= "2021"]
        brut = ods.records(src.dataset_entreprises, select=",".join(
            ["exercice", "insee_com", "mpoid", *TAUX.values()]),
            where=" or ".join(f'exercice = "{a}"' for a in ans))
        rows = [x for x in map(ligne, brut) if x]
        if len({r["insee"] for r in rows}) < 30000:
            raise ValueError(f"{len(rows)} lignes seulement")
    except Exception as exc:
        log_event(log, "foncier.failed", logging.ERROR, error=str(exc)[:300])
        return False
    lake.write_partition(ctx.lake_root, "foncier", {"source": "rei"}, rows)
    return True


def exporter_foncier(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "foncier" not in vues:
        return {}
    rows = con.execute("SELECT CAST(annee AS VARCHAR), insee, dep, pop, tfb, teom FROM foncier "
                       "ORDER BY insee").fetchall()
    ans = sorted({r[0] for r in rows})
    communes: dict[str, dict[str, dict[str, float]]] = {}
    acc: dict[tuple[str, str, str], list[float]] = {}
    for an, code, dep, pop, *taux in rows:
        c = communes.setdefault(code, {k: {} for k in TAUX})
        for k, v in zip(TAUX, taux, strict=True):
            if v is None or v <= 0:
                continue
            c[k][an] = round(v, 2)
            for zone in (dep, "FR"):
                a = acc.setdefault((zone, k, an), [0.0, 0.0])
                a[0] += v * pop
                a[1] += pop
    moy = lambda z: {k: {a: round(acc[(z, k, a)][0] / acc[(z, k, a)][1], 2) for a in ans  # noqa: E731
                         if acc.get((z, k, a), [0, 0])[1] > 0} for k in TAUX}
    for ville, arr in ARRONDISSEMENTS.items():
        if ville in communes:
            for x in arr:
                communes[x] = communes[ville]
            del communes[ville]
    dep = lambda c: c[:3] if c.startswith("97") else c[:2]  # noqa: E731
    deps = sorted({dep(c) for c in communes})
    out: dict[str, Any] = {"foncier.json": {
        "source": SOURCE, "annees": ans, "france": moy("FR"),
        "departements": {d: moy(d) for d in deps}}}
    for d in deps:
        out[f"foncier/{d}.json"] = {"dep": d, "annees": ans, "communes": [
            [c, *[[s[k].get(a) for a in ans] for k in TAUX]]
            for c, s in sorted(communes.items()) if dep(c) == d]}
    return out
