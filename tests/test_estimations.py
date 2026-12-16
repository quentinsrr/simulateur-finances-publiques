import pytest

from finsim.config import EstimationsConfig, load_estimations
from finsim.programmes import base_estimations, lectures_chiffrage

PROG = {"date": "d", "candidats": [{"id": "z", "solde_annonce": {"solde_md": 140.0}}]}


def test_seul_le_total_annonce_est_repris():
    lec = lectures_chiffrage(PROG["candidats"][0])
    assert [(x["lecture"], x["montant"], x["auteur_type"]) for x in lec] == [
        ("annonce", 140.0, "candidat")]


def test_fourchette_exclut_candidat_et_reperes_2022():
    saisies = EstimationsConfig.model_validate({"releve": "x", "estimations": [
        {"candidat": "z", "objet": "solde", "mesure": "m", "montant": 500, "auteur": "Cand",
         "auteur_type": "candidat", "url": "https://a", "date": "2026", "verifie": True},
        {"candidat": "z", "objet": "solde", "mesure": "m", "montant": -900, "horizon":
         "programme 2022", "auteur": "Inst", "auteur_type": "institut", "url": "https://a",
         "date": "2022", "verifie": True},
        {"candidat": "z", "objet": "solde", "mesure": "m", "min": -30, "max": 10, "auteur": "Exp",
         "auteur_type": "expert", "url": "https://a", "date": "2026", "verifie": True}]})
    f = base_estimations(PROG, saisies)["fourchettes"]["z"]
    assert (f["min"], f["max"]) == (-30, 10)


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
