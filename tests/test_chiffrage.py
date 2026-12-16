import pytest

from finsim.chiffrage import Config, chiffrer_programmes, load, valeur_fiche


def test_config_valide_et_fiches_coherentes():
    cfg = load()
    for f in cfg.fiches:
        bas, centre, haut = valeur_fiche(f)
        assert 0 <= bas <= centre <= haut, f.id
    regles = {r for g in cfg.regles.values() for r in g.regles_source}
    assert {"non vérifiable floue", "confrontée", "enveloppe"} <= regles


def _cfg(fiches):
    return Config.model_validate({
        "assiettes": {},
        "regles": {
            "non_documentee": {"regles_source": ["floue"], "ameliore": [0, 0, 1],
                               "degrade": [1, 1, 1]},
            "non_verifiee": {"regles_source": ["confrontée"], "ameliore": [0.5, 0.75, 1],
                             "degrade": [1, 1.15, 1.5]},
            "nulle": {"regles_source": ["neutre"], "ameliore": [0, 0, 0], "degrade": [0, 0, 0]}},
        "fiches": fiches})


FICHE = {"id": "f", "libelle": "x", "mesures": ["c.a"], "sens": "degrade",
         "termes": [[{"nom": "a", "min": 10, "max": 20, "source": "s"},
                     {"nom": "b", "min": 0.5, "max": 1, "source": "s"}]]}


def test_chiffrer_un_programme():
    prog = {"candidats": [{"id": "c", "nom": "C", "solde_verifie": -3, "lignes": [
        {"id": "c.a", "libelle": "fiche", "regle": "confrontée", "annonce": -4},
        {"id": "c.b", "libelle": "floue", "regle": "floue", "annonce": 30},
        {"id": "c.c", "libelle": "décrite", "regle": "confrontée", "annonce": -8},
        {"id": "c.d", "libelle": "fragile", "regle": "confrontée", "annonce": 6, "fragile": True},
        {"id": "c.e", "libelle": "sans montant", "regle": "confrontée", "annonce": None,
         "sens": "dégrade"},
    ]}]}
    c = chiffrer_programmes(prog, _cfg([FICHE]))["candidats"][0]
    v = {x["id"]: (x["bas"], x["centre"], x["haut"]) for x in c["lignes"]}
    assert v["c.a"] == (-20, -11.25, -5)          # fiche, le montant annoncé est ignoré
    assert v["c.b"] == (0, 0, 30)                 # économie sans levier : rien au centre
    assert v["c.c"] == (-12, -9.2, -8)            # coût décrit : décote de prudence
    assert v["c.d"] == (0, 0, 6)                  # fragile : 0 au centre
    assert c["centre"] == pytest.approx(-20.45, abs=0.06)
    assert [x["id"] for x in c["non_chiffrees"]] == ["c.e"]


def test_ligne_dans_deux_fiches_refusee():
    with pytest.raises(ValueError):
        _cfg([FICHE, {**FICHE, "id": "g"}])
