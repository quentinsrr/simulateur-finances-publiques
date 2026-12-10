import io

import duckdb
import httpx
import pyarrow as pa
import pyarrow.parquet as pq
import pytest
import respx
from pydantic import ValidationError

from finsim.config import PerimetreConfig
from finsim.connectors.economie import EconomieConnector
from finsim.connectors.geo import GeoConnector
from finsim.connectors.ods import OdsClient, odsql_any, odsql_str
from finsim.connectors.ofgl import OfglConnector
from finsim.connectors.tabular import TabularConnector
from finsim.referentiel import resoudre

ODS = "https://ods.test/api/explore/v2.1"


# --- Opendatasoft --------------------------------------------------------------------


def test_odsql_echappement():
    assert odsql_str('a"b') == '"a\\"b"'
    assert odsql_any("insee", ["1", "2"]) == '(insee="1" or insee="2")'
    with pytest.raises(ValueError):
        odsql_any("insee", [])


@respx.mock
def test_ods_pagine_jusqua_page_incomplete(http):
    url = f"{ODS}/catalog/datasets/d/records"
    page = lambda n, start: {"total_count": n, "results": [{"i": start + i} for i in range(n)]}  # noqa: E731
    route = respx.get(url).mock(
        side_effect=[httpx.Response(200, json=page(100, 0)), httpx.Response(200, json=page(30, 100))]
    )
    rows = list(OdsClient(http, ODS).records("d", group_by="x"))
    assert len(rows) == 130
    assert route.calls[1].request.url.params["offset"] == "100"


@respx.mock
def test_ods_bascule_sur_export_si_trop_de_lignes(http):
    respx.get(f"{ODS}/catalog/datasets/d/records").mock(
        return_value=httpx.Response(200, json={"total_count": 50_000, "results": []})
    )
    export = respx.get(f"{ODS}/catalog/datasets/d/exports/json").mock(
        return_value=httpx.Response(200, json=[{"a": 1}, {"a": 2}])
    )
    assert list(OdsClient(http, ODS).records("d")) == [{"a": 1}, {"a": 2}]
    assert export.called


# --- OFGL ----------------------------------------------------------------------------


@respx.mock
def test_ofgl_requete_et_validation(http, sources):
    src = sources.sources.ofgl.model_copy(update={"base_url": ODS})
    route = respx.get(f"{ODS}/catalog/datasets/ofgl-base-gfp/records").mock(
        return_value=httpx.Response(200, json={"results": [
            {"annee": 2022, "agregat": "Frais de personnel", "montant": 10.5},
            {"annee": 2018, "agregat": "Hors période", "montant": 1.0},
        ]})
    )
    out = OfglConnector(OdsClient(http, ODS), src).agregats("epci", ["200011773"], [2022, 2023])
    assert [(r.annee, r.agregat) for r in out] == [(2022, "Frais de personnel")]
    params = route.calls[0].request.url.params
    assert 'siren="200011773"' in params["where"]
    assert 'type_de_budget="Budget principal"' in params["where"]
    assert params["group_by"] == "year(exer) as annee,agregat"


@respx.mock
def test_ofgl_rejette_un_enregistrement_invalide(http, sources):
    src = sources.sources.ofgl.model_copy(update={"base_url": ODS})
    respx.get(f"{ODS}/catalog/datasets/ofgl-base-communes/records").mock(
        return_value=httpx.Response(200, json={"results": [{"annee": 2022, "agregat": "x"}]})
    )
    with pytest.raises(ValidationError):
        OfglConnector(OdsClient(http, ODS), src).agregats("commune", ["74012"], [2022])


# --- data.economie (État) ------------------------------------------------------------


@respx.mock
def test_etat_format_large_vers_long(http, sources):
    src = sources.sources.economie.model_copy(update={"base_url": ODS})
    respx.get(f"{ODS}/catalog/datasets/{src.datasets['etat']}/records").mock(
        return_value=httpx.Response(200, json={"results": [
            {"categorie": "Dépenses", "sous_categorie": "BG", "ligne_d_information": "Dépenses de personnel",
             "31_12_2024": 150.0, "31_01_2025": 12.0},
        ]})
    )
    out = EconomieConnector(OdsClient(http, ODS), src).execution_etat([2024, 2025])
    assert [(r.annee, r.agregat, r.montant) for r in out] == [(2024, "Dépenses de personnel", 150.0)]


