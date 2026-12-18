import duckdb
import pytest
import yaml
from pydantic import ValidationError

from finsim.config import CONFIG_DIR, EpargneConfig, load_epargne
from finsim.epargne import _niches


def test_config_valide_et_sourcee():
    c = load_epargne()
    assert c.livrets["livret_a"].taux[-1].taux > 0
    assert c.flat_tax[-1].ir + c.flat_tax[-1].ps == pytest.approx(31.4)
    assert {"140102", "140105"} <= {x for lv in c.livrets.values() for x in lv.niches}


def test_dates_non_triees_refusees():
    brut = yaml.safe_load((CONFIG_DIR / "epargne.yml").read_text(encoding="utf-8"))
    brut["livrets"]["lep"]["taux"].reverse()
    with pytest.raises(ValidationError, match="dates non croissantes"):
        EpargneConfig.model_validate(brut)


def test_niches_parts_sommees_derniere_edition():
    con = duckdb.connect()
    con.execute("CREATE VIEW depenses_fiscales AS SELECT * FROM (VALUES "
                "('140102', 'Exonération des intérêts des livrets A', 807.5, '2026'), "
                "('140102', 'Exonération des intérêts des livrets A - part favorable 10%', 95.0, '2026'), "
                "('140102', 'Exonération des intérêts des livrets A - part défavorable 5%', 47.5, '2026'), "
                "('140102', 'Exonération des intérêts des livrets A', 1.0, '2025'), "
                "('999999', 'Autre', 5.0, '2026')"
                ") t(code, libelle, montant_2024, annee)")
    assert _niches(con, {"140102"}) == [
        {"code": "140102", "lib": "Exonération des intérêts des livrets A", "m": {"2024": 950}}]
