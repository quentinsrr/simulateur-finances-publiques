"""Schémas des enregistrements entrants (validation des réponses API) et des tables internes."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator


class _Record(BaseModel):
    # Les API ajoutent parfois des champs : on les ignore mais on exige ceux qu'on utilise.
    model_config = ConfigDict(extra="ignore", frozen=True)


class OfglAgregat(_Record):
    """Ligne agrégée renvoyée par OFGL (group_by année x agrégat)."""

    annee: int = Field(ge=2000, le=2100)
    agregat: str = Field(min_length=1)
    montant: float


class EtatLigne(_Record):
    """Ligne de la situation mensuelle budgétaire de l'État (format large)."""

    model_config = ConfigDict(extra="allow", frozen=True)
    categorie: str
    sous_categorie: str
    ligne_d_information: str


class GeoCommune(_Record):
    code: str
    nom: str
    siren: str | None = None
    codeEpci: str | None = None  # noqa: N815 (nom imposé par l'API)
    codeDepartement: str | None = None  # noqa: N815
    population: int | None = None


class GeoEpci(_Record):
    code: str
    nom: str
    population: int | None = None


class GeoTerritoire(_Record):
    """Département ou région."""

    code: str
    nom: str


class Perimetre(_Record):
    """Périmètre résolu : identité, rattachements et population."""

    id: str
    type: str
    code: str
    libelle: str
    famille: str  # "etat" ou "collectivite" : choisit le mapping des lignes
    siren: list[str] = []  # SIREN des entités du périmètre (filtre commande publique)
    membres_insee: list[str] = []
    population: int | None = None

    @field_validator("siren")
    @classmethod
    def _siren_valides(cls, v: list[str]) -> list[str]:
        for s in v:
            if not (len(s) == 9 and s.isdigit()):
                raise ValueError(f"SIREN invalide : {s!r}")
        return v
