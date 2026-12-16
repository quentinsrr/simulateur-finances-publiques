"""Budget de l'Union européenne par État membre, et détenteurs de la dette publique.

- Commission européenne (DG Budget), « EU spending and revenue » : un classeur xlsx, une feuille
  par année depuis 2000. Pour chaque État membre : dépenses de l'UE dans le pays par rubrique du
  cadre financier pluriannuel, dépenses NextGenerationEU (plan de relance, financé par emprunt
  commun) et ressources versées (droits de douane, ressource TVA, ressource RNB, plastique,
  corrections). Millions d'euros. Le lien du fichier change à chaque mise à jour : il est relu sur
  la page de la Commission, le lien de la configuration servant de repli.
- Eurostat ``gov_10dd_ggd`` : dette brute consolidée des administrations publiques par secteur
  détenteur (non-résidents, banque centrale, banques, assureurs et fonds, ménages…).
"""

from __future__ import annotations

import re
from collections import defaultdict
from typing import TYPE_CHECKING, Any
from urllib.parse import urljoin

from finsim.connectors.eurostat import EurostatConnector
from finsim.impots import feuilles_xlsx, lire_xlsx
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

PAYS_UE = ["BE", "BG", "CZ", "DK", "DE", "EE", "IE", "EL", "ES", "FR", "HR", "IT", "CY", "LV",
           "LT", "LU", "HU", "MT", "NL", "AT", "PL", "PT", "RO", "SI", "SK", "FI", "SE", "UK"]

# Lignes de ressources reprises (début du libellé, sans la casse) -> poste
RESSOURCES = [
    ("traditional own resources", "droits"),  # anciennes feuilles : douane et cotisations sucre
    ("customs duties", "droits"),
    ("sugar levies", "sucre"),
    ("own resources based on vat", "tva"),
    ("vat-based own resource", "tva"),
    ("own resources based on gni", "rnb"),
    ("gni-based own resource", "rnb"),
    ("gnp-based own resource", "rnb"),
    ("gross reduction", "reduction"),
    ("lump sum reduction", "reduction"),
    ("own resources based on plastic", "plastique"),
    ("uk correction", "correction_uk"),
    ("total own resources", "total_ressources"),
    ("total balances and adjustments", "ajustements"),
    ("gross national income", "rnb_pays"),
]


def _nombre(v: Any) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def parse_budget(contenu: bytes) -> list[dict[str, Any]]:
    """Toutes les feuilles annuelles : une ligne par (année, pays, bloc, poste)."""
    rows: list[dict[str, Any]] = []
    for nom in feuilles_xlsx(contenu):
        if not re.fullmatch(r"\d{4}", nom):
            continue
        annee, colonnes, bloc = int(nom), None, "depenses"
        for r in lire_xlsx(contenu, nom):
            cel = [("" if c is None else str(c)).strip() for c in r]
            if "FR" in cel and "DE" in cel:  # ligne d'en-tête d'un bloc : codes pays
                colonnes = {p: cel.index(p) for p in PAYS_UE if p in cel}
                titre = " ".join(cel[:2]).lower()
                bloc = "ngeu" if "nextgeneration" in titre else \
                    "ressources" if "revenue" in titre else "depenses"
                continue
            if not colonnes or len(cel) < 3:
                continue
            # Code puis libellé, dans la première cellule remplie (colonne A en 2021+, B à D
            # dans les feuilles plus anciennes)
            k = next((i for i in range(min(6, len(cel))) if cel[i]), 0)
            if k + 1 >= len(cel):
                continue
            code, lib = cel[k], cel[k + 1]
            texte = lib if lib and _nombre(lib) is None else code  # libellé, sinon le code
            libn = re.sub(r"\s+", " ", texte).lower()
            ressource = next((p for debut, p in RESSOURCES if libn.startswith(debut)), None)
            if "(100%)" in libn:  # anciennes feuilles : montants bruts, doublons des 75 % nets
                ressource = None
            if bloc == "ressources" or ressource:
                bloc_l, poste = "ressources", ressource
            elif code.upper().startswith("TOTAL"):
                bloc_l, poste = bloc, ("total" if "EXPENDITURE" in code.upper() or "NGEU" in
                                       code.upper() else None)
            # rubriques de premier niveau du cadre financier : « 1. », « 1a », « 2 », « O », « S »
            elif re.fullmatch(r"\d[ab]?\.?|[A-Z]", code):
                bloc_l, poste = bloc, f"rub:{code.rstrip('.')}:{lib}"
            else:
                poste = None
            if poste is None:
                continue
            for p, j in colonnes.items():
                v = _nombre(cel[j]) if j < len(cel) else None
                if v is not None:
                    rows.append({"annee": annee, "pays": p, "bloc": bloc_l, "poste": poste,
                                 "valeur": v})
    return rows


