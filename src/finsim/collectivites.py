"""Finances de toutes les communes et intercommunalités (OFGL, comptes consolidés).

Ingestion : agrégats choisis, pour la dernière année publiée et une année de comparaison,
écrits dans la table commune ``faits_publics`` (référentiel budgétaire, euros et euros/habitant).
Export : un fichier par département (``communes/<dep>.json``, chargé à la demande par la page),
``epci.json`` et les médianes par strate de population (``communes/strates.json``).
"""

from __future__ import annotations

import logging
import statistics
from collections import defaultdict
from typing import TYPE_CHECKING, Any

from finsim.connectors.ods import OdsClient, odsql_any
from finsim.faits import Fait, ecrire_faits
from finsim.log import get_logger, log_event

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
# Strates de population (bornes basses), comme les publications de la DGCL
STRATES = [(0, "moins de 500"), (500, "500 à 2 000"), (2000, "2 000 à 10 000"),
           (10000, "10 000 à 50 000"), (50000, "50 000 à 100 000"), (100000, "100 000 et plus")]


def strate(pop: int) -> str:
    return next(lib for borne, lib in reversed(STRATES) if pop >= borne)


def _premier(x: Any) -> Any:
    return x[0] if isinstance(x, list) and x else x


def faits_ofgl(r: dict[str, Any], niveau: str) -> list[Fait]:
    """Une ligne OFGL -> deux faits (montant en euros et par habitant)."""
    code = r["insee"] if niveau == "commune" else r["siren"]
    nom = r["com_name"] if niveau == "commune" else r["epci_name"]
    dims = {"nom": nom, "dep": _premier(r.get("dep_code")), "epci": r.get("epci_code"),
            "population": int(r.get("ptot") or 0)}
    base = {"annee": int(str(r["exer"])[:4]), "source": "OFGL", "referentiel": "budgetaire",
            "perimetre": f"{niveau}:{code}", "nomenclature": "ofgl_agregat",
            "code": r["agregat"], "libelle": r["agregat"],
            "flux": "encours" if r["agregat"].startswith("Encours") else "autre", "dims": dims}
    out = [Fait(**base, montant=float(r["montant"] or 0), unite="EUR")]
    if r.get("euros_par_habitant") is not None:
        out.append(Fait(**base, montant=float(r["euros_par_habitant"]), unite="EUR_HAB"))
    return out


def ingerer_collectivites(ctx: Context) -> bool:
    src = ctx.sources.sources.collectivites
    if src is None:
        return True
    ods = OdsClient(ctx.http, ctx.sources.sources.ofgl.base_url)
    ok, faits = True, []
    # dernière année publiée : la plus récente présente pour l'encours de dette
    derniere = max(int(str(r["exer"])[:4]) for r in ods.records(
        src.dataset_communes, select="exer", group_by="exer"))
    annees = [derniere - src.ecart_annees, derniere]
    for niveau, dataset in (("commune", src.dataset_communes), ("epci", src.dataset_epci)):
        where = (f"{odsql_any('agregat', src.agregats)} and "
                 f"({' or '.join(f'year(exer) = {a}' for a in annees)})")
        try:
            for r in ods.records(dataset, where=where):
                faits += faits_ofgl(r, niveau)
        except Exception as exc:
            log_event(log, "collectivites.failed", logging.ERROR, niveau=niveau,
                      error=str(exc)[:300])
            ok = False
    if not faits:
        return False
    ecrire_faits(ctx.lake_root, "collectivites", faits)
    return ok


