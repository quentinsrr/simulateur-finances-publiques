"""Sources complémentaires pour affiner la vue comptable.

- DREES, comptes de la protection sociale : prestations par risque x régime ;
- DREES, comptes de la santé (SHA) : dépense de santé par fonction x financeur ;
- data.economie, budget de l'État voté (PLF) par mission, programme et titre.

Chaque job valide ses enregistrements (Pydantic), écrit une partition du lac (remplacée à chaque
run) et l'export produit un JSON compact par source dans web/data.
"""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import date
from typing import TYPE_CHECKING, Any

from pydantic import BaseModel, ConfigDict, field_validator

from finsim.connectors.ods import OdsClient, odsql_any
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)


class _Rec(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)


class PrestationCPS(_Rec):
    annee: int
    ps_niveau: int
    ps_code: str
    ps_lib: str
    si_niveau: int
    si_code: str
    regime_nom: str
    val: float  # millions d'euros


class DepenseSHA(_Rec):
    annee: int
    hc: str
    hc_lib: str
    hc_niv: int
    hf: str
    hf_lib: str
    hf_niv: int
    montant: float  # euros


class CreditBudget(_Rec):
    type: str
    code_mission: str
    mission: str
    programme: str
    libelle_programme: str
    titre: str
    credits: float

    @field_validator("programme", "titre", mode="before")
    @classmethod
    def _code(cls, v: Any) -> str:
        # les codes arrivent parfois en flottant (176.0) : on les normalise en texte
        return str(int(v)) if isinstance(v, float) else str(v)


def _job(ctx: Context, table: str, partition: dict[str, str], rows: list[dict]) -> None:
    lake.write_partition(ctx.lake_root, table, partition, rows)


def ingerer_complements(ctx: Context) -> list[str]:
    """Lance les trois jobs ; renvoie la liste des jobs en échec (les autres continuent)."""
    echecs = []
    for nom, job in (
        ("protection_sociale", _protection_sociale),
        ("sante", _sante),
        ("budget_etat", _budget_etat),
    ):
        try:
            job(ctx)
        except Exception as exc:
            log_event(log, "complement.failed", logging.ERROR, job=nom, error=str(exc)[:300])
            echecs.append(nom)
    return echecs


def _protection_sociale(ctx: Context) -> None:
    src = ctx.sources.sources.drees
    ods = OdsClient(ctx.http, src.base_url)
    # Détail par régime depuis 2020, plus les totaux par risque sur toute la série.
    # « annee » est du texte : ODSQL refuse >= entre textes, on énumère donc les années.
    annees = odsql_any("annee", [str(a) for a in range(2020, date.today().year + 1)])
    where = f'{annees} or (si_niveau="0" and (ps_niveau="0" or ps_niveau="1"))'
    brut = ods.records(src.datasets["protection_sociale"], where=where)
    rows = [PrestationCPS.model_validate(r) for r in brut]
    _job(ctx, "protection_sociale", {"jeu": "cps"}, [r.model_dump() for r in rows])


def _sante(ctx: Context) -> None:
    src = ctx.sources.sources.drees
    ods = OdsClient(ctx.http, src.base_url)
    # Tous prestataires confondus (HP_0) : fonction x financeur.
    brut = ods.records(src.datasets["sante"], where='hp="HP_0"')
    rows = [DepenseSHA.model_validate(r) for r in brut]
    _job(ctx, "sante", {"jeu": "sha"}, [r.model_dump() for r in rows])


def _budget_etat(ctx: Context) -> None:
    src = ctx.sources.sources.economie
    ods = OdsClient(ctx.http, src.base_url)
    for jeu in src.budget_etat:
        c = jeu.champs
        cles = [c.type, c.code_mission, c.mission, c.programme, c.libelle_programme, c.titre]
        brut = ods.records(
            jeu.dataset_id,
            select=f"sum({c.credits}) as credits",
            group_by=",".join(cles),
        )
        noms = ["type", "code_mission", "mission", "programme", "libelle_programme", "titre"]
        rows = [
            CreditBudget.model_validate({**{n: r[k] for n, k in zip(noms, cles, strict=True)},
                                         "credits": r["credits"] or 0.0}).model_dump()
            for r in brut
        ]
        _job(ctx, "budget_etat", {"annee": str(jeu.annee)}, rows)


# --- export ------------------------------------------------------------------------------


def _vues(con: duckdb.DuckDBPyConnection) -> set[str]:
    return {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}


def exporter_complements(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    """Renvoie {nom_fichier: contenu} pour les sources présentes dans le lac."""
    vues, out = _vues(con), {}
    if "protection_sociale" in vues:
        libelles: dict[str, str] = {}
        regimes: dict[str, str] = {}
        totaux: dict = defaultdict(dict)
        detail: dict = defaultdict(lambda: defaultdict(dict))
        for annee, ps, lib, sin, si, regime, val in con.execute(
            "SELECT annee, ps_code, ps_lib, si_niveau, si_code, regime_nom, val "
            "FROM protection_sociale ORDER BY annee"
        ).fetchall():
            libelles[ps] = lib
            if sin == 0:
                totaux[ps][str(annee)] = val
            elif sin == 2:
                detail[str(annee)][ps][regime] = val
                regimes[regime] = si
        out["protection_sociale.json"] = {
            "source": "DREES, comptes de la protection sociale "
            "(305_les-comptes-de-la-protection-sociale)",
            "unite": "M€",
            "libelles": libelles,
            "regimes": regimes,
            "totaux": totaux,
            "detail": detail,
        }
    if "sante" in vues:
        lib_hc, lib_hf, val = {}, {}, defaultdict(lambda: defaultdict(dict))
        for annee, hc, hcl, hf, hfl, m in con.execute(
            "SELECT annee, hc, hc_lib, hf, hf_lib, montant FROM sante ORDER BY annee"
        ).fetchall():
            lib_hc[hc], lib_hf[hf] = hcl, hfl
            val[str(annee)][hf][hc] = round(m / 1e6, 3)  # euros -> M€
        out["sante.json"] = {
            "source": "DREES, comptes de la santé, format SHA (cns_sha)",
            "unite": "M€", "libelles_hc": lib_hc, "libelles_hf": lib_hf, "valeurs": val,
        }
    if "budget_etat" in vues:
        par_annee = defaultdict(list)
        cur = con.execute(
            "SELECT annee, type, code_mission, mission, programme, libelle_programme, titre, "
            "credits FROM budget_etat ORDER BY annee, credits DESC"
        )
        for annee, *r in cur.fetchall():
            par_annee[str(annee)].append(r)
        out["budget_etat.json"] = {
            "source": "data.economie.gouv.fr, PLF : dépenses selon destination et nature",
            "colonnes": ["type", "code_mission", "mission", "programme", "libelle_programme",
                         "titre", "credits"],
            "unite": "€", "lois": par_annee,
        }
    return out
