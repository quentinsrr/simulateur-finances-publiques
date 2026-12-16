"""Exécution du budget de l'État en comptabilité générale, et performance des politiques.

- Balance des comptes de l'État (DGFiP, ``balances_des_comptes_etat``) : soldes de sortie par
  catégorie (charges, produits, actif, passif), poste et mission, de 2016 à la dernière année.
  Écrits dans ``faits_publics`` en référentiel ``general`` (droits constatés : une charge est
  comptée quand elle est due, pas quand elle est payée ; ne s'additionne pas au budgétaire).
  Signe : la balance porte les produits et le passif en négatif ; on les remet en positif.
- Performance (rapports annuels de performance) : chaque sous-indicateur, sa cible, sa
  réalisation et le verdict « cible atteinte / amélioration / absence d'amélioration ».
"""

from __future__ import annotations

import json
import logging
from datetime import date
from typing import TYPE_CHECKING, Any

from finsim.connectors.ods import OdsClient
from finsim.faits import Fait, ecrire_faits
from finsim.log import get_logger, log_event

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
FLUX = {"Charges": "depense", "Produits": "recette", "Actif": "encours", "Passif": "encours",
        "Situation nette": "solde"}
VERDICTS = ("cible atteinte", "amélioration", "absence amélioration")


def faits_balance(an: int, rows: list[dict[str, Any]]) -> list[Fait]:
    out = []
    for r in rows:
        cat, m = r.get("categorie"), r.get("m")
        if cat not in FLUX or not m or abs(m) < 1:
            continue
        signe = -1 if cat in ("Produits", "Passif", "Situation nette") else 1
        out.append(Fait(annee=an, source="DGFiP (balance des comptes de l'État)",
                        referentiel="general", perimetre="etat", nomenclature="cge_poste",
                        code=r.get("postes") or "?", libelle=r.get("postes") or "?",
                        flux=FLUX[cat], montant=signe * float(m), unite="EUR",
                        dims={"categorie": cat, "mission": r.get("libellemission")}))
    return out


def faits_dette(an: int, rows: list[dict[str, Any]]) -> list[Fait]:
    """Dette financière de l'État par instrument (OAT, BTF, indexation…), en positif."""
    out = []
    for r in rows:
        det, m = r.get("indicateurs_de_detail") or "", r.get("m")
        if not m or abs(m) < 1e8:  # moins de 100 M€ : lignes résiduelles
            continue
        code, _, lib = det.partition("_")
        out.append(Fait(annee=an, source="DGFiP (balance des comptes de l'État)",
                        referentiel="general", perimetre="etat", nomenclature="cge_dette",
                        code=code or "?", libelle=lib or det, flux="encours",
                        montant=-float(m), unite="EUR", dims={}))
    return out


def faits_performance(rows: list[dict[str, Any]]) -> list[Fait]:
    out = []
    for r in rows:
        if not r.get("annee") or not r.get("mission"):
            continue
        ex = r.get("execution")
        out.append(Fait(annee=int(r["annee"]), source="Rapports annuels de performance",
                        referentiel="budgetaire", perimetre="etat", nomenclature="performance",
                        code=r.get("code_externe_indicateur") or "?",
                        libelle=r.get("libelle_indicateur") or "?", flux="autre",
                        montant=float(ex) if isinstance(ex, int | float) else 0.0, unite="NB",
                        dims={"mission": r["mission"], "programme": r.get("programme"),
                              "sous": r.get("libelle_sous_indicateur"), "unite": r.get("unite"),
                              "cible": r.get("cible"), "execution": ex,
                              "verdict": r.get("atteinte_de_la_cible")}))
    return out


def ingerer_execution(ctx: Context) -> bool:
    src = ctx.sources.sources.execution
    if src is None:
        return True
    ods = OdsClient(ctx.http, ctx.sources.sources.economie.base_url)
    faits: list[Fait] = []
    ok = True
    for an in range(src.premiere_annee, date.today().year):
        try:
            rows = list(ods.records(src.dataset_balance,
                                    select="categorie,postes,libellemission,"
                                           "sum(balance_sortie) as m",
                                    where=f"year(annee) = {an}",
                                    group_by="categorie,postes,libellemission"))
            faits += faits_balance(an, rows)
            faits += faits_dette(an, list(ods.records(
                src.dataset_balance, select="indicateurs_de_detail,sum(balance_sortie) as m",
                where=f'year(annee) = {an} and postes = "Dettes financières"',
                group_by="indicateurs_de_detail")))
        except Exception as exc:
            log_event(log, "execution.balance_failed", logging.WARNING, annee=an,
                      error=str(exc)[:300])
    try:
        faits += faits_performance(list(ods.records(src.dataset_performance)))
    except Exception as exc:
        log_event(log, "execution.performance_failed", logging.ERROR, error=str(exc)[:300])
        ok = False
    if not faits:
        return False
    ecrire_faits(ctx.lake_root, "execution", faits)
    return ok


def exporter_execution(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    try:
        rows = con.execute(
            "SELECT annee, nomenclature, code, montant, dims, libelle FROM faits_publics "
            "WHERE jeu = 'execution'").fetchall()
    except Exception:
        return {}
    bilan: dict[str, dict[str, dict[str, float]]] = {}  # categorie -> poste -> annee -> €
    missions: dict[str, dict[str, dict[str, float]]] = {}  # annee -> mission -> poste -> €
    indic: list[dict[str, Any]] = []
    dette: dict[str, dict[str, float]] = {}  # instrument -> annee -> €
    for an, nom, code, montant, dims, lib in rows:
        d = json.loads(dims)
        if nom == "cge_dette":
            dette.setdefault(lib, {})[str(an)] = montant
        elif nom == "cge_poste":
            p = bilan.setdefault(d["categorie"], {}).setdefault(code, {})
            p[str(an)] = p.get(str(an), 0.0) + montant
            if d["categorie"] in ("Charges", "Produits") and d.get("mission"):
                m = missions.setdefault(str(an), {}).setdefault(d["mission"], {})
                cle = code if d["categorie"] == "Charges" else f"produit:{code}"
                m[cle] = m.get(cle, 0.0) + montant
        else:
            indic.append({"an": an, "code": code, "mission": d["mission"], "prog": d["programme"],
                          "sous": d["sous"], "u": d["unite"], "cible": d["cible"],
                          "exec": d["execution"], "v": d["verdict"]})
    if not bilan and not indic:
        return {}
    arrondi = lambda x: round(x / 1e6, 1)  # noqa: E731  (millions d'euros)
    bilan_m = {c: {p: {a: arrondi(v) for a, v in sorted(ans.items())} for p, ans in postes.items()}
               for c, postes in bilan.items()}
    missions_m = {a: {m: {p: arrondi(v) for p, v in ps.items()} for m, ps in ms.items()}
                  for a, ms in sorted(missions.items())}
    annees_perf = sorted({i["an"] for i in indic})
    synthese = {}
    for i in indic:
        s = synthese.setdefault(i["mission"], {}).setdefault(str(i["an"]), dict.fromkeys(
            (*VERDICTS, "autre"), 0))
        s[i["v"] if i["v"] in VERDICTS else "autre"] += 1
    return {
        "execution.json": {"unite": "millions d'euros", "bilan": bilan_m, "missions": missions_m,
                           "dette": {i: {a: arrondi(v) for a, v in sorted(ans.items())}
                                     for i, ans in dette.items()}},
        "performance.json": {"annees": annees_perf, "synthese": synthese,
                             "indicateurs": [i for i in indic if i["an"] == annees_perf[-1]]
                             if annees_perf else []},
    }
