"""Subventions de l'État aux associations : annexe « jaune » au projet de loi de finances
(effort financier de l'État en faveur des associations), une ligne par subvention versée.

Le jeu du PLF de l'année N décrit les subventions versées en N-2. Ingestion : table
``associations`` (exercice, programme, siren, nom, montant, objet, commune, nom_commune).
Export : ``web/data/associations.json`` : totaux, répartition par programme, par département,
par tranche de montant, et les principaux bénéficiaires (agrégés par SIREN).
"""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any

from finsim.config import publie
from finsim.connectors.ods import OdsClient
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
BASE_URL = "https://data.economie.gouv.fr/api/explore/v2.1"
# jeu du PLF -> exercice des subventions décrites (ajouter le PLF suivant quand il paraît)
JEUX = {"plf25-donnees-de-l-annexe-jaune-effort-financier-de-l-etat-en-faveur-des-associations":
        2023}
TOP = 1500
TRANCHES = (1_000, 10_000, 100_000, 1_000_000, 10_000_000)
SOURCE = ("Annexe « jaune » au projet de loi de finances : effort financier de l'État en faveur "
          "des associations, subventions versées par programme budgétaire")


def _txt(v: Any) -> str:
    return " ".join(str(v or "").replace("\xa0", " ").split())


def ligne(r: dict[str, Any], exercice: int) -> dict[str, Any] | None:
    if r.get("montant") is None:
        return None
    siren = _txt(r.get("siren"))
    return {"exercice": exercice, "programme": _txt(r.get("programme")),
            "siren": siren if siren.isdigit() else "", "nom": _txt(r.get("denomination")),
            "montant": float(r["montant"]), "objet": _txt(r.get("objet_2023"))[:200],
            "commune": _txt(r.get("cog_code")), "nom_commune": _txt(r.get("cog_libelle"))}


def ingerer_associations(ctx: Context) -> bool:
    ods = OdsClient(ctx.http, BASE_URL)
    ok = True
    for dataset, exercice in JEUX.items():
        try:
            rows = [x for r in ods.records(dataset) if (x := ligne(r, exercice))]
            if len(rows) < 10000:
                raise ValueError(f"{len(rows)} lignes seulement")
        except Exception as exc:
            log_event(log, "associations.failed", logging.ERROR, jeu=dataset, error=str(exc)[:300])
            ok = False
            continue
        lake.write_partition(ctx.lake_root, "associations", {"exercice": str(exercice)}, rows)
    return ok


def _libelles_programmes() -> dict[str, str]:
    b = publie("budget_etat.json") or {}
    cols = b.get("colonnes", [])
    if "programme" not in cols:
        return {}
    i, j = cols.index("programme"), cols.index("libelle_programme")
    return {r[i]: r[j] for lignes in b.get("lois", {}).values() for r in lignes}


def exporter_associations(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "associations" not in vues:
        return {}
    (ex,) = con.execute("SELECT max(exercice) FROM associations").fetchone() or (None,)
    if ex is None:
        return {}
    q = lambda sql: con.execute(sql, [ex]).fetchall()  # noqa: E731
    total, n, nsiren = q("SELECT sum(montant), count(*), count(DISTINCT nullif(siren, '')) "
                         "FROM associations WHERE exercice = ?")[0]
    libs = _libelles_programmes()
    progs = [{"code": p, "lib": libs.get(p, ""), "montant": round(m), "n": k}
             for p, m, k in q("SELECT programme, sum(montant), count(*) FROM associations "
                              "WHERE exercice = ? GROUP BY 1 ORDER BY 2 DESC")]
    deps = {d: round(m) for d, m in q(
        "SELECT CASE WHEN commune LIKE '97%' OR commune LIKE '98%' THEN substr(commune, 1, 3) "
        "ELSE substr(commune, 1, 2) END, sum(montant) FROM associations "
        "WHERE exercice = ? AND length(commune) = 5 GROUP BY 1")}
    # par tranche de montant reçu par association (cumul sur l'année), effectifs et montants
    cum = q("WITH b AS (SELECT coalesce(nullif(siren, ''), nom) AS id, sum(montant) AS s "
            "FROM associations WHERE exercice = ? GROUP BY 1) SELECT "
            + ", ".join(f"count(*) FILTER (WHERE s < {t}), "
                        f"coalesce(sum(s) FILTER (WHERE s < {t}), 0)" for t in TRANCHES)
            + ", count(*), sum(s) FROM b")[0]
    paires = [(cum[2 * i], cum[2 * i + 1]) for i in range(len(TRANCHES) + 1)]
    tranches = [{"max": t, "n": paires[i][0] - (paires[i - 1][0] if i else 0),
                 "montant": round(paires[i][1] - (paires[i - 1][1] if i else 0))}
                for i, t in enumerate([*TRANCHES, None])]
    top = [{"siren": s, "nom": nom, "commune": c, "montant": round(m), "n": k,
            "programmes": p, "objet": o}
           for s, nom, c, m, k, p, o in q(f"""
        SELECT coalesce(nullif(siren, ''), '') AS s, any_value(nom), any_value(nom_commune),
               sum(montant), count(*), list(DISTINCT programme ORDER BY programme),
               arg_max(objet, montant)
        FROM associations WHERE exercice = ?
        GROUP BY coalesce(nullif(siren, ''), nom), s ORDER BY 4 DESC LIMIT {TOP}""")]
    return {"associations.json": {
        "source": SOURCE, "exercice": str(ex), "total": round(total), "subventions": n,
        "associations": nsiren, "programmes": progs, "departements": deps,
        "tranches": tranches, "top": top}}
