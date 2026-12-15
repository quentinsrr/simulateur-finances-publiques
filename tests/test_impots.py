"""Index des impôts : lecture xlsx (bibliothèque standard), tableau Insee 3.217, ingestion et export."""

import io
import zipfile

import httpx
import respx

from finsim.config import PerimetresConfig
from finsim.impots import exporter_impots, ingerer_impots, lire_xlsx, parse_insee_3217
from finsim.pipeline import Context
from finsim.storage import lake


def _xlsx(lignes):
    """Classeur minimal : chaînes partagées pour le texte, nombres en valeur directe."""
    partages, xml_lignes = [], []
    for i, ligne in enumerate(lignes, start=1):
        cellules = []
        for j, v in enumerate(ligne):
            if v is None:
                continue
            ref = f"{chr(65 + j)}{i}"
            if isinstance(v, str):
                partages.append(v)
                cellules.append(f'<c r="{ref}" t="s"><v>{len(partages) - 1}</v></c>')
            else:
                cellules.append(f'<c r="{ref}"><v>{v}</v></c>')
        xml_lignes.append(f'<row r="{i}">{"".join(cellules)}</row>')
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("xl/sharedStrings.xml", f"<sst {ns}>" + "".join(f"<si><t>{s}</t></si>" for s in partages) + "</sst>")
        z.writestr("xl/worksheets/sheet1.xml", f"<worksheet {ns}><sheetData>{''.join(xml_lignes)}</sheetData></worksheet>")
    return buf.getvalue()


T3217 = [
    ["3.217 Principaux impôts par catégorie"],
    [None, None, "2024", "2025"],
    [None, "Taxe sur la valeur ajoutée (TVA) (D211)", 207.7, 208.8],
    [None, "Impôts sur les produits (D214)", 117.7, 128.0],
    [None, "  Taxe de séjour", 1.1, 1.29],
    [None, "     dont part locale", 1.0, 1.2],
    [None, "Impôts et cotisations susceptibles de ne pas être collectés", -4.6, -6.7],
    [None, "  Crédits d'impôt (IV)", -19.6, -19.4],
    [None, "Prélèvements obligatoires = (I)+(II)+(III)+(IV)", 1254.0, 1305.1],
]


def test_lire_xlsx_et_parse_insee():
    lignes = lire_xlsx(_xlsx(T3217))
    assert lignes[2][1] == "Taxe sur la valeur ajoutée (TVA) (D211)"
    rows, po = parse_insee_3217(lignes)
    assert po == {2024: 1254.0, 2025: 1305.1}
    niv = {r["libelle"]: (r["niveau"], r["categorie"]) for r in rows}
    assert niv["Taxe de séjour"] == (1, "Impôts sur les produits (D214)")
    assert niv["dont part locale"][0] == 2
    # le rapprochement comptable qui suit les cotisations n'est pas un impôt
    assert "Crédits d'impôt (IV)" not in niv


def _page(results):
    return httpx.Response(200, json={"total_count": len(results), "results": results})


AFFECTEES = [
    {"nature_juridique_du_beneficiaire": "Secteur local", "empty3": "Communes", "taxe_affectee": 7.0,
     "empty4": "Taxe de séjour", "empty5": 5e8, "empty8": 6e8, "empty11": 6.5e8, "empty12": None},
    {"nature_juridique_du_beneficiaire": "Secteur local", "empty3": "Départements", "taxe_affectee": 7.0,
     "empty4": "Taxe de séjour", "empty5": 4e7, "empty8": 5e7, "empty11": 5.5e7, "empty12": None},
]
NICHES = [
    {"code_depense": "200302", "libelle": "Crédit d'impôt recherche - part A", "impot_si_depense_fiscale": "Impôt sur les sociétés",
     "mission": "Recherche", "execution_2024_cp": 6e9, "lfi_2025_cp_ou_prevision_2025_si_depense_fiscale": 6e9,
     "plf_2026_cp_ou_prevision_2026_si_depense_fiscale": 6e9},
    {"code_depense": "200302", "libelle": "Crédit d'impôt recherche - part B", "impot_si_depense_fiscale": "Impôt sur les sociétés",
     "mission": "Recherche", "execution_2024_cp": 1.8e9, "lfi_2025_cp_ou_prevision_2025_si_depense_fiscale": 2e9,
     "plf_2026_cp_ou_prevision_2026_si_depense_fiscale": 2e9},
]
REFS = [["Taxe affectée"], ["Code", "Libellé", "Code", "Libellé", "Référence juridique"],
        ["1", "Communes", "7", "Taxe de séjour", "Art. L2333-26 du CGCT"]]


@respx.mock
def test_ingestion_et_export_impots(tmp_path, sources, mapping, http):
    src = sources.sources.impots
    respx.get(src.insee_xlsx).mock(return_value=httpx.Response(200, content=_xlsx(T3217)))
    respx.get(src.references_xlsx).mock(return_value=httpx.Response(200, content=_xlsx(REFS)))
    respx.get(url__regex=rf".*/{src.taxes_affectees}/.*").mock(return_value=_page(AFFECTEES))
    respx.get(url__regex=rf".*/{src.depenses_fiscales}/.*").mock(return_value=_page(NICHES))
    ctx = Context(sources=sources, mapping=mapping, http=http, data_dir=tmp_path,
                  perimetres=PerimetresConfig(annees=[2024], perimetres=[{"type": "etat", "code": "FR"}]))
    assert ingerer_impots(ctx)
    out = exporter_impots(lake.connect(ctx.db_path, ctx.lake_root))
    assert out["insee"]["po"]["2025"] == 1305.1
    (taxe,) = out["affectees"]["taxes"]
    assert taxe["m"]["2024"] == 705_000_000 and len(taxe["benef"]) == 2
    assert taxe["ref"] == "Art. L2333-26 du CGCT"
    (niche,) = out["niches"]["niches"]  # les deux parts réunies sous un seul code
    assert niche["lib"] == "Crédit d'impôt recherche" and niche["m"]["2024"] == 7_800_000_000
