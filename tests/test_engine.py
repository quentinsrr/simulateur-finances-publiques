import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from finsim.config import load_presets
from finsim.simulation.engine import Hypotheses, appliquer_preset, comparer, projeter

GOLDEN = Path(__file__).parent / "fixtures" / "golden.json"


def test_annee_de_base_reelle_inchangee(baseline_exemple):
    r = projeter(baseline_exemple, 2023, Hypotheses(chocs={"personnel": 0.5}))
    assert r["nature"][0] == "reel" and set(r["nature"][1:]) == {"projection"}
    for lg in baseline_exemple["lignes"]:
        assert r["lignes"][lg["code"]][0] == lg["montant"]  # les leviers ne touchent pas le réel


def test_identite_de_dette(baseline_exemple):
    r = projeter(baseline_exemple, 2023, Hypotheses(horizon=8))
    t = r["totaux"]
    for i in range(1, 9):
        assert t["dette"][i] == pytest.approx(t["dette"][i - 1] - t["solde"][i])
        assert t["solde"][i] == pytest.approx(t["recettes"][i] - t["depenses"][i])


def test_sans_levier_scenario_egal_reference(baseline_exemple):
    c = comparer(baseline_exemple, 2023, Hypotheses())
    assert all(e == 0 for e in c["ecarts"]["solde"])


def test_relance_investissement_degrade_solde_et_alourdit_interets(baseline_exemple):
    c = comparer(baseline_exemple, 2023, Hypotheses(chocs={"investissement": 0.25}))
    assert all(e < 0 for e in c["ecarts"]["solde"][1:])
    assert all(e > 0 for e in c["ecarts"]["dette"][1:])
    cf_ref = c["reference"]["lignes"]["charges_financieres"]
    cf_sc = c["scenario"]["lignes"]["charges_financieres"]
    assert cf_sc[-1] > cf_ref[-1]  # la dette additionnelle coûte le taux marginal


def test_hausse_fiscale_ameliore_epargne(baseline_exemple):
    c = comparer(baseline_exemple, 2023, Hypotheses(chocs={"fiscalite": 0.05}))
    assert all(e > 0 for e in c["ecarts"]["epargne_brute"][1:])


def test_dette_inconnue_donne_dette_additionnelle(baseline_exemple):
    b = {**baseline_exemple, "encours_dette": None}
    r = projeter(b, 2023, Hypotheses())
    assert r["dette_connue"] is False and r["totaux"]["dette"][0] == 0
    assert all(x is None for x in r["totaux"]["capacite_desendettement"])


def test_levier_inconnu_signale(baseline_exemple):
    r = projeter(baseline_exemple, 2023, Hypotheses(chocs={"inexistant": 0.1}))
    assert r["leviers_ignores"] == ["inexistant"]


def test_hypotheses_bornees():
    with pytest.raises(ValidationError):
        Hypotheses(inflation=0.5)
    with pytest.raises(ValidationError):
        Hypotheses(chocs={"personnel": -1.0})
    with pytest.raises(ValidationError):
        Hypotheses(parametre_inconnu=1)


def test_tous_les_presets_sont_valides():
    for nom, preset in load_presets().items():
        assert isinstance(appliquer_preset(preset), Hypotheses), nom


def test_determinisme_et_golden_a_jour():
    """Le moteur reproduit les cas de référence partagés avec le JS (sinon : finsim golden)."""
    g = json.loads(GOLDEN.read_text())
    for cas in g["cas"]:
        r = projeter(g["baseline"], g["annee_base"], Hypotheses(**cas["hypotheses"]))
        assert r == cas["resultat"], cas["nom"]
