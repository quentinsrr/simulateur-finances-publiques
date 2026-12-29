import duckdb

from finsim.caf import exporter_caf, ligne


def test_ligne():
    r = ligne({"numcomdo": "37261", "dtreffre": "2024-12", "indfoy_ndural": 30575,
               "indfoy_rsa": None})
    assert r["annee"] == 2024 and r["al"] == 30575.0 and r["rsa"] is None
    assert ligne({"numcomdo": "", "dtreffre": "2024-12"}) is None


def test_export_taux_et_arrondissements():
    con = duckdb.connect()
    con.execute("CREATE TABLE c (annee INT, insee VARCHAR, al DOUBLE, rsa DOUBLE, ppa DOUBLE)")
    con.executemany("INSERT INTO c VALUES (?, ?, ?, ?, ?)", [
        (2024, "37261", 100.0, 10.0, None), (2024, "75101", 50.0, 5.0, 5.0),
        (2024, "75102", 150.0, 5.0, 5.0)])
    con.execute("CREATE TABLE f (annee INT, insee VARCHAR, pop DOUBLE)")
    con.executemany("INSERT INTO f VALUES (?, ?, ?)", [(2025, "37261", 1000.0),
                                                       (2024, "75056", 2000.0)])
    con.execute("CREATE VIEW caf AS SELECT * FROM c")
    con.execute("CREATE VIEW foncier AS SELECT * FROM f")
    out = exporter_caf(con)
    assert out["caf/37.json"]["communes"] == [["37261", [10.0], [1.0], [None]]]
    paris = out["caf/75.json"]["communes"]
    assert len(paris) == 20 and paris[0][1] == [10.0]
    assert out["caf.json"]["france"]["al"] == {"2024": 10.0}
