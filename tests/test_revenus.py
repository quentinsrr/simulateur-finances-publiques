import zipfile

import duckdb

from finsim.revenus import exporter_revenus, lire

CSV = ("GEO;GEO_OBJECT;FILOSOFI_MEASURE;UNIT_MEASURE;UNIT_MULT;CONF_STATUS;OBS_STATUS;"
       "TIME_PERIOD;OBS_VALUE\n"
       "FM;FRANCE;MED_SL;EUR_YR;0;F;A;2023;25920\n"
       "37;DEP;PR_MD60;PT;0;F;A;2023;14.1\n"
       "37261;COM;MED_SL;EUR_YR;0;F;A;2023;23390\n"
       "37261;UU2020;MED_SL;EUR_YR;0;F;A;2023;26200\n"
       "75101;ARM;MED_SL;EUR_YR;0;F;A;2023;40000\n"
       "37001;COM;PR_MD60;PT;0;C;O;2023;\n"
       "97411;COM;GI_SL;NR;0;F;A;2023;0.3\n")


def test_lire_filtre_niveaux_et_mesures(tmp_path):
    z = tmp_path / "f.zip"
    with zipfile.ZipFile(z, "w") as f:
        f.writestr("DS_FILOSOFI_CC_2023_data.csv", CSV.replace(";", ","))
    rows = lire(z)
    assert {(r["niveau"], r["code"], r["mesure"]) for r in rows} == {
        ("france", "FM", "mediane"), ("dep", "37", "pauvrete"),
        ("commune", "37261", "mediane"), ("commune", "75101", "mediane")}
    con = duckdb.connect()
    con.execute("CREATE TABLE t (annee INT, niveau VARCHAR, code VARCHAR, mesure VARCHAR, "
                "valeur DOUBLE)")
    con.executemany("INSERT INTO t VALUES (?, ?, ?, ?, ?)",
                    [(r["annee"], r["niveau"], r["code"], r["mesure"], r["valeur"]) for r in rows])
    con.execute("CREATE VIEW revenus AS SELECT * FROM t")
    out = exporter_revenus(con)
    assert out["revenus.json"]["france"] == {"mediane": 25920.0}
    assert out["revenus.json"]["departements"]["37"] == {"pauvrete": 14.1}
    assert out["revenus/37.json"]["communes"] == [["37261", 23390.0, None, None]]
    assert out["revenus/75.json"]["communes"][0][0] == "75101"
