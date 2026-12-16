"""Notre chiffrage des programmes 2027 (méthode : docs/methode-chiffrage.md).

chiffrage2027.fr ne fournit que l'inventaire des lignes (libellé, sens, règle, montant annoncé
par le candidat). Chaque grosse ligne est rechiffrée par une fiche de config/chiffrage.yml :
somme de termes, produit de facteurs bornés (bas, haut). Les autres lignes suivent une règle
par catégorie appliquée au montant annoncé. Signe : + améliore le solde public (Md€, 2032).
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

CONFIG = Path(__file__).resolve().parents[2] / "config" / "chiffrage.yml"


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Facteur(_Strict):
    nom: str
    min: float = Field(ge=0)
    max: float = Field(ge=0)
    source: str
    verifie: bool = True

    @model_validator(mode="after")
    def _ordre(self) -> Facteur:
        if self.min > self.max:
            raise ValueError(f"{self.nom} : min > max")
        return self


class Fiche(_Strict):
    id: str
    libelle: str
    mesures: list[str] = Field(min_length=1)
    sens: Literal["ameliore", "degrade"]
    plafond_annonce: bool = False
    termes: list[list[Facteur]] = Field(min_length=1)


class Regle(_Strict):
    regles_source: list[str]
    ameliore: tuple[float, float, float]
    degrade: tuple[float, float, float]


class Assiette(_Strict):
    libelle: str
    valeur: float | None = None
    min: float | None = None
    max: float | None = None
    annee: int
    source: str
    donnee: list[str | float] | None = None
    verifie: bool = True


class Config(_Strict):
    assiettes: dict[str, Assiette]
    regles: dict[str, Regle]
    fiches: list[Fiche]

    @model_validator(mode="after")
    def _uniques(self) -> Config:
        vues: set[str] = set()
        for f in self.fiches:
            for m in f.mesures:
                if m in vues:
                    raise ValueError(f"ligne {m} dans deux fiches")
                vues.add(m)
        regles = [r for g in self.regles.values() for r in g.regles_source]
        if len(regles) != len(set(regles)):
            raise ValueError("une règle source est classée deux fois")
        return self


def load(path: Path = CONFIG) -> Config:
    return Config.model_validate(yaml.safe_load(path.read_text()))


def valeur_fiche(f: Fiche) -> tuple[float, float, float]:
    """(bas, centre, haut) en valeur absolue, Md€."""
    bas = sum(math.prod(x.min for x in t) for t in f.termes)
    haut = sum(math.prod(x.max for x in t) for t in f.termes)
    centre = sum(math.prod((x.min + x.max) / 2 for x in t) for t in f.termes)
    return bas, centre, haut


def _signer(sens: str, bas: float, centre: float, haut: float) -> tuple[float, float, float]:
    """Absolu -> signé, rangé du plus défavorable au plus favorable au solde."""
    return (bas, centre, haut) if sens == "ameliore" else (-haut, -centre, -bas)


def chiffrer_ligne(ligne: dict[str, Any], cfg: Config,
                   fiches: dict[str, Fiche]) -> dict[str, Any] | None:
    """Une ligne de l'inventaire -> {bas, centre, haut, methode} signés ; None si hors calcul."""
    annonce = ligne.get("annonce")
    f = fiches.get(ligne["id"])
    if f is not None:
        bas, centre, haut = valeur_fiche(f)
        if f.plafond_annonce and annonce is not None:
            cap = abs(annonce)
            bas, centre, haut = min(bas, cap), min(centre, cap), min(haut, cap)
        v = _signer(f.sens, bas, centre, haut)
        methode = f"fiche:{f.id}"
    else:
        if annonce is None:
            return None
        groupe = next((k for k, r in cfg.regles.items()
                       if ligne.get("regle") in r.regles_source), "non_verifiee")
        r = cfg.regles[groupe]
        sens = "ameliore" if annonce > 0 else "degrade"
        fb, fc, fh = r.ameliore if sens == "ameliore" else r.degrade
        a = abs(annonce)
        v = _signer(sens, a * fb, a * fc, a * fh)
        methode = f"regle:{groupe}"
    if ligne.get("fragile"):  # juridiquement fragile : rien au centre
        v = (min(v[0], 0.0), 0.0, max(v[2], 0.0))
        methode += "+fragile"
    return {"bas": round(v[0], 2), "centre": round(v[1], 2), "haut": round(v[2], 2),
            "methode": methode}


def chiffrer_programmes(programmes: dict[str, Any], cfg: Config | None = None) -> dict[str, Any]:
    cfg = cfg or load()
    fiches = {m: f for f in cfg.fiches for m in f.mesures}
    vues: set[str] = set()
    out = []
    for c in programmes.get("candidats", []):
        lignes, tot = [], {"bas": 0.0, "centre": 0.0, "haut": 0.0}
        couvert = total_abs = 0.0
        annonce_tot = 0.0
        sans_montant = []
        for ligne in c.get("lignes", []):
            r = chiffrer_ligne(ligne, cfg, fiches)
            if r is None:  # ni montant du candidat, ni fiche : hors total, listée à part
                if ligne.get("regle") not in cfg.regles["nulle"].regles_source:
                    sans_montant.append({"id": ligne["id"], "libelle": ligne["libelle"],
                                         "sens": ligne.get("sens")})
                continue
            for k in tot:
                tot[k] += r[k]
            a = abs(ligne.get("annonce") or 0)
            total_abs += a
            annonce_tot += ligne.get("annonce") or 0
            if r["methode"].startswith("fiche:"):
                couvert += max(a, abs(r["centre"]))
                vues.add(ligne["id"])
            lignes.append({"id": ligne["id"], "libelle": ligne["libelle"],
                           "annonce": ligne.get("annonce"), **r})
        total_abs += sum(abs(x["centre"]) for x in lignes
                         if x["annonce"] is None)  # lignes chiffrées par nous seuls
        lignes.sort(key=lambda x: -abs(x["annonce"] or 0))
        if not lignes and not sans_montant:
            continue
        out.append({"id": c["id"], "nom": c["nom"],
                    "annonce": round(annonce_tot, 1),
                    "chiffrage2027": c.get("solde_verifie"),
                    **{k: round(v, 1) for k, v in tot.items()},
                    "part_rechiffree": round(couvert / total_abs, 3) if total_abs else 0.0,
                    "lignes": lignes, "non_chiffrees": sans_montant})
    inconnues = sorted(set(fiches) - vues)
    return {
        "methode": "Notre chiffrage : grosses lignes recalculées sur des assiettes officielles, "
                   "autres lignes par règle appliquée au montant annoncé "
                   "(docs/methode-chiffrage.md)",
        "unite": "Md€ par an en 2032 ; + améliore le solde public",
        "regles": {k: r.model_dump() for k, r in cfg.regles.items()},
        "fiches": [{**f.model_dump(), "valeur": [round(x, 2) for x in valeur_fiche(f)]}
                   for f in cfg.fiches],
        "assiettes": {k: a.model_dump(exclude={"donnee"}) for k, a in cfg.assiettes.items()},
        "fiches_sans_ligne": inconnues,
        "candidats": out,
    }
