"""Table commune des nouveaux jeux : ``faits_publics`` (une ligne = un montant daté et situé).

Fait cohabiter trois référentiels qui ne s'additionnent jamais entre eux :
- ``budgetaire`` : encaissements et décaissements de l'année (État, comptes des collectivités) ;
- ``general`` : comptabilité générale de l'État (droits constatés, balance des comptes, CGE) ;
- ``national`` : comptabilité nationale (Insee, Eurostat ; périmètre de Maastricht).
``consolidable`` vaut False pour un flux entre administrations (dotation de l'État à une
commune, transfert à la Sécurité sociale) : il disparaît d'un total « toutes administrations ».
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from finsim.storage import lake

if TYPE_CHECKING:
    from collections.abc import Iterable
    from pathlib import Path

    import duckdb

Referentiel = Literal["budgetaire", "general", "national"]


class Fait(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    annee: int = Field(ge=1900, le=2100)
    periode: str | None = None  # "2026-03" pour une donnée mensuelle
    source: str
    referentiel: Referentiel
    perimetre: str  # etat | apu | asso | apul | commune:<insee> | epci:<siren> | pays:<geo>
    nomenclature: str  # mission | compte_pcg | cofog | sec2010 | ofgl_agregat | rei | dette_aft…
    code: str
    libelle: str
    flux: Literal["depense", "recette", "encours", "taux", "solde", "effectif", "autre"]
    montant: float
    unite: Literal["EUR", "EUR_HAB", "PCT", "NB", "ANS"]
    nature: Literal["reel", "prevu"] = "reel"
    consolidable: bool = True
    dims: dict[str, Any] = Field(default_factory=dict)  # dimensions propres au jeu


def ecrire_faits(lake_root: Path, jeu: str, faits: Iterable[Fait]) -> int:
    """Valide et écrit les faits d'un jeu (remplace la partition du jeu). Renvoie le nombre."""
    rows = [{**f.model_dump(exclude={"dims"}), "dims": json.dumps(f.dims, ensure_ascii=False)}
            for f in faits]
    if rows:
        lake.write_partition(lake_root, "faits_publics", {"jeu": jeu}, rows)
    return len(rows)


def somme(con: duckdb.DuckDBPyConnection, where: str, params: list[Any] | None = None,
          consolider: bool = False) -> float:
    """Somme des montants en euros ; refuse de mélanger référentiels ou unités (double compte)."""
    filtre = f"({where})" + (" AND consolidable" if consolider else "")
    refs = con.execute(f"SELECT DISTINCT referentiel, unite FROM faits_publics WHERE {filtre}",
                       params or []).fetchall()
    if len(refs) > 1:
        raise ValueError(f"somme impossible : référentiels ou unités mêlés {sorted(refs)}")
    r = con.execute(f"SELECT coalesce(sum(montant), 0) FROM faits_publics WHERE {filtre}",
                    params or []).fetchone()
    return float(r[0]) if r else 0.0
