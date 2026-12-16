import io
import zipfile

from finsim.ue import parse_budget


def _xlsx(feuilles: dict[str, list[list[object]]]) -> bytes:
    """Classeur minimal (chaînes en ligne) pour tester le parseur sans fichier réel."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        noms = list(feuilles)
        z.writestr("xl/workbook.xml", '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                   'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
                   + "".join(f'<sheet name="{n}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, n in enumerate(noms))
                   + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   + "".join(f'<Relationship Id="rId{i + 1}" Target="worksheets/sheet{i + 1}.xml" '
                             'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"/>'
                             for i in range(len(noms))) + "</Relationships>")
        for i, n in enumerate(noms):
            lignes = ""
            for r, row in enumerate(feuilles[n], 1):
                cells = ""
                for c, v in enumerate(row):
                    ref = f"{chr(65 + c)}{r}"
                    if isinstance(v, int | float):
                        cells += f'<c r="{ref}"><v>{v}</v></c>'
                    elif v:
                        cells += f'<c r="{ref}" t="inlineStr"><is><t>{v}</t></is></c>'
                lignes += f'<row r="{r}">{cells}</row>'
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml",
                       '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                       f"<sheetData>{lignes}</sheetData></worksheet>")
    return buf.getvalue()


def test_parse_budget_formats_recent_et_ancien():
    recent = [["2024 (EUR million)", "", "Total", "DE", "FR"],
              ["1.", "Single Market", 100, 40, 30],
              ["1.0.1", "Cluster", 50, 20, 10],
              ["TOTAL EXPENDITURE", "", 100, 40, 30],
              ["", "REVENUE (in EUR million)", "", "DE", "FR"],
              ["", "Customs duties", 9, 5, 4],
              ["", "TOTAL Own resources", 90, 50, 40]]
    ancien = [["", "2015 (EUR million)", "", "Total", "DE", "FR"],
              ["", "2", "SUSTAINABLE GROWTH", 70, 20, 25],
              ["", "TOTAL EXPENDITURE", "", 70, 20, 25],
              ["", "Traditional own resources (TOR) (75%)", "", 8, 4, 3],
              ["", "Customs duties (100%)", "", 10, 5, 4],
              ["", "TOTAL own resources", "", 80, 45, 35]]
    rows = parse_budget(_xlsx({"2024": recent, "2015": ancien}))
    fr = {(r["annee"], r["bloc"], r["poste"]): r["valeur"] for r in rows if r["pays"] == "FR"}
    assert fr[(2024, "depenses", "total")] == 30
    assert fr[(2024, "depenses", "rub:1:Single Market")] == 30
    assert fr[(2024, "ressources", "droits")] == 4
    assert fr[(2024, "ressources", "total_ressources")] == 40
    assert fr[(2015, "depenses", "total")] == 25
    assert fr[(2015, "ressources", "droits")] == 3  # le brut à 100 % est écarté
    assert (2024, "depenses", "rub:1.0.1:Cluster") not in fr