def exporter_collectivites(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    try:
        rows = con.execute(
            "SELECT perimetre, annee, code, unite, montant, dims FROM faits_publics "
            "WHERE jeu = 'collectivites'").fetchall()
    except Exception:
        return {}
    import json
    fiches: dict[str, dict[str, Any]] = {}
    annees: set[int] = set()
    for per, an, agr, unite, montant, dims in rows:
        niveau, code = per.split(":", 1)
        d = json.loads(dims)
        f = fiches.setdefault(per, {"niveau": niveau, "code": code, "nom": d["nom"],
                                    "dep": d["dep"], "epci": d["epci"], "v": {}})
        if an >= f.get("_an", 0):  # population de l'année la plus récente
            f["pop"], f["_an"] = d["population"], an
        annees.add(an)
        cell = f["v"].setdefault(agr, {}).setdefault(str(an), [None, None])
        cell[0 if unite == "EUR_HAB" else 1] = round(montant, 1 if unite == "EUR_HAB" else 0)
    if not fiches:
        return {}
    # taux de fiscalité locale (jeu fiscalite_locale), joints aux fiches des communes
    taux_ans: set[int] = set()
    try:
        for per, an, code, montant in con.execute(
                "SELECT perimetre, annee, code, montant FROM faits_publics "
                "WHERE jeu = 'fiscalite_locale'").fetchall():
            if per in fiches:
                fiches[per].setdefault("t", {}).setdefault(code, {})[str(an)] = round(montant, 2)
                taux_ans.add(an)
    except Exception:
        pass
    # impôt sur le revenu (jeu ircom) : [foyers, revenu moyen €, impôt moyen €, % imposés]
    ir_ans: set[int] = set()
    try:
        ir: dict[tuple[str, int], dict[str, float]] = defaultdict(dict)
        for per, an, code, montant in con.execute(
                "SELECT perimetre, annee, code, montant FROM faits_publics "
                "WHERE jeu = 'ircom'").fetchall():
            ir[(per, an)][code] = montant
        for (per, an), v in ir.items():
            n = v.get("foyers")
            if per in fiches and n:
                fiches[per].setdefault("ir", {})[str(an)] = [
                    int(n), round(v["rfr"] / n) if "rfr" in v else None,
                    round(v["impot"] / n) if "impot" in v else None,
                    round(100 * v["imposes"] / n, 1) if "imposes" in v else None]
                ir_ans.add(an)
    except Exception:
        pass
    derniere = str(max(annees))
    # médianes nationales par strate (communes), pour situer une commune parmi ses pareilles
    par_strate: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    for f in fiches.values():
        if f["niveau"] != "commune" or not f.get("pop"):
            continue
        for agr, ans in f["v"].items():
            if ans.get(derniere, [None])[0] is not None:
                par_strate[strate(f["pop"])][agr].append(ans[derniere][0])
        if taux_ans:
            for code, ans_t in (f.get("t") or {}).items():
                if str(max(taux_ans)) in ans_t:
                    par_strate[strate(f["pop"])][f"taux:{code}"].append(ans_t[str(max(taux_ans))])
        if ir_ans and (x := (f.get("ir") or {}).get(str(max(ir_ans)))):
            for i, cle in ((1, "ir:rfr"), (2, "ir:impot"), (3, "ir:imposes")):
                if x[i] is not None:
                    par_strate[strate(f["pop"])][cle].append(x[i])
    meta = {"source": "OFGL, comptes consolidés des communes et des groupements à fiscalité "
                      "propre (budget principal + annexes)",
            "annees": sorted(str(a) for a in annees), "colonnes": ["euros_par_habitant", "montant"],
            "annees_taux": sorted(str(a) for a in taux_ans),
            "annees_ir": sorted(str(a) for a in ir_ans),
            "source_taux": "DGFiP, recensement des éléments d'imposition (taux globaux, %)"}
    out: dict[str, Any] = {"communes/strates.json": {
        **meta, "strates": [lib for _, lib in STRATES],
        "medianes": {s: {a: round(statistics.median(xs), 1) for a, xs in v.items()}
                     for s, v in par_strate.items()},
        "effectifs": {s: len(next(iter(v.values()), [])) for s, v in par_strate.items()}}}
    par_dep: dict[str, dict[str, Any]] = defaultdict(dict)
    for f in fiches.values():
        if f["niveau"] == "commune" and f["dep"]:
            par_dep[f["dep"]][f["code"]] = {k: f.get(k)
                                            for k in ("nom", "epci", "pop", "v", "t", "ir")}
    for dep, communes in par_dep.items():
        out[f"communes/{dep}.json"] = {**meta, "dep": dep, "communes": communes}
    champs = ("nom", "dep", "pop", "v")
    out["epci.json"] = {**meta, "epci": {f["code"]: {k: f.get(k) for k in champs}
                                         for f in fiches.values() if f["niveau"] == "epci"}}
    return out
