import duckdb

from finsim.croisements import exporter_croisements


def _con(rows):
    con = duckdb.connect()
    con.execute("CREATE TABLE t (source VARCHAR, indicateur VARCHAR, annee INT, mois INT, "
                "dep VARCHAR, valeur DOUBLE)")
    con.executemany("INSERT INTO t VALUES (?, ?, ?, ?, ?, ?)", rows)
    con.execute("CREATE VIEW croisements AS SELECT * FROM t")
    return con


def test_cnaf_annee_complete_seulement_et_alias_drees():
    rows = [("cnaf", "cnaf_rsa_montant", 2024, m, "93", 10.0) for m in range(1, 13)]
    rows += [("cnaf", "cnaf_rsa_foyers", 2024, m, "93", 100.0 + m) for m in range(1, 13)]
    rows += [("cnaf", "cnaf_rsa_montant", 2025, m, "93", 10.0) for m in range(1, 6)]
    rows += [("drees", "ms_depenses_brutes_rsa_hab", 2024, 0, d, 5.0)
             for d in ("6AE", "69D", "69", "1000")]
    out = exporter_croisements(_con(rows))
    v = out["valeurs"]
    assert v["cnaf_rsa_montant"]["2024"]["93"] == 120
    assert v["cnaf_rsa_foyers"]["2024"]["93"] == 106
    assert "2025" not in v["cnaf_rsa_montant"]  # année incomplète : pas de total
    assert set(v["ms_depenses_brutes_rsa_hab"]["2024"]) == {"67A", "69"}