# --- geo.api et référentiel ----------------------------------------------------------


@respx.mock
def test_resolution_bloc_communal(http):
    geo = GeoConnector(http, "https://geo.test")
    respx.get("https://geo.test/epcis/200011773").mock(
        return_value=httpx.Response(200, json={"code": "200011773", "nom": "CA Test", "population": 100})
    )
    respx.get("https://geo.test/epcis/200011773/communes").mock(
        return_value=httpx.Response(200, json=[
            {"code": "74012", "nom": "B", "siren": "217400126"},
            {"code": "74008", "nom": "A", "siren": "217400084"},
        ])
    )
    p = resoudre(PerimetreConfig(type="bloc_communal", code="200011773"), geo)
    assert p.membres_insee == ["74008", "74012"]
    assert p.siren == ["200011773", "217400126", "217400084"]
    assert p.libelle == "Bloc communal – CA Test"


def test_code_perimetre_invalide_refuse():
    with pytest.raises(ValidationError):
        PerimetreConfig(type="commune", code='74012" or 1=1')


# --- API tabulaire + repli -----------------------------------------------------------

TAB = "https://tabular-api.data.gouv.fr/api"


def _resource(sources):
    return sources.sources.tabular.resources["decp"]


@respx.mock
def test_tabulaire_mode_api_suit_next_et_filtre_prefixe(http, sources, tmp_path):
    rid = _resource(sources).resource_id
    url = f"{TAB}/resources/{rid}/data/"
    respx.get(url, params={"page": "2"}).mock(return_value=httpx.Response(200, json={
        "data": [{"acheteur_id": "21740012600010", "montant": 5}], "links": {}, "meta": {"total": 3}}))
    respx.get(url).mock(return_value=httpx.Response(200, json={
        "data": [{"acheteur_id": "21740012600010", "montant": 10},
                 {"acheteur_id": "99921740012600", "montant": 99}],  # contient sans commencer par
        "links": {"next": f"{url}?page=2"}, "meta": {"total": 3}}))
    con = duckdb.connect()
    mode = TabularConnector(http, sources.sources.tabular, tmp_path).load_filtered(
        con, _resource(sources), "t", "acheteur_id", ["217400126"])
    assert mode == "api"
    assert con.execute("SELECT sum(montant) FROM t").fetchone()[0] == 15


@respx.mock
def test_tabulaire_repli_telechargement_si_non_indexe(http, sources, tmp_path):
    rid = _resource(sources).resource_id
    respx.get(f"{TAB}/resources/{rid}/data/").mock(return_value=httpx.Response(404))
    buf = io.BytesIO()
    pq.write_table(pa.table({"acheteur_id": ["21740012600010", "11111111100000"],
                             "montant": [10.0, 20.0]}), buf)
    respx.get(f"https://www.data.gouv.fr/fr/datasets/r/{rid}").mock(
        return_value=httpx.Response(200, content=buf.getvalue()))
    con = duckdb.connect()
    mode = TabularConnector(http, sources.sources.tabular, tmp_path).load_filtered(
        con, _resource(sources), "t", "acheteur_id", ["217400126"])
    assert mode == "download"
    assert con.execute("SELECT count(*), sum(montant) FROM t").fetchone() == (1, 10.0)


@respx.mock
def test_tabulaire_repli_si_trop_volumineux(http, sources, tmp_path):
    rid = _resource(sources).resource_id
    respx.get(f"{TAB}/resources/{rid}/data/").mock(return_value=httpx.Response(200, json={
        "data": [], "links": {}, "meta": {"total": 10**7}}))
    buf = io.BytesIO()
    pq.write_table(pa.table({"acheteur_id": ["21740012600010"], "montant": [1.0]}), buf)
    dl = respx.get(f"https://www.data.gouv.fr/fr/datasets/r/{rid}").mock(
        return_value=httpx.Response(200, content=buf.getvalue()))
    mode = TabularConnector(http, sources.sources.tabular, tmp_path).load_filtered(
        duckdb.connect(), _resource(sources), "t", "acheteur_id", ["217400126"])
    assert mode == "download" and dl.called
