"""Registre des sources : le seul endroit où brancher un nouveau jeu de données.

Ajouter une source = déclarer ses identifiants dans config/sources.yml, écrire un module avec une
fonction d'ingestion (API -> lac) et une fonction d'export (lac -> JSON), puis ajouter une entrée
``Jeu`` ci-dessous. La CLI, l'export, le catalogue (page « Méthode et sources ») et les tests de
cohérence parcourent ce registre : rien d'autre à modifier côté Python.

Chaque jeu est isolé : une source en échec n'empêche ni l'ingestion ni l'export des autres, et son
JSON précédent reste en place (le catalogue le signale comme non rafraîchi).
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any

from finsim.amendements import exporter_amendements, ingerer_amendements
from finsim.apu import exporter_apu, exporter_europe, ingerer_apu, ingerer_europe
from finsim.associations import exporter_associations, ingerer_associations
from finsim.baremes import exporter_baremes, ingerer_baremes
from finsim.caf import exporter_caf, ingerer_caf
from finsim.carte import exporter_carte, ingerer_carte
from finsim.chiffrage import chiffrer_programmes, exporter_regles
from finsim.chomage import exporter_chomage, ingerer_chomage
from finsim.collectivites import exporter_collectivites, ingerer_collectivites
from finsim.complements import exporter_complements, ingerer_complements
from finsim.config import load_estimations, load_hors_po
from finsim.contours_communes import exporter_contours, ingerer_contours
from finsim.croisements import exporter_croisements, ingerer_croisements
from finsim.dvf import exporter_dvf, ingerer_dvf
from finsim.electricite import exporter_electricite, ingerer_electricite
from finsim.emploi import exporter_emploi, ingerer_emploi
from finsim.epargne import exporter_epargne, ingerer_epargne
from finsim.execution import exporter_execution, ingerer_execution
from finsim.fiscalite_locale import ingerer_fiscalite_locale
from finsim.foncier import exporter_foncier, ingerer_foncier
from finsim.fonctionnaires import exporter_fonctionnaires, ingerer_fonctionnaires
from finsim.impots import exporter_impots, ingerer_impots
from finsim.inflation import exporter_inflation, ingerer_inflation
from finsim.insee import exporter_insee, ingerer_insee
from finsim.ircom import ingerer_ircom
from finsim.log import get_logger, log_event
from finsim.loyers import exporter_loyers, ingerer_loyers
from finsim.menages import exporter_menages, ingerer_menages
from finsim.operateurs import exporter_operateurs, ingerer_operateurs
from finsim.pensions import exporter_pensions, ingerer_pensions
from finsim.programmes import base_estimations, exporter_programmes, ingerer_programmes
from finsim.revenus import exporter_revenus, ingerer_revenus
from finsim.storage import lake
from finsim.transferts import exporter_transferts, ingerer_transferts
from finsim.ue import (
    exporter_budget_ue,
    exporter_dette_detenteurs,
    ingerer_budget_ue,
    ingerer_dette_detenteurs,
)
from finsim.webstat import exporter_webstat, ingerer_webstat

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)

Ingestion = Callable[["Context"], "bool | list[str]"]
Export = Callable[["duckdb.DuckDBPyConnection", "Context"], dict[str, Any]]


@dataclass(frozen=True)
class Jeu:
    nom: str
    ingerer: Ingestion
    exporter: Export
    tables: tuple[str, ...]  # tables du lac écrites par l'ingestion
    producteur: str
    acces: str
    licence: str
    frequence: str
    peremption_jours: int  # au-delà, le catalogue signale des données anciennes
    pages: tuple[str, ...] = field(default_factory=tuple)


def _un(nom: str, contenu: Any) -> dict[str, Any]:
    return {} if contenu is None else {nom: contenu}


def _programmes(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    p = exporter_programmes(con)
    if p is None:
        return {}
    return {"programmes.json": {**p, "candidats": [{k: v for k, v in c.items() if k != "lignes"}
                                                   for c in p["candidats"]]},
            "programmes_estimations.json": base_estimations(p, load_estimations()),
            "programmes_chiffrage.json": chiffrer_programmes(p), **exporter_regles()}


def _impots(con: duckdb.DuckDBPyConnection, _ctx: Context) -> dict[str, Any]:
    out = exporter_impots(con)
    if out is None:
        return {}
    # liste tenue à la main (config/hors_po.yml), validée au chargement
    out["hors_po"] = [p.model_dump() for p in load_hors_po().prelevements]
    out["source"] = ("Insee, tableau 3.217 ; direction du Budget, PLF (voies et moyens, "
                     "budget vert) ; liste hors prélèvements obligatoires sourcée ligne à ligne")
    return {"impots.json": out}


JEUX: tuple[Jeu, ...] = (
    Jeu("apu", ingerer_apu, lambda con, _c: _un("apu.json", exporter_apu(con)), ("apu",),
        "Eurostat, comptes des administrations publiques", "API JSON-stat", "CC BY 4.0",
        "annuelle (avril et octobre)", 400,
        ("index.html", "argent.html", "qui-depense.html", "impots.html", "dette.html")),
    Jeu("europe", ingerer_europe, lambda con, _c: _un("europe.json", exporter_europe(con)),
        ("europe", "taux_mensuel"),
        "Eurostat, comparaisons européennes et taux à 10 ans", "API JSON-stat", "CC BY 4.0",
        "annuelle ; taux mensuel", 60, ("europe.html", "dette.html", "dette-simulateur.html")),
    Jeu("insee", ingerer_insee, lambda con, _c: _un("macro.json", exporter_insee(con)), ("insee",),
        "Insee, Banque de données macroéconomiques", "API SDMX", "Licence Ouverte 2.0",
        "trimestrielle et annuelle", 200, ("protection-sociale.html", "dette.html", "carte.html")),
    Jeu("carte", ingerer_carte,
        lambda con, c: exporter_carte(con, c.cache_dir, c.sources.sources.carte),
        ("departements", "regions", "villes"),
        "OFGL (comptes consolidés) et Etalab (contours)", "API Opendatasoft, GeoJSON",
        "Licence Ouverte 2.0", "annuelle", 400, ("carte.html",)),
    Jeu("impots", ingerer_impots, _impots, ("impots_insee", "taxes_affectees", "depenses_fiscales"),
        "Insee (tableau 3.217), direction du Budget (PLF), sources du fichier hors_po.yml",
        "xlsx Insee, API Opendatasoft", "Licence Ouverte 2.0", "annuelle", 400,
        ("index-impots.html", "simplifier.html")),
    Jeu("complements", ingerer_complements, lambda con, _c: exporter_complements(con),
        ("protection_sociale", "sante", "budget_etat", "budget_pensions", "execution_etat"),
        "DREES (protection sociale, santé), direction du Budget et DGFiP (budget de l'État)",
        "API Opendatasoft", "Licence Ouverte 2.0", "annuelle ; exécution mensuelle", 60,
        ("protection-sociale.html", "sante.html", "budget-etat.html", "controles.html")),
    Jeu("croisements", ingerer_croisements,
        lambda con, _c: _un("croisements.json", exporter_croisements(con)), ("croisements",),
        "DREES (indicateurs sociaux départementaux) et CNAF (allocataires par département)",
        "API Opendatasoft", "Licence Ouverte 2.0", "annuelle (DREES) ; mensuelle (CNAF)", 400,
        ("carte.html",)),
    Jeu("pensions", ingerer_pensions,
        lambda con, _c: _un("pensions.json", exporter_pensions(con)), ("pensions_distrib",),
        "DREES, échantillon interrégimes de retraités (EIR)", "pièces jointes xlsx (Opendatasoft)",
        "Licence Ouverte 2.0", "tous les quatre ans (vague EIR)", 1900,
        ("protection-sociale.html",)),
    Jeu("fonction_publique", ingerer_fonctionnaires,
        lambda con, _c: _un("fonctionnaires.json", exporter_fonctionnaires(con)),
        ("fp_bdm", "fp_salaires", "fp_metiers"),
        "Insee (SIASP : effectifs et salaires de la fonction publique ; indice de traitement)",
        "API SDMX (BDM) et fichiers Melodi", "Licence Ouverte 2.0", "annuelle ; indice trimestriel",
        500, ("fonctionnaires.html",)),
    Jeu("transferts", ingerer_transferts,
        lambda con, _c: _un("transferts.json", exporter_transferts(con)), ("transferts",),
        "Eurostat (balance des paiements, Banque de France) et OCDE (CAD, aide au développement)",
        "API JSON-stat (Eurostat) et SDMX (OCDE)", "réutilisation libre (Eurostat, OCDE)",
        "annuelle", 500, ("etranger.html",)),
    Jeu("operateurs", ingerer_operateurs,
        lambda con, _c: _un("operateurs.json", exporter_operateurs(con)), ("operateurs",),
        "Direction du Budget, jaune « Opérateurs de l'État » (PLF)", "API Opendatasoft",
        "Licence Ouverte 2.0", "annuelle (PLF)", 500, ("operateurs.html",)),
    # avant « collectivites » : son export joint ces taux aux fiches des communes
    Jeu("fiscalite_locale", ingerer_fiscalite_locale, lambda _con, _c: {}, ("faits_publics",),
        "DGFiP (recensement des éléments d'imposition, fiscalité locale)", "API Opendatasoft",
        "Licence Ouverte 2.0", "annuelle", 400, ("communes.html",)),
    Jeu("ircom", ingerer_ircom, lambda _con, _c: {}, ("faits_publics",),
        "DGFiP (impôt sur le revenu par collectivité territoriale, IRCOM)",
        "Classeurs xlsx sur data.gouv.fr", "Licence Ouverte 2.0", "annuelle", 400,
        ("communes.html",)),
    Jeu("collectivites", ingerer_collectivites, lambda con, _c: exporter_collectivites(con),
        ("faits_publics",), "OFGL (comptes consolidés des communes et intercommunalités)",
        "API Opendatasoft", "Licence Ouverte 2.0", "annuelle", 400, ("communes.html",)),
    Jeu("execution", ingerer_execution, lambda con, _c: exporter_execution(con),
        ("faits_publics",),
        "DGFiP (balance des comptes de l'État) ; rapports annuels de performance",
        "API Opendatasoft", "Licence Ouverte 2.0", "annuelle", 400, ("execution.html",)),
    Jeu("baremes", ingerer_baremes, lambda con, _c: exporter_baremes(con), ("faits_publics",),
        "OpenFisca France (paramètres législatifs, d'après les barèmes IPP)", "YAML sur GitHub",
        "AGPL-3.0 (paramètres : textes de loi)", "à chaque loi de finances", 120,
        ("baremes.html",)),
    Jeu("webstat", ingerer_webstat, lambda con, _c: exporter_webstat(con), ("faits_publics",),
        "Banque de France (Webstat), si BDF_API_KEY", "API Opendatasoft (clé)",
        "Licence Ouverte 2.0", "quotidienne", 7, ("dette.html",)),
    Jeu("programmes", ingerer_programmes,
        lambda con, _c: _programmes(con), ("programmes",),
        "chiffrage2027.fr (chiffrage indépendant des programmes présidentiels, non officiel)",
        "CSV et JSON publiés (empreintes sha256 vérifiées)", "CC BY 4.0", "hebdomadaire", 14,
        ("programmes.html",)),
    Jeu("budget_ue", ingerer_budget_ue,
        lambda con, _c: _un("budget_ue.json", exporter_budget_ue(con)), ("budget_ue",),
        "Commission européenne, DG Budget (dépenses et recettes de l'UE par État membre)",
        "classeur xlsx", "réutilisation libre (décision 2011/833/UE)", "annuelle", 500,
        ("ue.html",)),
    Jeu("dette_detenteurs", ingerer_dette_detenteurs,
        lambda con, _c: _un("dette_detenteurs.json", exporter_dette_detenteurs(con)),
        ("dette_detenteurs",),
        "Eurostat (dette publique par secteur détenteur)", "API JSON-stat",
        "réutilisation libre (Eurostat)", "annuelle", 500, ("dette.html",)),
    Jeu("epargne", ingerer_epargne, lambda con, _c: exporter_epargne(con) or {},
        ("epargne_inflation",),
        "Banque de France (taux réglementés, encours), lois de finances (fiscalité), Eurostat "
        "(inflation), direction du Budget (coût des exonérations)",
        "relevé sourcé (config/epargne.yml) et API JSON-stat", "Licence Ouverte, Eurostat",
        "semestrielle", 200, ("epargne.html",)),
    Jeu("inflation", ingerer_inflation,
        lambda con, _c: _un("inflation.json", exporter_inflation(con)), ("inflation",),
        "Insee (indices des prix à la consommation, prix moyens, indice de référence des loyers)",
        "API SDMX (BDM)", "Licence Ouverte", "mensuelle", 60, ("inflation.html",)),
    Jeu("logement", lambda ctx: ingerer_menages(ctx, "logement"),
        lambda con, _c: _un("logement.json", exporter_menages(con, "logement")), ("menages",),
        "Insee (indices Notaires-Insee des prix des logements anciens, salaires), Banque centrale "
        "européenne (taux des crédits à l'habitat)", "API SDMX (BDM) et API de la BCE",
        "Licence Ouverte, BCE", "trimestrielle", 200, ("logement.html",)),
    Jeu("salaires", lambda ctx: ingerer_menages(ctx, "salaires"),
        lambda con, _c: _un("salaires.json", exporter_menages(con, "salaires")), ("menages",),
        "Insee (Smic, distribution des salaires du secteur privé)", "API SDMX (BDM)",
        "Licence Ouverte", "annuelle", 400, ("salaires.html",)),
    Jeu("loyers", ingerer_loyers, lambda con, _c: exporter_loyers(con), ("loyers",),
        "Ministère de la Transition écologique et ANIL (Carte des loyers)",
        "fichiers CSV (data.gouv.fr)", "Licence Ouverte", "annuelle", 400, ("logement.html",)),
    Jeu("dvf", ingerer_dvf, lambda con, _c: exporter_dvf(con), ("dvf",),
        "DGFiP (Demandes de valeurs foncières), statistiques d'Etalab",
        "fichier CSV (data.gouv.fr)", "Licence Ouverte", "semestrielle", 250, ("logement.html",)),
    Jeu("contours_communes", ingerer_contours, lambda _con, c: exporter_contours(c.cache_dir), (),
        "Etalab (contours administratifs des communes), API Géo (arrondissements municipaux)",
        "fichiers GeoJSON", "Licence Ouverte", "annuelle", 400, ("logement.html",)),
    Jeu("revenus", ingerer_revenus, lambda con, _c: exporter_revenus(con), ("revenus",),
        "Insee (Filosofi, revenus et pauvreté par commune)", "API Melodi (fichier CSV)",
        "Licence Ouverte", "annuelle", 400, ("logement.html",)),
    Jeu("foncier", ingerer_foncier, lambda con, _c: exporter_foncier(con), ("foncier",),
        "DGFiP (recensement des éléments d'imposition : taxe foncière, TEOM)",
        "API Opendatasoft (data.economie.gouv.fr)", "Licence Ouverte", "annuelle", 400,
        ("logement.html",)),
    Jeu("caf", ingerer_caf, lambda con, _c: exporter_caf(con), ("caf",),
        "Caisses d'allocations familiales (allocataires par commune)",
        "API Opendatasoft (data.caf.fr)", "Licence Ouverte", "annuelle", 400, ("logement.html",)),
    Jeu("electricite", ingerer_electricite,
        lambda con, _c: exporter_electricite(con), ("electricite",),
        "Commission de régulation de l'énergie (tarifs réglementés d'électricité)",
        "fichier CSV (cre.fr)", "Licence Ouverte", "semestrielle", 250, ("inflation.html",)),
    Jeu("chomage", ingerer_chomage, lambda con, _c: exporter_chomage(con), ("chomage",),
        "Insee (taux de chômage localisé)", "API SDMX (BDM)", "Licence Ouverte",
        "trimestrielle", 200, ("logement.html",)),
    Jeu("emploi", ingerer_emploi, lambda con, _c: exporter_emploi(con), ("emploi",),
        "Urssaf (effectifs salariés du secteur privé par commune)",
        "API Opendatasoft (open.urssaf.fr)", "Licence Ouverte", "annuelle", 400,
        ("logement.html",)),
    Jeu("associations", ingerer_associations, lambda con, _c: exporter_associations(con),
        ("associations",), "Direction du Budget (annexe « jaune » associations du PLF)",
        "API Opendatasoft (data.economie.gouv.fr)", "Licence Ouverte", "annuelle", 500,
        ("associations.html",)),
    Jeu("amendements", ingerer_amendements, lambda con, _c: exporter_amendements(con),
        ("amendements", "an_groupes"), "Assemblée nationale (amendements, dossiers, organes)",
        "archives JSON (data.assemblee-nationale.fr)", "Licence Ouverte", "hebdomadaire", 30,
        ("amendements.html",)),
)


def ingerer_tout(ctx: Context) -> list[str]:
    """Lance l'ingestion de chaque jeu ; renvoie les noms en échec (les autres continuent)."""
    echecs: list[str] = []
    for jeu in JEUX:
        try:
            res = jeu.ingerer(ctx)
            if isinstance(res, list):
                ko = [f"{jeu.nom}:{x}" for x in res]
            else:
                ko = [] if res else [jeu.nom]
        except Exception as exc:  # garde-fou : une exception imprévue ne doit rien bloquer
            log_event(log, "registre.ingest_crash", logging.ERROR, jeu=jeu.nom,
                      error=str(exc)[:300])
            ko = [jeu.nom]
        lake.write_partition(ctx.lake_root, "journal", {"jeu": jeu.nom}, [{
            "statut": "echec" if ko else "ok",
            "detail": ", ".join(ko),
            "date": datetime.now(UTC).isoformat(timespec="seconds"),
        }])
        echecs += ko
    return echecs


