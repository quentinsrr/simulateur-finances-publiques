import duckdb

from finsim.config import load_menages
from finsim.menages import exporter_menages, parse_csv_bce

CSV = "KEY,TIME_PERIOD,OBS_VALUE\nX,2026-09,3.2\nX,2026-10,3.23\nX,2026-11,\n"


def test_parse_csv_bce_ignore_valeurs_absentes():
    assert parse_csv_bce(CSV) == {"2026-09": 3.2, "2026-10": 3.23}


def test_config_valide():
    c = load_menages()
    assert set(c.jeux) == {"logement", "salaires"}
    assert c.jeux["logement"].bce["taux_credit"].id.startswith("MIR/")
    ids = [s.id for j in c.jeux.values() for s in j.insee.values()]
    assert all(i.isdigit() and len(i) == 9 for i in ids)


def test_export_par_jeu_dans_l_ordre_de_la_config():
    con = duckdb.connect()
    con.execute("CREATE TABLE t (jeu VARCHAR, source VARCHAR, serie VARCHAR, periode VARCHAR, "
                "valeur DOUBLE)")
    con.executemany("INSERT INTO t VALUES (?, ?, ?, ?, ?)", [
        ("salaires", "insee", "d5", "2025", 26855.0),
        ("salaires", "insee", "d1", "2025", 18231.0),
        ("salaires", "insee", "inconnue", "2025", 1.0),
        ("logement", "bce", "taux_credit", "2026-10", 3.2345),
    ])
    con.execute("CREATE VIEW menages AS SELECT * FROM t")
    sal = exporter_menages(con, "salaires")
    assert list(sal["series"]) == ["d1", "d5"]
    assert sal["series"]["d5"] == {"lib": "Salaire médian", "obs": {"2025": 26855.0}}
    assert exporter_menages(con, "logement")["series"]["taux_credit"]["obs"] == {"2026-10": 3.235}


def test_export_sans_table():
    assert exporter_menages(duckdb.connect(), "salaires") is None
