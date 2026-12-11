from finsim.carte import projeter


def _f(code, lon, lat, nom="x"):
    carre = [[lon, lat], [lon + 1, lat], [lon + 1, lat + 1], [lon, lat + 1], [lon, lat]]
    return {"properties": {"code": code, "nom": nom}, "geometry": {"type": "Polygon", "coordinates": [carre]}}


def test_projeter_ecarte_les_com_et_place_les_encarts():
    c = projeter([_f("01", 5, 46), _f("29", -4, 48), _f("974", 55, -21), _f("987", -149, -17)])
    assert set(c["chemins"]) == {"01", "29", "974"}
    assert c["chemins"]["29"]["d"].startswith("M140.0")  # point le plus à l'ouest de la métropole
    assert c["viewBox"].startswith("0 0 ")
