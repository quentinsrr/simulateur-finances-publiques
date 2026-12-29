import duckdb

from finsim.associations import exporter_associations, ligne


def test_ligne_nettoie_espaces_insecables_et_siren():
    r = ligne({"programme": "216", "siren": "NR\nCHORUS", "denomination": "IA\xa0VAI",
               "montant": 10000.0, "cog_code": "98714", "cog_libelle": "Bora-Bora"}, 2023)
    assert r["siren"] == "" and r["nom"] == "IA VAI" and r["montant"] == 10000.0
    assert ligne({"montant": None}, 2023) is None


def test_export_tranches_et_top():
    con = duckdb.connect()
    con.execute("CREATE TABLE t (exercice INT, programme VARCHAR, siren VARCHAR, nom VARCHAR, "
                "montant DOUBLE, objet VARCHAR, commune VARCHAR, nom_commune VARCHAR)")
    con.executemany("INSERT INTO t VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
        (2023, "177", "111", "A", 600.0, "x", "75101", "Paris 1er"),
        (2023, "304", "111", "A", 600.0, "y", "75101", "Paris 1er"),
        (2023, "177", "222", "B", 500.0, "z", "37261", "Tours"),
    ])
    con.execute("CREATE VIEW associations AS SELECT * FROM t")
    a = exporter_associations(con)["associations.json"]
    assert a["total"] == 1700 and a["associations"] == 2
    assert a["tranches"][0] == {"max": 1000, "n": 1, "montant": 500}
    assert a["tranches"][1] == {"max": 10000, "n": 1, "montant": 1200}
    assert a["top"][0]["programmes"] == ["177", "304"] and a["departements"] == {"75": 1200,
                                                                                "37": 500}
