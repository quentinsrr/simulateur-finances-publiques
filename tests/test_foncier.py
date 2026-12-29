import duckdb

from finsim.foncier import exporter_foncier, ligne


def test_ligne():
    r = ligne({"exercice": "2024", "insee_com": "97302", "mpoid": "60000",
               "taux_global_tfb": 30.5, "taux_plein_teom": None})
    assert r == {"annee": 2024, "insee": "97302", "dep": "973", "pop": 60000.0,
                 "tfb": 30.5, "teom": None}
    assert ligne({"exercice": "2024", "insee_com": ""}) is None


def test_export_pondere_et_arrondissements():
    con = duckdb.connect()
    con.execute("CREATE TABLE t (annee INT, insee VARCHAR, dep VARCHAR, pop DOUBLE, "
                "tfb DOUBLE, teom DOUBLE)")
    con.executemany("INSERT INTO t VALUES (?, ?, ?, ?, ?, ?)", [
        (2021, "37261", "37", 300.0, 40.0, 10.0),
        (2021, "37001", "37", 100.0, 20.0, None),
        (2021, "75056", "75", 2000.0, 14.0, 6.0),
    ])
    con.execute("CREATE VIEW foncier AS SELECT * FROM t")
    out = exporter_foncier(con)
    assert out["foncier.json"]["departements"]["37"] == {"tfb": {"2021": 35.0},
                                                         "teom": {"2021": 10.0}}
    paris = out["foncier/75.json"]["communes"]
    assert len(paris) == 20 and paris[0] == ["75101", [14.0], [6.0]]
