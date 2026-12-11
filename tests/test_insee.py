"""Insee (BDM, SDMX-ML) : décodage des séries et ingestion idempotente."""

import httpx
import respx

from finsim.config import PerimetresConfig
from finsim.insee import exporter_insee, ingerer_insee, parse_sdmx
from finsim.pipeline import Context
from finsim.storage import lake

XML = """<?xml version="1.0" encoding="UTF-8"?>
<message:StructureSpecificData xmlns:message="http://www.sdmx.org/resources/sdmxml/schemas/v2_1/message">
 <message:DataSet>
  <Series IDBANK="011779992" UNIT_MULT="6">
   <Obs TIME_PERIOD="2024" OBS_VALUE="2935236"/>
   <Obs TIME_PERIOD="1949" OBS_VALUE="13142"/>
   <Obs TIME_PERIOD="2025" OBS_VALUE="NaN"/>
  </Series>
 </message:DataSet>
</message:StructureSpecificData>"""


def test_parse_sdmx_applique_unit_mult_et_ignore_les_vides():
    assert parse_sdmx(XML) == {2024: 2_935_236e6, 1949: 13_142e6}


@respx.mock
def test_ingestion_et_export_insee(tmp_path, sources, mapping, http):
    respx.get(url__regex=r".*/SERIES_BDM/.*").mock(return_value=httpx.Response(200, text=XML))
    ctx = Context(sources=sources, perimetres=PerimetresConfig(annees=[2024], perimetres=[{"type": "etat", "code": "FR"}]),
                  mapping=mapping, http=http, data_dir=tmp_path)
    assert ingerer_insee(ctx) is True
    assert ingerer_insee(ctx) is True  # idempotent
    out = exporter_insee(lake.connect(tmp_path / "db.duckdb", ctx.lake_root))
    assert out["pib"] == {"1949": 13_142e6, "2024": 2_935_236e6}
    assert set(out) >= {"pib", "prix_pib", "source"}
