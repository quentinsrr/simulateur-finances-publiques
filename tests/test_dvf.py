import duckdb

from finsim.dvf import agreger, exporter_dvf

CSV = """code_geo,nb_ventes_maison,moy_prix_m2_maison,med_prix_m2_maison,nb_ventes_appartement,moy_prix_m2_appartement,med_prix_m2_appartement,nb_ventes_local,moy_prix_m2_local,med_prix_m2_local,nb_ventes_apt_maison,moy_prix_m2_apt_maison,med_prix_m2_apt_maison,annee_mois,libelle_geo,code_parent,echelle_geo
37261,1,0,2000,10,0,3000,,,,,,,2025-01,Tours,2,commune
37261,,,,30,0,2000,,,,,,,2025-02,Tours,2,commune
200006682,1,0,1,1,0,1,,,,,,,2025-01,"CA Beaune, Cote",21,epci
"""


def test_agregat_pondere_par_ventes(tmp_path):
    f = tmp_path / "s.csv"
    f.write_text(CSV)
    rows = {(r["type"], r["echelle"]): r for r in agreger(str(f))}
    app = rows[("appartement", "commune")]
    assert app["prix"] == 2250 and app["nb"] == 40 and app["mois"] == 2 and app["dep"] == "37"
    assert rows[("maison", "commune")]["prix"] == 2000
    assert ("appartement", "epci") not in rows


def test_export_annees_completes_et_arrondissements():
    con = duckdb.connect()
    con.execute("CREATE TABLE t (annee VARCHAR, echelle VARCHAR, code VARCHAR, nom VARCHAR, "
                "dep VARCHAR, type VARCHAR, prix DOUBLE, nb INT, mois INT)")
    con.executemany("INSERT INTO t VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [
        ("2025", "departement", "75", "Paris", "75", "appartement", 9669.4, 100, 12),
        ("2026", "departement", "75", "Paris", "75", "appartement", 9700, 50, 6),
        ("2025", "nation", "nation", "nation", "nation", "appartement", 3339, 999, 12),
        ("2025", "commune", "75056", "Paris", "75", "appartement", 9669, 90, 12),
        ("2025", "commune", "75115", "Paris 15e", "75", "appartement", 9500, 40, 12),
        ("2025", "section", "75115000AB", "75115000AB", "75", "appartement", 9800.4, 7, 12),
        ("2025", "section", "75115000AB", "75115000AB", "75", "maison", 12000, 1, 3),
    ])
    con.execute("CREATE VIEW dvf AS SELECT * FROM t")
    out = exporter_dvf(con)
    p = out["prix.json"]
    assert p["annees"] == ["2025"]
    assert p["departements"]["75"]["appartement"] == {"2025": 9669}
    assert p["france"]["appartement"] == {"2025": 3339}
    assert out["prix/75.json"]["communes"] == [["75115", "Paris 15e", [9500], [None], 40]]
    assert out["sections/75.json"]["sections"] == {"75115000AB": [[9800], [12000], 8]}