_ANNEE = re.compile(r"^(19[5-9]\d|20\d\d)(-\d\d){0,2}$")


def annees(contenu: Any, profondeur: int = 0) -> set[int]:
    """Années présentes comme clés ou valeurs « annee/annees » d'un JSON exporté (heuristique
    générique : le catalogue n'a pas à connaître la structure de chaque fichier)."""
    out: set[int] = set()
    if profondeur > 6:
        return out
    if isinstance(contenu, dict):
        for k, v in contenu.items():
            if _ANNEE.match(str(k)):
                out.add(int(str(k)[:4]))
            if k in ("annee", "annees") and isinstance(v, int | list):
                out |= {int(str(a)[:4]) for a in (v if isinstance(v, list) else [v])
                        if _ANNEE.match(str(a))}
            out |= annees(v, profondeur + 1)
    elif isinstance(contenu, list):
        for v in contenu[:50]:  # un échantillon suffit à dater une liste homogène
            out |= annees(v, profondeur + 1)
    return out


def exporter_tout(con: duckdb.DuckDBPyConnection, ctx: Context, out_dir: Path,
                  ecrire: Callable[[Path, Any], None]) -> dict[str, Any]:
    """Exporte chaque jeu et écrit data/catalogue.json. Renvoie le catalogue."""
    precedent: dict[str, Any] = {}
    chemin = out_dir / "catalogue.json"
    if chemin.exists():
        precedent = {f["fichier"]: f for f in json.loads(chemin.read_text()).get("fichiers", [])}
    journal: dict[str, dict[str, Any]] = {}
    if "journal" in {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}:
        journal = {r[0]: {"statut": r[1], "detail": r[2], "date": r[3]}
                   for r in con.execute("SELECT jeu, statut, detail, date FROM journal").fetchall()}
    maintenant = datetime.now(UTC).isoformat(timespec="seconds")
    fichiers = []
    for jeu in JEUX:
        try:
            sortie = jeu.exporter(con, ctx)
        except Exception as exc:
            log_event(log, "registre.export_failed", logging.ERROR, jeu=jeu.nom,
                      error=str(exc)[:300])
            sortie = {}
        j = journal.get(jeu.nom, {})
        noms = set(sortie) or {f for f, p in precedent.items() if p.get("jeu") == jeu.nom}
        for nom in sorted(noms):
            if nom in sortie:
                ecrire(out_dir / nom, sortie[nom])
            p = out_dir / nom
            if not p.exists():
                continue
            frais = nom in sortie and j.get("statut") != "echec"
            ancien = precedent.get(nom, {})
            contenu = sortie.get(nom)
            ans = sorted(annees(contenu)) if nom in sortie else ancien.get("annees", [])
            echec = j.get("statut") == "echec"
            statut = "ok" if frais else "echec" if echec else "inchange"
            fichiers.append({
                "fichier": nom, "jeu": jeu.nom, "producteur": jeu.producteur, "acces": jeu.acces,
                "licence": jeu.licence, "frequence": jeu.frequence,
                "peremption_jours": jeu.peremption_jours, "pages": list(jeu.pages),
                "octets": p.stat().st_size, "annees": [ans[0], ans[-1]] if ans else [],
                "source": contenu.get("source") if isinstance(contenu, dict) else None,
                "maj": maintenant if frais else ancien.get("maj"),
                "statut": statut,
                "detail": j.get("detail", ""),
            })
    catalogue = {"genere_le": maintenant, "fichiers": fichiers}
    ecrire(chemin, catalogue)
    return catalogue
