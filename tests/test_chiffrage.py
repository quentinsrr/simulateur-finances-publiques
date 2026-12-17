import pytest

from finsim.chiffrage import (
    Config,
    Regles,
    chiffrer_programmes,
    classer,
    load,
    load_regles,
    risque,
    valeur_fiche,
)


def test_configs_reelles_valides():
    cfg, regles = load(), load_regles()
    for f in cfg.fiches:
        bas, centre, haut = valeur_fiche(f)
        assert 0 <= bas <= centre <= haut, f.id
        assert f.famille is None or f.famille in regles.familles
    for fam in regles.familles.values():
        assert 0 <= fam.conserve[0] <= fam.conserve[1] <= 1
        assert 0 <= fam.multiplicateur[0] <= fam.multiplicateur[1] <= 1.5


def test_classement_commun():
    r = load_regles()
    assert classer("postes_publics Suppression de 800 000 postes", True, r) == "masse_salariale"
    assert classer("Lutte contre la fraude sociale", True, r) == "non_affecte"
    assert classer("isf_retabli ISF rétabli", True, r) == "impots_capital"
    assert classer("Mesure inconnue", True, r) == "non_affecte"
    assert classer("Mesure inconnue", False, r) == "fonctionnement"
    assert risque("Prestations sociales réservées aux Français", r) is not None


REGLES = Regles.model_validate({
    "semi_elasticite_solde": {"min": 0.5, "max": 0.5, "libelle": "s", "source": "x"},
    "familles": {k: {"libelle": k, "conserve": c, "multiplicateur": m, "source_comportement": "x",
                     "source_multiplicateur": "x"}
                 for k, c, m in (("non_affecte", (1, 1), (0, 0)),
                                 ("fonctionnement", (1, 1), (1, 1)),
                                 ("impots_capital", (0.5, 0.5), (0, 0)))},
    "classement": {"non_affecte": ["fraude"], "impots_capital": ["isf"]},
    "incertitude": {"sans_mesure_precise": {"ameliore": (0, 0, 1)},
                    "economie_annoncee": {"ameliore": (0.5, 0.75, 1)},
                    "cout_annonce": {"degrade": (1, 1.15, 1.5)}},
    "risques_juridiques": [{"motif": ["réservées"], "raison": "r", "source": "https://x"}],
})
FICHE = {"id": "f", "libelle": "x", "mesures": ["c.a"], "sens": "degrade",
         "termes": [[{"nom": "a", "min": 10, "max": 20, "source": "s"},
                     {"nom": "b", "min": 0.5, "max": 1, "source": "s"}]]}


def test_meme_calcul_pour_chaque_ligne():
    prog = {"candidats": [{"id": "c", "nom": "C", "lignes": [
        {"id": "c.a", "libelle": "dépense", "annonce": -4},
        {"id": "c.b", "libelle": "fraude", "annonce": 30},
        {"id": "c.c", "libelle": "ISF", "annonce": 8},
        {"id": "c.d", "libelle": "aides réservées", "annonce": 6},
        {"id": "c.e", "libelle": "sans montant", "annonce": None},
    ]}]}
    cfg = Config.model_validate({"assiettes": {}, "fiches": [FICHE]})
    c = chiffrer_programmes(prog, cfg, REGLES)["candidats"][0]
    v = {x["id"]: x for x in c["lignes"]}
    assert v["c.a"]["statique"] == [-20, -11.25, -5]     # fiche : l'annonce est ignorée
    assert v["c.a"]["net"] == [-10, -5.62, -2.5]         # multiplicateur 1, s = 0,5
    assert v["c.b"]["statique"] == [0, 0, 30]            # sans mesure précise
    assert v["c.c"]["comportements"] == [2, 3, 4]        # 8 × [0,5 ; 0,75 ; 1] × 0,5
    assert v["c.d"]["statique"] == [0, 0, 6] and v["c.d"]["risque"] == "r"
    assert c["comportements"][1] == pytest.approx(-11.25 + 0 + 3 + 0, abs=0.06)
    assert [x["id"] for x in c["non_chiffrees"]] == ["c.e"]


def test_ligne_dans_deux_fiches_refusee():
    with pytest.raises(ValueError):
        Config.model_validate({"assiettes": {}, "fiches": [FICHE, {**FICHE, "id": "g"}]})
