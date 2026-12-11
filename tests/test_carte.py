from finsim.carte import projeter


def _f(code, lon, lat, nom="x"):
    carre = [[lon, lat], [lon + 1, lat], [lon + 1, lat + 1], [lon, lat + 1], [lon, lat]]
    return {"properties": {"code": code, "nom": nom}, "geometry": {"type": "Polygon", "coordinates": [carre]}}


def test_projeter_ecarte_les_com_et_place_les_encarts():
    c = projeter([_f("01", 5, 46), _f("29", -4, 48), _f("974", 55, -21), _f("987", -149, -17)])
    assert set(c["chemins"]) == {"01", "29", "974"}
    assert c["chemins"]["29"]["d"].startswith("M140.0")  # point le plus à l'ouest de la métropole
    assert c["viewBox"].startswith("0 0 ")


def test_exporter_carte_par_niveau(tmp_path):
    from types import SimpleNamespace

    import duckdb

    from finsim.carte import exporter_carte
    con = duckdb.connect()
    for t, code in (("departements", "33"), ("regions", "75")):
        con.execute(f"CREATE VIEW {t} AS SELECT 2024 AS annee, '{code}' AS dep, 'x' AS nom, "
                    "'TVA' AS agregat, 10.0 AS montant, 1.0 AS par_habitant, 10 AS population")
    src = SimpleNamespace(contours_url="u/dep.geojson", dataset_id="d", agregats=[],
                          regions=SimpleNamespace(contours_url="u/reg.geojson", dataset_id="r",
                                                  agregats=[]))
    out = exporter_carte(con, tmp_path, src)
    assert out["departements.json"]["valeurs"]["TVA"]["2024"] == {"33": [1.0, 10.0, 10]}
    assert out["regions.json"]["source"].endswith("régions (budget principal + annexes)")
    assert "carte_regions.json" not in out  # pas de contours en cache