def _lien_xlsx(ctx: Context, page: str, repli: str) -> str:
    try:
        html = ctx.http.get_text(page)
        m = re.search(r'href="([^"]+spending_and_revenue[^"]*\.xlsx)"', html)
        if m:
            return urljoin(page, m.group(1).replace("&amp;", "&"))
    except Exception:  # noqa: BLE001  la page a changé ou ne répond pas : lien de repli
        pass
    return repli


def ingerer_budget_ue(ctx: Context) -> bool:
    src = ctx.sources.sources.budget_ue
    if src is None:
        return True
    rows = parse_budget(ctx.http.get_bytes(_lien_xlsx(ctx, src.page_url, src.xlsx_url)))
    if not rows:
        return False
    lake.write_partition(ctx.lake_root, "budget_ue", {"jeu": "dg_budg"}, rows)
    return True


def exporter_budget_ue(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "budget_ue" not in vues:
        return None
    out: dict = defaultdict(lambda: defaultdict(dict))  # pays -> poste -> {annee: valeur}
    rubriques: dict = defaultdict(dict)  # annee -> {code: libellé}
    for an, pays, bloc, poste, v in con.execute(
        "SELECT annee, pays, bloc, poste, max(valeur) FROM budget_ue GROUP BY ALL ORDER BY 1"
    ).fetchall():
        cle = f"{bloc}:{poste}"
        if poste.startswith("rub:"):
            _, code, lib = poste.split(":", 2)
            rubriques[str(an)][code] = lib
            cle = f"{bloc}:rub:{code}"
        out[pays][cle][str(an)] = round(v, 1)
    if not out:
        return None
    return {
        "source": "Commission européenne, DG Budget, « EU spending and revenue » (2000 à "
                  "aujourd'hui), millions d'euros",
        "pays": out, "rubriques": rubriques,
    }


def ingerer_dette_detenteurs(ctx: Context) -> bool:
    src = ctx.sources.sources.dette_detenteurs
    if src is None:
        return True
    eurostat = EurostatConnector(ctx.http, ctx.sources.sources.eurostat.base_url)
    obs, _ = eurostat.fetch(src.dataset, {"geo": src.pays, "na_item": "GD", "sector": "S13",
                                          "maturity": "TOTAL", "unit": ["MIO_EUR", "PC_GDP"]},
                            src.depuis)
    rows = [{"pays": o.dims["geo"], "detenteur": o.dims["sector2"], "unite": o.dims["unit"],
             "annee": o.annee, "valeur": o.valeur} for o in obs]
    if not rows:
        return False
    lake.write_partition(ctx.lake_root, "dette_detenteurs", {"jeu": "eurostat"}, rows)
    return True


def exporter_dette_detenteurs(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "dette_detenteurs" not in vues:
        return None
    out: dict = defaultdict(lambda: defaultdict(dict))  # "pays|unite" -> detenteur -> {an: v}
    for pays, det, unite, an, v in con.execute(
        "SELECT pays, detenteur, unite, annee, max(valeur) FROM dette_detenteurs "
        "GROUP BY ALL ORDER BY annee"
    ).fetchall():
        out[f"{pays}|{unite}"][det][str(an)] = v
    if not out:
        return None
    return {
        "source": "Eurostat gov_10dd_ggd, dette brute consolidée des administrations publiques "
                  "(au sens de Maastricht, valeur faciale) par secteur détenteur",
        "series": out,
    }
