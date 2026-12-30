"""Chiffrage des programmes 2027 et règles économiques communes (docs/methode-chiffrage.md).

Même méthode pour chaque ligne de chaque candidat, en trois étages :
1. effet statique : fiche de config/chiffrage.yml (assiette officielle × changement), sinon
   montant annoncé par le candidat corrigé par la règle d'incertitude commune ;
2. réactions des comportements : part conservée selon la famille de la mesure ;
3. effet sur l'activité : net = X × (1 − s × m) (multiplicateur m, semi-élasticité du solde s).
Une mesure à l'obstacle juridique établi compte 0 au centre. Signe : + améliore le solde (Md€,
2032). L'inventaire (libellés, montants annoncés) vient du relevé chiffrage2027.fr ; aucune
valeur calculée par ce relevé n'est utilisée.
"""

from __future__ import annotations

import itertools
import math
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

RACINE = Path(__file__).resolve().parents[2] / "config"
CONFIG = RACINE / "chiffrage.yml"
REGLES = RACINE / "regles_economiques.yml"
Triplet = tuple[float, float, float]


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
    famille: str | None = None
    plafond_annonce: bool = False
    termes: list[list[Facteur]] = Field(min_length=1)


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
    fiches: list[Fiche]

    @model_validator(mode="after")
    def _uniques(self) -> Config:
        vues: set[str] = set()
        for f in self.fiches:
            for m in f.mesures:
                if m in vues:
                    raise ValueError(f"ligne {m} dans deux fiches")
                vues.add(m)
        return self


class Famille(_Strict):
    libelle: str
    conserve: tuple[float, float]
    multiplicateur: tuple[float, float]
    source_comportement: str
    source_multiplicateur: str
    verifie: bool = True


class Borne(_Strict):
    min: float
    max: float
    libelle: str
    source: str
    verifie: bool = True


class Risque(_Strict):
    motif: list[str]
    raison: str
    source: str


class Regles(_Strict):
    semi_elasticite_solde: Borne
    familles: dict[str, Famille]
    classement: dict[str, list[str]]
    classement_prelevements: dict[str, list[str]] = {}
    incertitude: dict[str, dict[str, Triplet]]
    risques_juridiques: list[Risque]

    @model_validator(mode="after")
    def _coherent(self) -> Regles:
        inconnues = set(self.classement) - set(self.familles)
        if inconnues:
            raise ValueError(f"classement vers des familles inconnues : {inconnues}")
        return self


def load(path: Path = CONFIG) -> Config:
    return Config.model_validate(yaml.safe_load(path.read_text()))


def load_regles(path: Path = REGLES) -> Regles:
    return Regles.model_validate(yaml.safe_load(path.read_text()))


def valeur_fiche(f: Fiche) -> Triplet:
    """(bas, centre, haut) en valeur absolue, Md€."""
    bas = sum(math.prod(x.min for x in t) for t in f.termes)
    haut = sum(math.prod(x.max for x in t) for t in f.termes)
    centre = sum(math.prod((x.min + x.max) / 2 for x in t) for t in f.termes)
    return bas, centre, haut


def classer(texte: str, ameliore: bool, regles: Regles) -> str:
    t = texte.lower()
    for famille, motifs in regles.classement.items():
        if any(m in t for m in motifs):
            return famille
    return "non_affecte" if ameliore else "fonctionnement"


def risque(texte: str, regles: Regles) -> Risque | None:
    t = texte.lower()
    return next((r for r in regles.risques_juridiques if any(m in t for m in r.motif)), None)


def _etages(statique: Triplet, fam: Famille, s: Borne) -> dict[str, Triplet]:
    """Statique -> après comportements -> net de l'effet sur l'activité (bornes par coins)."""
    def bornes(f, *intervalles: tuple[float, float]) -> Triplet:
        coins = [f(*c) for c in itertools.product(*intervalles)]
        milieu = f(*[(a + b) / 2 for a, b in intervalles])
        return min(coins), milieu, max(coins)

    xb, xc, xh = statique
    comp = bornes(lambda x, k: x * k, (xb, xh), fam.conserve)
    comp = (comp[0], xc * sum(fam.conserve) / 2, comp[2])
    net = bornes(lambda x, k, m, e: x * k * (1 - e * m), (xb, xh), fam.conserve,
                 fam.multiplicateur, (s.min, s.max))
    c_m, c_e = sum(fam.multiplicateur) / 2, (s.min + s.max) / 2
    net = (net[0], comp[1] * (1 - c_e * c_m), net[2])
    return {"statique": statique, "comportements": comp, "net": net}


