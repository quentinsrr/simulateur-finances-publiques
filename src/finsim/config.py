"""Chargement et validation de la configuration déclarative (config/*.yml).

Toute erreur de configuration (champ manquant, valeur hors domaine) est signalée au
chargement, avant le premier appel réseau.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

ROOT = Path(__file__).resolve().parents[2]
CONFIG_DIR = ROOT / "config"
WEB_DATA = ROOT / "web" / "data"


def publie(nom: str) -> dict | None:
    """Dernière version publiée de web/data/<nom> (celle du dépôt), ou None : sert à garder
    une partie d'un jeu quand la source la retire ou échoue."""
    import json

    try:
        return json.loads((WEB_DATA / nom).read_text())
    except (OSError, ValueError):
        return None

PerimetreType = Literal["etat", "commune", "epci", "departement", "region", "bloc_communal"]
Indexation = Literal["fiscal", "inflation", "personnel", "dotations", "constant", "dette"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


# --- sources.yml -----------------------------------------------------------------------


class HttpSettings(_Strict):
    timeout_s: float = 60
    max_retries: int = Field(5, ge=0, le=10)
    backoff_base_s: float = Field(1.0, ge=0)
    backoff_max_s: float = Field(30, ge=0)
    min_interval_s: float = Field(0.25, ge=0)
    user_agent: str = "finsim/0.1"


class OfglSource(_Strict):
    base_url: str
    budget_filter: str | None = "Budget principal"
    datasets: dict[Literal["commune", "epci", "departement", "region"], str]


class ChampsBudget(_Strict):
    type: str
    mission: str
    code_mission: str
    programme: str
    libelle_programme: str
    titre: str
    action: str
    libelle_action: str
    categorie: str
    credits: str


class PensionsJeu(_Strict):
    """Recettes du CAS Pensions : contributions de l'État employeur (lignes déclarées)."""

    dataset_id: str
    montant: str
    lignes_civils: list[str]
    lignes_militaires: list[str]


class BudgetEtatJeu(_Strict):
    annee: int
    dataset_id: str
    champs: ChampsBudget
    pensions: PensionsJeu | None = None


class EconomieSource(_Strict):
    base_url: str
    datasets: dict[str, str]
    budget_etat: list[BudgetEtatJeu] = []


class DreesSource(_Strict):
    base_url: str
    datasets: dict[Literal["protection_sociale", "sante"], str]


class TabularResource(_Strict):
    enabled: bool = True
    resource_id: str | None
    format: Literal["csv", "parquet", "csv.gz"] = "csv"
    id_column: str | None = None
    buyer_column: str
    amount_column: str
    date_column: str
    supplier_column: str
    cpv_column: str | None = None
    montant_max: float = 1e9

    @model_validator(mode="after")
    def _id_si_actif(self) -> TabularResource:
        if self.enabled and not self.resource_id:
            raise ValueError("une ressource active (enabled: true) doit avoir un resource_id")
        return self


class TabularSource(_Strict):
    base_url: str
    download_url: str
    page_size: int = Field(50, ge=1, le=200)
    max_rows_api: int = Field(20000, ge=1)
    resources: dict[str, TabularResource]


class InseeSource(_Strict):
    """API SDMX de la Banque de données macroéconomiques (BDM) de l'Insee, sans clé."""

    base_url: str
    series: dict[str, str]  # nom -> idBank


class CarteNiveau(_Strict):
    """Un niveau de collectivités supplémentaire sur la carte (régions)."""

    contours_url: str
    dataset_id: str
    agregats: list[str]


class CarteVilles(_Strict):
    """Grandes villes (communes, sans contours) : tableau de la dette sous la carte."""

    dataset_id: str
    agregats: list[str]
    population_min: int = 100_000


class CarteSource(_Strict):
    """Carte des départements (et des régions) : contours Etalab + agrégats consolidés de l'OFGL."""

    contours_url: str
    dataset_id: str
    annees: int = Field(3, ge=1, le=10)  # nombre d'exercices récents exportés
    agregats: list[str]
    regions: CarteNiveau | None = None
    villes: CarteVilles | None = None


class GeoSource(_Strict):
    base_url: str


class EurostatSource(_Strict):
    base_url: str
    geo: str = "FR"
    depuis: int = Field(2010, ge=1995)
    secteurs: list[str]
    postes_secteurs: list[str] = ["TR", "TE", "B9"]
    postes_comptes: list[str]
    postes_impots: list[str] = []
    europe: list[str] = []


class ImpotsSource(_Strict):
    """Index des impôts : tableau Insee 3.217, taxes affectées et dépenses fiscales du PLF."""

    insee_xlsx: str
    base_url: str
    taxes_affectees: str
    taxes_affectees_annee: int
    references_xlsx: str | None = None
    depenses_fiscales: str
    depenses_fiscales_annee: int
    depenses_fiscales_note: str | None = None


class CroisementsSource(_Strict):
    drees_base_url: str
    drees_isd: str
    cnaf_base_url: str
    cnaf_ben_dep: str


class PensionsSource(_Strict):
    base_url: str
    distribution: str


class FonctionPubliqueSource(_Strict):
    bdm_url: str
    bdm_flux: list[str]
    melodi_url: str
    salaires_series: str
    salaires_metiers: str


class TransfertsSource(_Strict):
    dataset_bop: str = "bop_rem6"
    ocde_apd_url: str
    depuis: int = Field(2013, ge=1995)


class Estimation(_Strict):
    """Une estimation sourcée (config/estimations_programmes.yml). Signe : + améliore le solde."""

    candidat: str
    objet: Literal["solde", "mesure"]
    mesure: str
    montant: float | None = None
    min: float | None = None
    max: float | None = None
    horizon: str | None = None
    auteur: str
    auteur_type: Literal["candidat", "institut", "expert", "suivi_independant", "presse"]
    url: str = Field(pattern=r"^https://")
    date: str = Field(pattern=r"^\d{4}(-\d{2}(-\d{2})?)?$")
    verifie: bool
    note: str | None = None

    @model_validator(mode="after")
    def _une_valeur(self) -> Estimation:
        if self.montant is None and self.min is None and self.max is None:
            raise ValueError(f"{self.candidat} / {self.mesure} : ni montant ni fourchette")
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError(f"{self.candidat} / {self.mesure} : min > max")
        return self


class EstimationsConfig(_Strict):
    releve: str
    estimations: list[Estimation]


def load_estimations(path: Path | None = None) -> EstimationsConfig:
    return EstimationsConfig.model_validate(
        _read_yaml(path or CONFIG_DIR / "estimations_programmes.yml"))


class CollectivitesSource(_Strict):
    dataset_communes: str = "ofgl-base-communes-consolidee"
    dataset_epci: str = "ofgl-base-gfp-consolidee"
    agregats: list[str]
    ecart_annees: int = Field(5, ge=1, le=10)  # année de comparaison : dernière - ecart_annees


class FiscaliteLocaleSource(_Strict):
    dataset_entreprises: str = "fiscalite-locale-des-entreprises"
    dataset_particuliers: str = "fiscalite-locale-des-particuliers"


class ExecutionSource(_Strict):
    dataset_balance: str = "balances_des_comptes_etat"
    dataset_performance: str = (
        "performance-execution-et-atteinte-de-la-cible-du-budget-de-l-etat-jusqu-au-niveau-"
        "sous-indicateur")
    premiere_annee: int = 2016


class IrcomSource(_Strict):
    dataset: str = "limpot-sur-le-revenu-par-collectivite-territoriale-ircom"
    ecart_annees: int = 3


class BaremesSource(_Strict):
    base_url: str = ("https://raw.githubusercontent.com/openfisca/openfisca-france/master/"
                     "openfisca_france/parameters")
    ir: str = "impot_revenu/bareme_ir_depuis_1945/bareme.yaml"
    taux: dict[str, tuple[str, str]] = {}  # code -> (libellé, chemin du YAML)


class WebstatSerie(_Strict):
    serie: str
    libelle: str
    unite: Literal["PCT", "EUR"] = "PCT"


class WebstatSource(_Strict):
    base_url: str = "https://webstat.banque-france.fr/api/explore/v2.1"
    series: list[WebstatSerie] = []


class ProgrammesSource(_Strict):
    index_url: str = "https://chiffrage2027.fr/donnees/index.json"


class OperateursSource(_Strict):
    base_url: str = "https://data.economie.gouv.fr/api/explore/v2.1"
    plf: int = Field(ge=2025)  # millésime du jaune ; budgets initiaux de l'année plf - 1
    dataset_cr: str = "plf-{plf}-operateurs-budgets-initiaux-compte-resultat"
    dataset_emplois: str = "plf-{plf}-operateurs-emplois-des-operateurs"


class BudgetUeSource(_Strict):
    page_url: str
    xlsx_url: str


class DetteDetenteursSource(_Strict):
    dataset: str = "gov_10dd_ggd"
    pays: list[str]
    depuis: int = Field(2000, ge=1995)


class Sources(_Strict):
    ofgl: OfglSource
    economie: EconomieSource
    tabular: TabularSource
    geo: GeoSource
    eurostat: EurostatSource
    drees: DreesSource
    insee: InseeSource | None = None
    carte: CarteSource | None = None
    impots: ImpotsSource | None = None
    croisements: CroisementsSource | None = None
    pensions: PensionsSource | None = None
    fonction_publique: FonctionPubliqueSource | None = None
    transferts: TransfertsSource | None = None
    budget_ue: BudgetUeSource | None = None
    dette_detenteurs: DetteDetenteursSource | None = None
    operateurs: OperateursSource | None = None
    programmes: ProgrammesSource | None = None
    collectivites: CollectivitesSource | None = None
    fiscalite_locale: FiscaliteLocaleSource | None = None
    execution: ExecutionSource | None = None
    webstat: WebstatSource | None = None
    ircom: IrcomSource | None = None
    baremes: BaremesSource | None = None


class SourcesConfig(_Strict):
    http: HttpSettings = HttpSettings()
    sources: Sources


# --- perimetres.yml --------------------------------------------------------------------


class PerimetreConfig(_Strict):
    type: PerimetreType
    code: str = Field(pattern=r"^[0-9A-Z]{2,14}$")  # filtre aussi toute injection ODSQL

    @property
    def id(self) -> str:
        return f"{self.type}-{self.code}"


class PerimetresConfig(_Strict):
    annees: list[int] = Field(min_length=1)
    perimetres: list[PerimetreConfig] = Field(min_length=1)


# --- mapping.yml -----------------------------------------------------------------------


class Residuel(_Strict):
    total: list[str]
    moins: list[str]


class LigneMapping(_Strict):
    code: str
    libelle: str
    sens: Literal["recette", "depense"]
    section: Literal["fonctionnement", "investissement"]
    indexation: Indexation
    agregats: list[str] = []
    residuel: Residuel | None = None

    @model_validator(mode="after")
    def _une_regle(self) -> LigneMapping:
        if bool(self.agregats) == bool(self.residuel):
            raise ValueError(f"ligne {self.code} : indiquer soit agregats, soit residuel")
        return self


class FamilleMapping(_Strict):
    dette: list[str] = []
    controle_solde: str | None = None
    lignes: list[LigneMapping]


class MappingConfig(_Strict):
    collectivite: FamilleMapping
    etat: FamilleMapping


# --- chargement ------------------------------------------------------------------------


def _read_yaml(path: Path) -> Any:
    with path.open(encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def load_sources(path: Path | None = None) -> SourcesConfig:
    return SourcesConfig.model_validate(_read_yaml(path or CONFIG_DIR / "sources.yml"))


def load_perimetres(path: Path | None = None) -> PerimetresConfig:
    return PerimetresConfig.model_validate(_read_yaml(path or CONFIG_DIR / "perimetres.yml"))


def load_mapping(path: Path | None = None) -> MappingConfig:
    return MappingConfig.model_validate(_read_yaml(path or CONFIG_DIR / "mapping.yml"))


class HorsPO(_Strict):
    """Prélèvement imposé par la loi mais hors prélèvements obligatoires (liste tenue à la main)."""

    nom: str
    nature: Literal["quasi_prelevement", "redevance", "sanction"]
    montant: float = Field(gt=0)  # euros
    annee: int = Field(ge=2000)
    collecteur: str
    definition: str
    source: str
    url: str = Field(pattern=r"^https://")
    fiabilite: Literal["officielle", "organisme", "estimation"]


class HorsPOConfig(_Strict):
    prelevements: list[HorsPO] = Field(min_length=1)


def load_hors_po(path: Path | None = None) -> HorsPOConfig:
    return HorsPOConfig.model_validate(_read_yaml(path or CONFIG_DIR / "hors_po.yml"))


class SourceEpargne(_Strict):
    lib: str
    url: str = Field(pattern=r"^https://")


class TauxDate(_Strict):
    depuis: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    taux: float = Field(ge=0, le=25)
    verifie: bool = True
    sources: list[str] = []


class Livret(_Strict):
    lib: str
    plafond: int = Field(gt=0)
    plafond_note: str
    fiscalite: str
    niches: list[str]
    sources: list[str] = Field(min_length=1)
    taux: list[TauxDate] = Field(min_length=1)


class Pel(_Strict):
    lib: str
    plafond: int = Field(gt=0)
    fiscalite: str
    niches: list[str]
    sources: list[str] = Field(min_length=1)
    generations: list[TauxDate] = Field(min_length=1)


class FlatTax(_Strict):
    depuis: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    ir: float
    ps: float
    sources: list[str] = Field(min_length=1)


class PostePortefeuille(_Strict):
    lib: str
    encours: float = Field(ge=0)
    encours_prec: float = Field(ge=0)
    groupe: Literal["reglemente", "taux", "actions", "autres"]


class Portefeuille(_Strict):
    annee: int
    source: str
    postes: list[PostePortefeuille] = Field(min_length=1)
    total: float
    note: str


class InflationSource(_Strict):
    dataset: str
    depuis: int = Field(ge=1996)


class EpargneConfig(_Strict):
    """Taux réglementés, fiscalité des revenus du capital, encours (config/epargne.yml)."""

    sources: dict[str, SourceEpargne]
    livrets: dict[str, Livret]
    pel: Pel
    prelevements_sociaux: list[TauxDate] = Field(min_length=1)
    flat_tax: list[FlatTax] = Field(min_length=1)
    flat_tax_note: str
    exceptions_2026: list[str]
    portefeuille: Portefeuille
    niches_autres: dict[str, str]
    inflation: InflationSource

    @model_validator(mode="after")
    def _coherence(self) -> EpargneConfig:
        cites = [s for lv in self.livrets.values() for s in lv.sources] + self.pel.sources
        cites += [s for t in self.prelevements_sociaux for s in t.sources]
        cites += [s for f in self.flat_tax for s in f.sources] + [self.portefeuille.source]
        if inconnues := sorted(set(cites) - set(self.sources)):
            raise ValueError(f"sources inconnues : {inconnues}")
        series = [lv.taux for lv in self.livrets.values()]
        series += [self.pel.generations, self.prelevements_sociaux]
        for serie in series:
            dates = [t.depuis for t in serie]
            if dates != sorted(dates) or len(set(dates)) != len(dates):
                raise ValueError(f"dates non croissantes : {dates}")
        somme = sum(p.encours for p in self.portefeuille.postes)
        if abs(somme - self.portefeuille.total) > 1:
            raise ValueError(f"portefeuille : somme {somme:.1f} != total {self.portefeuille.total}")
        return self


def load_epargne(path: Path | None = None) -> EpargneConfig:
    return EpargneConfig.model_validate(_read_yaml(path or CONFIG_DIR / "epargne.yml"))


class RequeteSdmx(_Strict):
    nom: str
    flux: str
    cle: str
    depuis: int | None = None


class InflationConfig(_Strict):
    """Requêtes SDMX de l'Insee sur les prix à la consommation (config/inflation.yml)."""

    base_url: str = Field(pattern=r"^https://")
    depuis: int = Field(ge=1990)
    requetes: list[RequeteSdmx] = Field(min_length=1)
    menages: dict[str, str]
    regroupements: dict[str, str]
    prix_libelles: dict[str, tuple[str, str]] = {}


def load_inflation(path: Path | None = None) -> InflationConfig:
    return InflationConfig.model_validate(_read_yaml(path or CONFIG_DIR / "inflation.yml"))


class SerieId(_Strict):
    id: str = Field(min_length=1)
    lib: str = Field(min_length=1)


class JeuMenages(_Strict):
    insee: dict[str, SerieId] = {}
    bce: dict[str, SerieId] = {}


class MenagesConfig(_Strict):
    """Séries Insee et BCE des pages logement et salaires (config/menages.yml)."""

    insee_url: str = Field(pattern=r"^https://")
    bce_url: str = Field(pattern=r"^https://")
    depuis: int = Field(ge=1990)
    jeux: dict[str, JeuMenages] = Field(min_length=1)


class EditionLoyers(_Strict):
    annee: int = Field(ge=2015)
    appartement: str = Field(pattern=r"^https://")
    maison: str = Field(pattern=r"^https://")


class LoyersConfig(_Strict):
    """Éditions de la Carte des loyers (config/loyers.yml)."""

    editions: list[EditionLoyers] = Field(min_length=1)

    @model_validator(mode="after")
    def _ordre(self) -> LoyersConfig:
        ans = [e.annee for e in self.editions]
        if ans != sorted(set(ans)):
            raise ValueError("éditions non triées ou en double")
        return self


def load_loyers(path: Path | None = None) -> LoyersConfig:
    return LoyersConfig.model_validate(_read_yaml(path or CONFIG_DIR / "loyers.yml"))


def load_menages(path: Path | None = None) -> MenagesConfig:
    return MenagesConfig.model_validate(_read_yaml(path or CONFIG_DIR / "menages.yml"))


def load_presets(path: Path | None = None) -> dict[str, dict[str, Any]]:
    """Les presets sont validés par le moteur (Hypotheses) au moment de leur application."""
    return _read_yaml(path or CONFIG_DIR / "presets.yml")["presets"]
