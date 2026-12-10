"""Données réelles -> situation de départ (baseline) du moteur de simulation.

Fonction pure : prend les agrégats d'une année et le mapping déclaratif, renvoie les lignes
du modèle plus un contrôle de cohérence (solde recalculé contre solde publié par la source).
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from finsim.config import FamilleMapping


def normaliser(libelle: str) -> str:
    """Clé de comparaison robuste aux apostrophes typographiques, casse et espaces."""
    s = unicodedata.normalize("NFKC", libelle).replace("’", "'").replace("‘", "'")
    return re.sub(r"\s+", " ", s).strip().casefold()


def build_baseline(montants: dict[str, float], famille: FamilleMapping) -> dict[str, Any]:
    idx = {normaliser(k): v for k, v in montants.items()}
    valeurs: dict[str, float] = {}
    lignes: list[dict[str, Any]] = []
    manquants: list[str] = []

    def somme(libelles: list[str]) -> float:
        total = 0.0
        for lib in libelles:
            key = normaliser(lib)
            if key in idx:
                total += idx[key]
            else:
                manquants.append(lib)
        return total

    for ligne in famille.lignes:
        if ligne.residuel:
            v = somme(ligne.residuel.total) - sum(valeurs[c] for c in ligne.residuel.moins)
        else:
            v = somme(ligne.agregats)
        valeurs[ligne.code] = v
        lignes.append(
            {
                "code": ligne.code,
                "libelle": ligne.libelle,
                "sens": ligne.sens,
                "section": ligne.section,
                "indexation": ligne.indexation,
                "montant": round(v, 2),
            }
        )

    dette_keys = [normaliser(d) for d in famille.dette]
    encours = (
        sum(idx[k] for k in dette_keys if k in idx)
        if dette_keys and any(k in idx for k in dette_keys)
        else None
    )
    solde = sum(
        valeurs[lg.code] if lg.sens == "recette" else -valeurs[lg.code] for lg in famille.lignes
    )
    solde_source = idx.get(normaliser(famille.controle_solde)) if famille.controle_solde else None
    return {
        "lignes": lignes,
        "encours_dette": round(encours, 2) if encours is not None else None,
        "controle": {
            "solde_recalcule": round(solde, 2),
            "solde_source": round(solde_source, 2) if solde_source is not None else None,
            "ecart": round(solde - solde_source, 2) if solde_source is not None else None,
        },
        "agregats_manquants": sorted(set(manquants)),
    }
