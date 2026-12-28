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


def test_drees_ancien_et_nouveau_format():
    from finsim.croisements import lignes_drees

    ancien = {"id_indicateur": "ms_depenses_brutes_rsa_hab", "code_dep": "1", "value": "123.4",
              "annee": "2023"}
    nouveau = {"code_isd": "FI01", "dep": "2A", "valeur": 98.7, "annee": "2024"}
    autre = {"code_isd": "FI09", "dep": "37", "valeur": 1, "annee": "2024"}
    rows = lignes_drees([ancien, nouveau, autre])
    assert [(r["indicateur"], r["dep"], r["annee"], r["valeur"]) for r in rows] == [
        ("ms_depenses_brutes_rsa_hab", "01", 2023, 123.4),
        ("ms_depenses_brutes_rsa_hab", "2A", 2024, 98.7)]


def test_prestation_cps_accepte_si_nom():
    from finsim.complements import PrestationCPS

    base = {"annee": "2023", "ps_niveau": "0", "ps_code": "E11-0", "ps_lib": "x",
            "si_niveau": "1", "si_code": "S13", "val": 1.0}
    assert PrestationCPS.model_validate({**base, "si_nom": "APU"}).regime_nom == "APU"
    assert PrestationCPS.model_validate({**base, "regime_nom": "CNAV"}).regime_nom == "CNAV"
