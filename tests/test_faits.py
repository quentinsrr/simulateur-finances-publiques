import pytest

from finsim.faits import Fait, ecrire_faits, somme
from finsim.storage import lake


def _f(**k):
    base = dict(annee=2024, source="s", referentiel="budgetaire", perimetre="commune:1",
                nomenclature="ofgl_agregat", code="X", libelle="x", flux="depense",
                montant=10.0, unite="EUR")
    return Fait(**{**base, **k})


def test_somme_refuse_les_referentiels_meles(tmp_path):
    ecrire_faits(tmp_path, "a", [_f(), _f(referentiel="national", montant=5.0)])
    con = lake.connect(tmp_path / "db.duckdb", tmp_path)
    with pytest.raises(ValueError):
        somme(con, "annee = 2024")
    assert somme(con, "referentiel = 'budgetaire'") == 10.0


def test_consolidation_retire_les_flux_internes(tmp_path):
    ecrire_faits(tmp_path, "a", [_f(), _f(montant=3.0, consolidable=False)])
    con = lake.connect(tmp_path / "db.duckdb", tmp_path)
    assert somme(con, "true") == 13.0
    assert somme(con, "true", consolider=True) == 10.0


def test_champ_inconnu_refuse():
    with pytest.raises(ValueError):
        _f(inconnu=1)
