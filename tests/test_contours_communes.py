from finsim.contours_communes import dep_de, projeter_dep


def carre(code, x, y, cote=0.01):
    return {"properties": {"code": code, "nom": code},
            "geometry": {"type": "Polygon", "coordinates": [[[x, y], [x + cote, y],
                                                             [x + cote, y + cote], [x, y]]]}}


def test_departement_du_code():
    assert dep_de("37261") == "37"
    assert dep_de("2A004") == "2A"
    assert dep_de("97411") == "974"


def test_projection_largeur_fixe_et_nord_en_haut():
    out = projeter_dep([carre("1", 0.0, 45.0), carre("2", 0.1, 45.1)])
    assert out["viewBox"].startswith("0 0 600 ")
    d1, d2 = out["chemins"]["1"]["d"], out["chemins"]["2"]["d"]
    assert d1.startswith("M0,") and d2.startswith("M") and d2.endswith("Z")
    # la commune 2, plus au nord, est plus haut (y plus petit)
    assert float(d2[1:].split(",")[1].split("L")[0]) < float(d1[1:].split(",")[1].split("L")[0])
