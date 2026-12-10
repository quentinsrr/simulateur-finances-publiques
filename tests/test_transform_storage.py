import duckdb
import pytest

from finsim.storage import lake
from finsim.transform.baseline import build_baseline, normaliser


def test_normalisation_apostrophes_et_casse():
    assert normaliser("Charges de la dette de l’Etat ") == normaliser("charges de la dette de l'etat")


def test_baseline_collectivite_residuels_et_controle(mapping):
    montants = {
        "Impôts et taxes": 60, "Concours de l'Etat": 20, "Subventions reçues et participations": 5,
        "Recettes de fonctionnement": 100, "Recettes d'investissement hors emprunts": 10,
        "Frais de personnel": 40, "Achats et charges externes": 15, "Dépenses d'intervention": 10,
        "Charges financières": 2, "Dépenses de fonctionnement": 80,
        "Dépenses d'investissement hors remb": 35, "Encours de dette": 200,
        "Capacité ou besoin de financement": -5,
    }
    b = build_baseline(montants, mapping.collectivite)
    lignes = {lg["code"]: lg["montant"] for lg in b["lignes"]}
    assert lignes["autres_recettes_fonct"] == 15  # 100 - 60 - 20 - 5
    assert lignes["autres_depenses_fonct"] == 13  # 80 - 40 - 15 - 10 - 2
    assert b["encours_dette"] == 200
    assert b["controle"] == {"solde_recalcule": -5, "solde_source": -5, "ecart": 0}
    assert b["agregats_manquants"] == []


def test_baseline_signale_les_agregats_manquants(mapping):
    b = build_baseline({"Impôts et taxes": 1}, mapping.collectivite)
    assert "Frais de personnel" in b["agregats_manquants"]
    assert b["encours_dette"] is None


def test_partition_idempotente(tmp_path):
    rows = [{"annee": 2023, "agregat": "x", "montant": 1.0}]
    for _ in range(3):  # rejouer le job ne duplique rien
        lake.write_partition(tmp_path, "faits", {"perimetre": "commune-1"}, rows)
    lake.write_partition(tmp_path, "faits", {"perimetre": "commune-2"}, rows * 2)
    con = lake.connect(tmp_path / "db.duckdb", tmp_path)
    assert con.execute(
        "SELECT perimetre, count(*) FROM faits GROUP BY 1 ORDER BY 1"
    ).fetchall() == [("commune-1", 1), ("commune-2", 2)]
    # remplacement : la nouvelle version écrase l'ancienne
    lake.write_partition(tmp_path, "faits", {"perimetre": "commune-2"}, rows)
    assert con.execute("SELECT count(*) FROM faits").fetchone()[0] == 2


def test_partition_refuse_chemin_suspect(tmp_path):
    with pytest.raises(ValueError):
        lake.write_partition(tmp_path, "faits", {"perimetre": "../x"}, [])
    with pytest.raises(ValueError):
        lake.write_partition(tmp_path, "inconnue", {"perimetre": "a"}, [])


def test_duckdb_disponible():
    assert duckdb.connect().execute("SELECT 1").fetchone() == (1,)
