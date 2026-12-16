"""Opérateurs de l'État (jaune budgétaire du PLF) : budgets initiaux et emplois.

- ``…-operateurs-budgets-initiaux-compte-resultat`` : compte de résultat du budget initial de
  l'année en cours, par opérateur ou catégorie d'opérateurs (les universités, par exemple, sont
  regroupées), avec le programme et le ministère chefs de file.
- ``…-operateurs-emplois-des-operateurs`` : emplois rémunérés par l'opérateur (sous et hors
  plafond, loi de finances initiale) et par l'État, mêmes libellés de catégorie.
Montants en euros, emplois en équivalents temps plein travaillé (ETPT).
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any

from finsim.connectors.ods import OdsClient
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

NOM = "operateur_ou_categorie_d_operateurs_en_nomenclature_{plf}"
# Postes du compte de résultat repris (préfixe cr_, suffixe _bi_<année>)
POSTES = {
    "charges": "total_des_charges", "personnel": "personnel",
    "fonctionnement": "fonctionnement_autre_que_les_charges_de_personnel",
    "intervention": "intervention", "subvention_etat": "subvention_de_l_etat",
    "fiscalite": "fiscalite_affectee", "autres_subventions": "autres_subventions",
    "autres_produits": "autres_produits", "produits": "total_des_produits",
}


def _num(x: Any) -> float:
    try:
        return float(x or 0)
    except (TypeError, ValueError):
        return 0.0


def _col(r: dict[str, Any], motif: str) -> float:
    """Somme des colonnes dont le nom correspond au motif (les années changent chaque PLF)."""
    return sum(_num(v) for k, v in r.items() if re.fullmatch(motif, k))


def lignes(cr: list[dict[str, Any]], em: list[dict[str, Any]], plf: int) -> list[dict[str, Any]]:
    """Joint compte de résultat et emplois sur le libellé de catégorie."""
    nom, bi = NOM.format(plf=plf), plf - 1
    emplois: dict[str, tuple[float, float]] = {}
    for r in em:
        if r.get("nature_de_ligne") != "Catégorie d'operateur":
            continue
        op = _col(r, rf"emplois_remuneres_par_l_operateur_(sous|hors)_plafond_lfi_?{bi}")
        etat = _col(r, rf"remuneres_par_l_etat_par_(ce_programme|d_autres_programmes)_en_lfi_?{bi}")
        a, b = emplois.get(r["categorie_d_operateur"], (0.0, 0.0))
        emplois[r["categorie_d_operateur"]] = (a + op, b + etat)
    out = []
    for r in cr:
        n = r.get(nom)
        if not n:
            continue
        row: dict[str, Any] = {
            "nom": n, "nombre": int(r.get("nombre_d_operateurs") or 1),
            "statut": r.get("statut_si_un_seul_operateur"),
            "mission": r.get(f"mission_du_programme_chef_de_file_en_nomenclature_{plf}"),
            "ministere": r.get(f"ministere_du_programme_chef_de_file_en_nomenclature_{plf}"),
            "annee": bi,
        }
        for cle, poste in POSTES.items():
            row[cle] = _num(r.get(f"cr_{poste}_bi_{bi}"))
        row["emplois"], row["emplois_etat"] = emplois.get(n, (0.0, 0.0))
        out.append(row)
    return out


def ingerer_operateurs(ctx: Context) -> bool:
    src = ctx.sources.sources.operateurs
    if src is None:
        return True
    ods = OdsClient(ctx.http, src.base_url)
    cr = list(ods.records(src.dataset_cr.format(plf=src.plf)))
    em = list(ods.records(src.dataset_emplois.format(plf=src.plf)))
    rows = lignes(cr, em, src.plf)
    if not rows:
        return False
    lake.write_partition(ctx.lake_root, "operateurs", {"jeu": "operateurs"}, rows)
    return True


def exporter_operateurs(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    cols = ["nom", "nombre", "statut", "mission", "ministere", "annee", *POSTES,
            "emplois", "emplois_etat"]
    try:
        sql = f"SELECT {', '.join(cols)} FROM operateurs ORDER BY charges DESC"
        rows = con.execute(sql).fetchall()
    except Exception:
        return None
    if not rows:
        return None
    return {
        "source": "Direction du Budget, jaune « Opérateurs de l'État » du PLF (budgets initiaux, "
                  "emplois en ETPT)",
        "annee": rows[0][5], "colonnes": cols,
        "lignes": [[round(x) if isinstance(x, float) else x for x in r] for r in rows],
    }
