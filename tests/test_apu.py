"""Eurostat : décodage JSON-stat, ingestion et export de la vue d'ensemble des APU."""

import httpx
import respx

from finsim.apu import exporter_apu, exporter_europe, ingerer_apu, ingerer_europe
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
    respx.get(f"{BASE}/gov_10a_taxag").mock(return_value=httpx.Response(200, json=jsonstat(
        {"unit": ["MIO_EUR"], "sector": ["S1311", "S1314"], "na_item": ["D211"], "time": ["2024"]},
        {"0": 97.0, "1": 57.0})))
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
    assert out["impots"]["S1314"]["D211"] == {"2024": 57.0}


@respx.mock
def test_un_jeu_eurostat_en_echec_est_signale(tmp_path, sources, mapping, http):
    respx.get(f"{BASE}/gov_10a_exp").mock(return_value=httpx.Response(400, json={"error": "x"}))
    respx.get(f"{BASE}/gov_10a_main").mock(return_value=httpx.Response(200, json=jsonstat({"time": ["2024"]}, {})))
    respx.get(f"{BASE}/tps00001").mock(return_value=httpx.Response(200, json=jsonstat({"time": ["2024"]}, {})))
    respx.get(f"{BASE}/gov_10q_ggdebt").mock(return_value=httpx.Response(200, json=jsonstat({"time": ["2024"]}, {})))
    respx.get(f"{BASE}/gov_10a_taxag").mock(return_value=httpx.Response(200, json=jsonstat({"time": ["2024"]}, {})))
    ctx = Context(sources=sources, perimetres=PerimetresConfig(annees=[2024], perimetres=[{"type": "etat", "code": "FR"}]),
                  mapping=mapping, http=http, data_dir=tmp_path)
    assert ingerer_apu(ctx) is False


@respx.mock
def test_comparaison_europeenne(tmp_path, sources, mapping, http):
    def pays(dim, code):
        return httpx.Response(200, json=jsonstat(
            {"geo": ["DE", "FR"], dim: [code], "time": ["2024"]}, {"0": 48.0, "1": 57.0},
            labels={"geo": {"DE": "Allemagne", "FR": "France"}}))
    respx.get(f"{BASE}/gov_10a_exp").mock(return_value=pays("cofog99", "TOTAL"))
    respx.get(f"{BASE}/gov_10a_main").mock(return_value=pays("na_item", "TE"))
    respx.get(f"{BASE}/gov_10dd_edpt1").mock(return_value=pays("na_item", "GD"))
    vide = httpx.Response(200, json=jsonstat({"time": ["2024"]}, {}))
    for jeu in ("spr_pns_ben", "spr_exp_pens", "demo_pjanind", "nama_10_pc", "irt_lt_mcby_a",
                "educ_uoe_fini04"):
        respx.get(f"{BASE}/{jeu}").mock(return_value=vide)
    respx.get(f"{BASE}/irt_lt_mcby_m").mock(return_value=httpx.Response(200, json=jsonstat(
        {"geo": ["FR"], "time": ["2026-10", "2026-11"]}, {"0": 3.4, "1": 3.5})))
    ctx = Context(sources=sources, perimetres=PerimetresConfig(annees=[2024], perimetres=[{"type": "etat", "code": "FR"}]),
                  mapping=mapping, http=http, data_dir=tmp_path)
    assert ingerer_europe(ctx) is True
    out = exporter_europe(lake.connect(tmp_path / "db.duckdb", ctx.lake_root))
    assert out["pays"]["DE"] == "Allemagne"
    assert out["valeurs"]["TE"] == {"DE": {"2024": 48.0}, "FR": {"2024": 57.0}}
    assert out["valeurs"]["GD"]["FR"] == {"2024": 57.0}
    assert out["taux_10ans_mensuel_fr"] == {"2026-10": 3.4, "2026-11": 3.5}
