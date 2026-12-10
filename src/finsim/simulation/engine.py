"""Moteur de simulation : fonctions pures et déterministes, sans E/S.

Entrée : une baseline (lignes réelles d'une année, produite par transform.baseline) et des
hypothèses. Sortie : séries annuelles où l'année de base est marquée ``reel`` et les suivantes
``projection``.

Règles (reprises à l'identique dans web/js/engine.js, vérifiées par tests/fixtures/golden.json) :

* niveau tendanciel d'une ligne : N_t = N_{t-1} x (1 + indexation + croissance_supplementaire)
    fiscal    = (1 + inflation) x (1 + croissance_volume x elasticite_fiscale) - 1
    inflation = inflation ; personnel = inflation + gvt
    dotations = indexation_dotations ; constant = 0
* montant projeté : N_t x (1 + choc), le choc étant une variation de niveau permanente ;
* charges d'intérêts : montant de base x (1 + choc) + taux_marginal x (dette_{t-1} - dette_0)
  (la dette additionnelle coûte le taux marginal, la dette remboursée l'économise) ;
* solde = recettes - dépenses (hors emprunts et remboursements) ;
* dette_t = dette_{t-1} - solde_t (le besoin de financement est couvert par l'emprunt,
  fonds de roulement constant).
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

LEVIER_MIN, LEVIER_MAX = -0.9, 2.0


class Hypotheses(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    horizon: int = Field(5, ge=1, le=15, description="Années projetées après l'année de base")
    inflation: float = Field(0.02, ge=-0.05, le=0.15)
    croissance_volume: float = Field(0.01, ge=-0.10, le=0.10)
    elasticite_fiscale: float = Field(1.0, ge=0, le=3)
    gvt: float = Field(0.01, ge=-0.05, le=0.10, description="Glissement vieillesse-technicité")
    indexation_dotations: float = Field(0.0, ge=-0.10, le=0.10)
    taux_marginal: float = Field(0.03, ge=0, le=0.20, description="Taux de la dette nouvelle")
    encours_dette_initial: float | None = Field(
        None, ge=0, description="Surcharge de l'encours de départ (ex. dette de l'État)"
    )
    chocs: dict[str, float] = {}
    croissance_supplementaire: dict[str, float] = {}

    @field_validator("chocs", "croissance_supplementaire")
    @classmethod
    def _bornes(cls, v: dict[str, float]) -> dict[str, float]:
        for code, x in v.items():
            if not LEVIER_MIN <= x <= LEVIER_MAX:
                raise ValueError(f"levier {code}={x} hors de [{LEVIER_MIN}, {LEVIER_MAX}]")
        return v

    def reference(self) -> Hypotheses:
        """Hypothèses par défaut, même horizon et même encours : le « avant » des comparaisons."""
        return Hypotheses(horizon=self.horizon, encours_dette_initial=self.encours_dette_initial)


def taux_indexation(indexation: str, h: Hypotheses) -> float:
    if indexation == "fiscal":
        return (1 + h.inflation) * (1 + h.croissance_volume * h.elasticite_fiscale) - 1
    if indexation == "inflation":
        return h.inflation
    if indexation == "personnel":
        return h.inflation + h.gvt
    if indexation == "dotations":
        return h.indexation_dotations
    if indexation in ("constant", "dette"):
        return 0.0
    raise ValueError(f"indexation inconnue : {indexation}")


def projeter(baseline: dict[str, Any], annee_base: int, h: Hypotheses) -> dict[str, Any]:
    lignes = baseline["lignes"]
    codes = [lg["code"] for lg in lignes]
    if len(set(codes)) != len(codes):
        raise ValueError("codes de lignes en double dans la baseline")
    inconnus = (set(h.chocs) | set(h.croissance_supplementaire)) - set(codes)

    encours = (
        h.encours_dette_initial
        if h.encours_dette_initial is not None
        else baseline.get("encours_dette")
    )
    dette_connue = encours is not None
    dette0 = float(encours) if dette_connue else 0.0

    series: dict[str, list[float]] = {lg["code"]: [float(lg["montant"])] for lg in lignes}
    niveaux = {lg["code"]: float(lg["montant"]) for lg in lignes}
    recettes, depenses, solde, epargne, dette = [], [], [], [], []

    def totaliser(t: int) -> None:
        rec = dep = rec_f = dep_f = 0.0
        for lg in lignes:
            v = series[lg["code"]][t]
            if lg["sens"] == "recette":
                rec += v
                if lg["section"] == "fonctionnement":
                    rec_f += v
            else:
                dep += v
                if lg["section"] == "fonctionnement":
                    dep_f += v
        recettes.append(rec)
        depenses.append(dep)
        solde.append(rec - dep)
        epargne.append(rec_f - dep_f)

    totaliser(0)
    dette.append(dette0)

    for t in range(1, h.horizon + 1):
        for lg in lignes:
            code = lg["code"]
            choc = h.chocs.get(code, 0.0)
            if lg["indexation"] == "dette":
                v = float(lg["montant"]) * (1 + choc) + h.taux_marginal * (dette[t - 1] - dette0)
            else:
                g = taux_indexation(lg["indexation"], h) + h.croissance_supplementaire.get(
                    code, 0.0
                )
                niveaux[code] = niveaux[code] * (1 + g)
                v = niveaux[code] * (1 + choc)
            series[code].append(v)
        totaliser(t)
        dette.append(dette[t - 1] - solde[t])

    capacite = [
        (d / e if (dette_connue and e > 0) else None) for d, e in zip(dette, epargne, strict=True)
    ]
    return {
        "annees": [annee_base + t for t in range(h.horizon + 1)],
        "nature": ["reel"] + ["projection"] * h.horizon,
        "lignes": series,
        "totaux": {
            "recettes": recettes,
            "depenses": depenses,
            "solde": solde,
            "epargne_brute": epargne,
            "dette": dette,
            "capacite_desendettement": capacite,
        },
        "dette_connue": dette_connue,
        "leviers_ignores": sorted(inconnus),
        "hypotheses": h.model_dump(),
    }


def comparer(baseline: dict[str, Any], annee_base: int, h: Hypotheses) -> dict[str, Any]:
    """Avant (hypothèses de référence) / après (hypothèses du scénario) et écarts."""
    ref = projeter(baseline, annee_base, h.reference())
    sc = projeter(baseline, annee_base, h)
    ecarts = {
        k: [
            (b - a) if (a is not None and b is not None) else None
            for a, b in zip(ref["totaux"][k], sc["totaux"][k], strict=True)
        ]
        for k in ref["totaux"]
    }
    return {"reference": ref, "scenario": sc, "ecarts": ecarts}


def appliquer_preset(preset: dict[str, Any], **surcharges: Any) -> Hypotheses:
    """Hypothèses par défaut <- preset <- surcharges explicites."""
    return Hypotheses.model_validate({**preset.get("hypotheses", {}), **surcharges})
