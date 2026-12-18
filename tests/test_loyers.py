import duckdb

from finsim.config import load_loyers
from finsim.loyers import exporter_loyers, parse_loyers

V2018 = ("id_zone;INSEE;LIBGEO;DEP;REG;EPCI;TYPPRED;loypredm2;lwr.IPm2;upr.IPm2;R2adj;"
         "NBobs_maille;NBobs_commune\n2362;1001;L'Abergement;1;84;2;maille;9,37;7;11;0,7;701;2\n")
V2025 = ('"id_zone";"INSEE_C";"LIBGEO";"EPCI";"DEP";"REG";"loypredm2";"lwr.IPm2";"upr.IPm2";'
         '"TYPPRED";"nbobs_com";"nbobs_mail";"R2_adj"\n'
         '"1";"2A004";"Ajaccio";"2";"2A";"94";15,5;12;18;"commune";120;500;0,8\n'
         '"1";"37261";"Tours";"2";"37";"24";;12;18;"commune";120;500;0,8\n')


def test_parse_deux_formats_et_encodage():
    a = parse_loyers(V2018.encode("cp1252"))
    assert a == [{"insee": "01001", "nom": "L'Abergement", "dep": "01", "loyer": 9.37, "nbobs": 2}]
    b = parse_loyers(V2025.encode("cp1252"))
    assert b == [{"insee": "2A004", "nom": "Ajaccio", "dep": "2A", "loyer": 15.5, "nbobs": 120}]


def test_config_triee():
    eds = [e.annee for e in load_loyers().editions]
    assert eds == sorted(eds) and eds[0] == 2018


def test_export_moyenne_ponderee_par_annonces():
    con = duckdb.connect()
    con.execute("CREATE TABLE t (edition INT, type VARCHAR, insee VARCHAR, nom VARCHAR, "
                "dep VARCHAR, loyer DOUBLE, nbobs INT)")
    con.executemany("INSERT INTO t VALUES (?, ?, ?, ?, ?, ?, ?)", [
        (2025, "appartement", "37261", "Tours", "37", 13.0, 30),
        (2025, "appartement", "37001", "Abilly", "37", 9.0, 10),
        (2025, "maison", "37001", "Abilly", "37", 6.0, 0),
    ])
    con.execute("CREATE VIEW loyers AS SELECT * FROM t")
    out = exporter_loyers(con)
    assert out["loyers.json"]["departements"]["37"]["appartement"] == {"2025": 12.0}
    assert out["loyers.json"]["departements"]["37"]["maison"] == {"2025": 6.0}
    c = out["loyers/37.json"]["communes"]
    assert c[0][0] == "37001" and c[1][4] == 30
    assert c[1][2][-1] == 13.0 and c[1][3][-1] is None
