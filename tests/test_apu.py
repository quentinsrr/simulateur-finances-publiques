"""Eurostat : décodage JSON-stat, ingestion et export de la vue d'ensemble des APU."""

import httpx
import respx

from finsim.apu import exporter_apu, ingerer_apu
from finsim.config import PerimetresConfig
from finsim.connectors.eurostat import parse_jsonstat
from finsim.pipeline import Context
from finsim.storage import lake

BASE = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data"


def jsonstat(dims: dict[str, list[str]], values: dict[str, float], labels=None) -> dict:
    """Construit un document JSON-stat minimal (ordre des dimensions = ordre du dict)."""
    return {
        "id": list(dims),
        "size": [len(v) for v in dims.values()],
        "dimension": {
            d: {"category": {"index": {c: i for i, c in enumerate(codes)},
                             "label": (labels or {}).get(d, {c: c for c in codes})}}
            for d, codes in dims.items()
        },
        "value": values,
    }


def test_parse_jsonstat_index_plat():
    doc = jsonstat(
        {"sector": ["S13", "S1314"], "cofog99": ["TOTAL", "GF10"], "time": ["2023", "2024"]},
        # index = sector*4 + cofog*2 + time
        {"0": 1.0, "3": 2.0, "7": 3.0},
    )
    obs, _ = parse_jsonstat(doc)
    got = {(o.dims["sector"], o.dims["cofog99"], o.annee): o.valeur for o in obs}
    assert got == {("S13", "TOTAL", 2023): 1.0, ("S13", "GF10", 2024): 2.0, ("S1314", "GF10", 2024): 3.0}


def test_parse_jsonstat_ignore_valeurs_nulles():
    obs, _ = parse_jsonstat(jsonstat({"unit": ["X"], "time": ["2024"]}, {"0": None}))
    assert obs == []


@respx.mock
def test_ingestion_et_export_apu(tmp_path, sources, mapping, http):
    respx.get(f"{BASE}/gov_10a_exp").mock(return_value=httpx.Response(200, json=jsonstat(
        {"unit": ["MIO_EUR"], "sector": ["S13"], "cofog99": ["TOTAL", "GF1002"], "time": ["2023", "2024"]},
        {"0": 1600.0, "1": 1670.0, "3": 392.0},
        labels={"cofog99": {"TOTAL": "Total", "GF1002": "Vieillesse"}},
    )))
    respx.get(f"{BASE}/gov_10a_main").mock(return_value=httpx.Response(200, json=jsonstat(
        {"unit": ["MIO_EUR", "PC_GDP"], "na_item": ["TE"], "time": ["2024"]}, {"0": 1670.0, "1": 57.0})))
    respx.get(f"{BASE}/tps00001").mock(return_value=httpx.Response(200, json=jsonstat(
        {"indic_de": ["JAN"], "time": ["2024"]}, {"0": 68_000_000})))
    # dette trimestrielle : seul le 4e trimestre (fin d'année) est retenu
    respx.get(f"{BASE}/gov_10q_ggdebt").mock(return_value=httpx.Response(200, json=jsonstat(
        {"unit": ["MIO_EUR"], "sector": ["S1313"], "na_item": ["GD"], "time": ["2024-Q3", "2024-Q4"]},
        {"0": 260.0, "1": 265.0})))
    ctx = Context(sources=sources, perimetres=PerimetresConfig(annees=[2024], perimetres=[{"type": "etat", "code": "FR"}]),
                  mapping=mapping, http=http, data_dir=tmp_path)
    assert ingerer_apu(ctx) is True
    assert ingerer_apu(ctx) is True  # idempotent

    out = exporter_apu(lake.connect(tmp_path / "db.duckdb", ctx.lake_root))
    assert out["annees"] == [2023, 2024]
    assert out["depenses"]["S13"]["MIO_EUR"]["GF1002"] == {"2024": 392.0}
    assert out["comptes"]["PC_GDP"]["TE"] == {"2024": 57.0}
    assert out["population"] == {"2024": 68_000_000}
    assert out["libelles"]["GF1002"] == "Vieillesse"
    assert out["dette"]["S1313"]["MIO_EUR"] == {"2024": 265.0}


@respx.mock
def test_un_jeu_eurostat_en_echec_est_signale(tmp_path, sources, mapping, http):
    respx.get(f"{BASE}/gov_10a_exp").mock(return_value=httpx.Response(400, json={"error": "x"}))
    respx.get(f"{BASE}/gov_10a_main").mock(return_value=httpx.Response(200, json=jsonstat({"time": ["2024"]}, {})))
    respx.get(f"{BASE}/tps00001").mock(return_value=httpx.Response(200, json=jsonstat({"time": ["2024"]}, {})))
    respx.get(f"{BASE}/gov_10q_ggdebt").mock(return_value=httpx.Response(200, json=jsonstat({"time": ["2024"]}, {})))
    ctx = Context(sources=sources, perimetres=PerimetresConfig(annees=[2024], perimetres=[{"type": "etat", "code": "FR"}]),
                  mapping=mapping, http=http, data_dir=tmp_path)
    assert ingerer_apu(ctx) is False
