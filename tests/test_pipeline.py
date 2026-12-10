"""Test d'intégration bout en bout : toutes les API sont simulées, rien ne sort sur le réseau."""

import json

import httpx
import respx

from finsim.config import PerimetresConfig, load_presets
from finsim.pipeline import Context, exporter, ingerer

AGREGATS = {
    "Impôts et taxes": 60.0, "Concours de l'Etat": 20.0, "Subventions reçues et participations": 5.0,
    "Recettes de fonctionnement": 100.0, "Recettes d'investissement hors emprunts": 10.0,
    "Frais de personnel": 40.0, "Achats et charges externes": 15.0, "Dépenses d'intervention": 10.0,
    "Charges financières": 2.0, "Dépenses de fonctionnement": 80.0,
    "Dépenses d'investissement hors remb": 35.0, "Encours de dette": 200.0,
    "Capacité ou besoin de financement": -5.0,
}


def _mock_apis():
    respx.get("https://geo.api.gouv.fr/communes/74012").mock(return_value=httpx.Response(
        200, json={"code": "74012", "nom": "Annemasse", "siren": "217400126", "population": 37000}))
    respx.get("https://data.ofgl.fr/api/explore/v2.1/catalog/datasets/ofgl-base-communes/records").mock(
        return_value=httpx.Response(200, json={"results": [
            {"annee": a, "agregat": k, "montant": v} for a in (2022, 2023) for k, v in AGREGATS.items()
        ]}))


@respx.mock
def test_ingestion_puis_export(tmp_path, sources, mapping, http):
    _mock_apis()
    ctx = Context(
        sources=sources,
        perimetres=PerimetresConfig.model_validate(
            {"annees": [2022, 2023], "perimetres": [{"type": "commune", "code": "74012"}]}),
        mapping=mapping,
        http=http,
        data_dir=tmp_path / "data",
    )
    assert ingerer(ctx, decp=False) == []
    assert ingerer(ctx, decp=False) == []  # idempotent : 2e passage sans doublon

    out = tmp_path / "web"
    assert exporter(ctx, out, load_presets()) == 1
    index = json.loads((out / "index.json").read_text())
    assert index["perimetres"][0]["annees"] == [2022, 2023]
    doc = json.loads((out / "perimetres" / "commune-74012.json").read_text())
    assert doc["perimetre"]["libelle"] == "Annemasse"
    b = doc["baselines"]["2023"]
    assert b["controle"]["ecart"] == 0
    assert sum(lg["montant"] for lg in b["lignes"] if lg["sens"] == "recette") == 110
    assert json.loads((out / "presets.json").read_text()).keys() == load_presets().keys()


@respx.mock
def test_un_perimetre_en_echec_n_arrete_pas_les_autres(tmp_path, sources, mapping, http):
    _mock_apis()
    respx.get("https://geo.api.gouv.fr/communes/99999").mock(return_value=httpx.Response(404))
    ctx = Context(
        sources=sources,
        perimetres=PerimetresConfig.model_validate({"annees": [2023], "perimetres": [
            {"type": "commune", "code": "99999"}, {"type": "commune", "code": "74012"}]}),
        mapping=mapping, http=http, data_dir=tmp_path,
    )
    assert ingerer(ctx, decp=False) == ["commune-99999"]
    assert (tmp_path / "lake" / "faits" / "perimetre=commune-74012" / "data.parquet").exists()
