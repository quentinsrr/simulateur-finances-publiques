import pytest

from finsim.config import EstimationsConfig, load_estimations
from finsim.programmes import base_estimations, lectures_chiffrage

PROG = {"date": "d", "candidats": [{
    "id": "z", "solde_verifie": -62.4, "solde_avec_fragiles": -36.4,
    "solde_annonce": {"solde_md": 140.0, "ecart_md": 202.4,
                      "postes": {"économies et recettes non détaillées ou non créditées": 163.0}}}]}


def test_lecture_large_credite_les_economies_non_detaillees():
    lec = {x["lecture"]: x["montant"] for x in lectures_chiffrage(PROG["candidats"][0])}
    assert lec["large"] == pytest.approx(140 - (202.4 - 163))
    assert lec["stricte"] == -62.4


def test_fourchette_exclut_candidat_et_reperes_2022():
    saisies = EstimationsConfig.model_validate({"releve": "x", "estimations": [
        {"candidat": "z", "objet": "solde", "mesure": "m", "montant": 500, "auteur": "Cand",
         "auteur_type": "candidat", "url": "https://a", "date": "2026", "verifie": True},
        {"candidat": "z", "objet": "solde", "mesure": "m", "montant": -900, "horizon":
         "programme 2022", "auteur": "Inst", "auteur_type": "institut", "url": "https://a",
         "date": "2022", "verifie": True}]})
    f = base_estimations(PROG, saisies)["fourchettes"]["z"]
    assert (f["min"], round(f["max"], 1)) == (-62.4, 100.6)


def test_fichier_reel_valide_et_candidat_inconnu_refuse():
    assert load_estimations().estimations
    bad = EstimationsConfig.model_validate({"releve": "x", "estimations": [
        {"candidat": "inconnu", "objet": "mesure", "mesure": "m", "montant": 1, "auteur": "a",
         "auteur_type": "presse", "url": "https://a", "date": "2026", "verifie": False}]})
    with pytest.raises(ValueError):
        base_estimations(PROG, bad)


def test_url_non_https_refusee():
    with pytest.raises(ValueError):
        EstimationsConfig.model_validate({"releve": "x", "estimations": [
            {"candidat": "z", "objet": "mesure", "mesure": "m", "montant": 1, "auteur": "a",
             "auteur_type": "presse", "url": "http://a", "date": "2026", "verifie": False}]})
