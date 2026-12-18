import json

import duckdb

from finsim.config import load_inflation
from finsim.inflation import _lib_poste, _lib_prix, exporter_inflation, parse_series

XML = """<?xml version="1.0" encoding="UTF-8"?>
<message:StructureSpecificData xmlns:message="m"><message:DataSet>
<Series IDBANK="1" COICOP2018="01" NATURE="INDICE" TITLE_FR="Indice annuel - Nomenclature Coicop : 01.1.1 - Céréales (ND)">
<Obs TIME_PERIOD="2024" OBS_VALUE="98.5"/><Obs TIME_PERIOD="2025" OBS_VALUE="100"/><Obs TIME_PERIOD="2023" OBS_VALUE="NaN"/>
</Series><Series IDBANK="2"><Obs TIME_PERIOD="2025" OBS_VALUE=""/></Series>
</message:DataSet></message:StructureSpecificData>"""


def test_parse_series_ignore_valeurs_absentes():
    s = parse_series(XML)
    assert len(s) == 1
    assert s[0]["obs"] == {"2024": 98.5, "2025": 100.0}
    assert s[0]["attrs"]["COICOP2018"] == "01"


def test_libelles():
    assert _lib_poste("x - Nomenclature Coicop : 01.1.1 - Céréales (ND)") == "Céréales"
    assert _lib_prix("Prix moyens mensuels de vente au détail en métropole - Gazole (1 litre)") == (
        "Gazole", "1 litre")


def test_config_valide():
    c = load_inflation()
    assert {r.nom for r in c.requetes} >= {"postes", "menages", "prix", "irl"}
    assert "PREMIERQUINTILE" in c.menages


def test_export_range_par_requete():
    con = duckdb.connect()
    d = lambda **k: json.dumps({"COICOP2018": None, "PRIX_CONSO": None, "NATURE": None,  # noqa: E731
                                "MENAGES_IPC": None, "REF_AREA": None, "FREQ": None, **k})
    con.execute("CREATE TABLE inflation (requete VARCHAR, idbank VARCHAR, dims VARCHAR, "
                "titre VARCHAR, periode VARCHAR, valeur DOUBLE)")
    con.executemany("INSERT INTO inflation VALUES (?, ?, ?, ?, ?, ?)", [
        ("postes", "1", d(COICOP2018="01", NATURE="INDICE"), "Coicop : 01 - Alimentation", "2025", 100),
        ("postes", "2", d(COICOP2018="01", NATURE="POND"), "Coicop : 01 - Alimentation", "2025", 1338),
        ("regroupements_mensuels", "3", d(PRIX_CONSO="4018", MENAGES_IPC="PREMIERQUINTILE"), "", "2026-11", 101),
        ("menages", "4", d(MENAGES_IPC="D9-PLUS"), "", "2025", 100),
        ("prix", "5", d(PRIX_CONSO="3863"), "… en métropole - Gazole (1 litre)", "2026-11", 2.15),
        ("irl", "6", d(), "IRL", "2026-Q3", 148.06),
    ])
    con.execute("CREATE VIEW v AS SELECT 1")  # duckdb_views() doit lister « inflation »
    con.execute("ALTER TABLE inflation RENAME TO inflation_t")
    con.execute("CREATE VIEW inflation AS SELECT * FROM inflation_t")
    out = exporter_inflation(con)
    assert out["postes"]["01"] == {"lib": "Alimentation", "indice": {"2025": 100}, "pond": {"2025": 1338}}
    assert out["regroupements"]["PREMIERQUINTILE"]["mensuel"] == {"2026-11": 101}
    assert out["menages"]["D9-PLUS"]["lib"] == "10 % les plus aisés"
    assert out["prix"]["3863"]["lib"] == "Gazole"
    assert out["irl"] == {"2026-Q3": 148.06}