def chiffrer_ligne(ligne: dict[str, Any], regles: Regles,
                   fiches: dict[str, Fiche]) -> dict[str, Any] | None:
    annonce = ligne.get("annonce")
    texte = f"{ligne.get('type') or ''} {ligne['libelle']}"
    f = fiches.get(ligne["id"])
    if f is not None:
        b, c, h = valeur_fiche(f)
        if f.plafond_annonce and annonce is not None:
            b, c, h = (min(x, abs(annonce)) for x in (b, c, h))
        ameliore = f.sens == "ameliore"
        statique = (b, c, h) if ameliore else (-h, -c, -b)
        famille = f.famille or classer(texte, ameliore, regles)
        methode = f"fiche:{f.id}"
    else:
        if annonce is None:
            return None
        ameliore = annonce > 0
        famille = classer(texte, ameliore, regles)
        regle = ("sans_mesure_precise" if famille == "non_affecte" else "economie_annoncee"
                 ) if ameliore else "cout_annonce"
        fb, fc, fh = regles.incertitude[regle]["ameliore" if ameliore else "degrade"]
        a = abs(annonce)
        statique = (a * fb, a * fc, a * fh) if ameliore else (-a * fh, -a * fc, -a * fb)
        methode = f"regle:{regle}"
    et = _etages(statique, regles.familles[famille], regles.semi_elasticite_solde)
    r = risque(texte, regles)
    if r is not None:  # obstacle juridique : rien au centre
        et = {k: (min(v[0], 0.0), 0.0, max(v[2], 0.0)) for k, v in et.items()}
    out: dict[str, Any] = {"famille": famille, "methode": methode,
                           "risque": r.raison if r else None}
    for k, v in et.items():
        out[k] = [round(x, 2) for x in v]
    return out


# Poste des comptes publics (Eurostat : fonctions GF de la dépense, codes D des prélèvements)
# touché par une ligne : famille de la mesure d'abord, thème ensuite, mots du libellé en dernier.
RECETTES_FAMILLES = {"impots_menages", "impots_entreprises", "impots_capital", "cotisations",
                     "tva_accises"}
RECETTE_THEME = {"fiscalité des ménages": "D51A", "fiscalité des entreprises": "D51B",
                 "fiscalité du patrimoine": "D59", "fiscalité": "D51A",
                 "fiscalité de l'énergie": "D214", "cotisations et CSG": "D61"}
DEPENSE_THEME = {"retraites": "GF10", "prestations sociales et famille": "GF10",
                 "assurance chômage et travail": "GF10", "immigration": "GF10", "santé": "GF07",
                 "éducation, recherche et jeunesse": "GF09", "justice et sécurité": "GF03",
                 "écologie et transports": "GF05", "logement et énergie": "GF06",
                 "investissement et industrie": "GF04", "fiscalité des entreprises": "GF04",
                 "fiscalité de l'énergie": "GF04"}


MOTS_POSTES = [
    (("défense", "armée", "militaire", "porte-avions", "frégate", "drone"), "GF02"),
    (("enseignant", "professeur", "école", "université"), "GF09"),
    (("soignant", "hôpital", "hospital", "médecin"), "GF07"),
    (("police", "gendarm", "prison", "justice"), "GF03"),
]


def poste(famille: str | None, theme: str, libelle: str) -> str:
    lib = libelle.lower()
    recette = famille in RECETTES_FAMILLES or (famille == "non_affecte" and theme in RECETTE_THEME)
    if recette:
        if "tva" in lib:
            return "D211"
        if "csg" in lib or "crds" in lib:
            return "D51A"
        if famille == "cotisations" or "cotisation" in lib:
            return "D61"
        if famille == "tva_accises":
            return "D214"
        if famille == "impots_capital":
            return "D91" if any(m in lib for m in ("succession", "donation", "hérit")) else "D59"
        if famille == "impots_entreprises" or theme == "fiscalité des entreprises":
            return "D29" if any(m in lib for m in ("production", "cvae", "c3s", "foncière")) \
                else "D51B"
        if famille == "impots_menages":
            return "D51A"
        return RECETTE_THEME.get(theme, "D51A")
    for mots, code in MOTS_POSTES:
        if any(m in lib for m in mots):
            return code
    if any(m in lib for m in ("culture", "sport", "audiovisuel")):
        return "GF08"
    if any(m in lib for m in ("transport", "ferroviaire", "autoroute")):
        return "GF04"
    return DEPENSE_THEME.get(theme, "GF01")


def chiffrer_programmes(programmes: dict[str, Any], cfg: Config | None = None,
                        regles: Regles | None = None) -> dict[str, Any]:
    cfg, regles = cfg or load(), regles or load_regles()
    fiches = {m: f for f in cfg.fiches for m in f.mesures}
    vues: set[str] = set()
    out = []
    for c in programmes.get("candidats", []):
        lignes: list[dict[str, Any]] = []
        sans_montant = []
        tot = {k: [0.0, 0.0, 0.0] for k in ("statique", "comportements", "net")}
        couvert = total_abs = annonce_tot = 0.0
        for ligne in c.get("lignes", []):
            r = chiffrer_ligne(ligne, regles, fiches)
            if r is None:
                sans_montant.append({"id": ligne["id"], "libelle": ligne["libelle"]})
                continue
            for k in tot:
                tot[k] = [a + b for a, b in zip(tot[k], r[k], strict=True)]
            poids = max(abs(ligne.get("annonce") or 0), abs(r["statique"][1]))
            total_abs += poids
            annonce_tot += ligne.get("annonce") or 0
            if r["methode"].startswith("fiche:"):
                couvert += poids
                vues.add(ligne["id"])
            lignes.append({"id": ligne["id"], "libelle": ligne["libelle"],
                           "theme": ligne.get("theme") or "autre",
                           "poste": poste(r["famille"], ligne.get("theme") or "autre",
                                          ligne["libelle"]),
                           "annonce": ligne.get("annonce"), **r})
        if not lignes and not sans_montant:
            continue
        lignes.sort(key=lambda x: -abs(x["statique"][1]))
        out.append({"id": c["id"], "nom": c["nom"], "annonce": round(annonce_tot, 1),
                    **{k: [round(x, 1) for x in v] for k, v in tot.items()},
                    "part_rechiffree": round(couvert / total_abs, 3) if total_abs else 0.0,
                    "lignes": lignes, "non_chiffrees": sans_montant})
    return {
        "methode": "Même calcul pour chaque ligne : effet statique (assiette officielle ou montant "
                   "annoncé corrigé), puis réactions des comportements, puis effet sur l'activité "
                   "(docs/methode-chiffrage.md)",
        "unite": "Md€ par an en 2032 ; + améliore le solde public ; [bas, centre, haut]",
        "fiches": [{**f.model_dump(), "valeur": [round(x, 2) for x in valeur_fiche(f)]}
                   for f in cfg.fiches],
        "fiches_sans_ligne": sorted({m for f in cfg.fiches for m in f.mesures} - vues),
        "candidats": out,
    }


def exporter_regles(regles: Regles | None = None) -> dict[str, Any]:
    """Les règles communes, publiées pour les pages (prélèvements, dépenses, méthode)."""
    regles = regles or load_regles()
    return {"regles_economiques.json": {
        "semi_elasticite_solde": regles.semi_elasticite_solde.model_dump(),
        "familles": {k: f.model_dump() for k, f in regles.familles.items()},
        "classement": regles.classement,
        "classement_prelevements": regles.classement_prelevements,
        "incertitude": regles.incertitude,
        "risques_juridiques": [r.model_dump() for r in regles.risques_juridiques],
    }}
