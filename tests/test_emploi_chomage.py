from finsim.chomage import lignes as lignes_chomage
from finsim.emploi import lignes as lignes_emploi

XML = """<?xml version="1.0"?><message:StructureSpecificData xmlns:message="m"><message:DataSet>
<Series REF_AREA="D37" CORRECTION="CVS" INDICATEUR="TAUX_CHOMAGE_LOCALISE" IDBANK="1">
<Obs TIME_PERIOD="2025-Q1" OBS_VALUE="6.8"/></Series>
<Series REF_AREA="FR-D976" CORRECTION="CVS" INDICATEUR="TAUX_CHOMAGE_LOCALISE" IDBANK="2">
<Obs TIME_PERIOD="2025-Q1" OBS_VALUE="7.5"/></Series>
<Series REF_AREA="R24" CORRECTION="CVS" INDICATEUR="TAUX_CHOMAGE_LOCALISE" IDBANK="3">
<Obs TIME_PERIOD="2025-Q1" OBS_VALUE="7.0"/></Series>
</message:DataSet></message:StructureSpecificData>"""


def test_chomage_departements_et_france():
    assert lignes_chomage(XML) == [{"zone": "37", "periode": "2025-Q1", "valeur": 6.8},
                                   {"zone": "FR", "periode": "2025-Q1", "valeur": 7.5}]


def test_emploi_lignes():
    r = {"code_commune": "37261", "e2024": 54720, "e2025": 0}
    assert lignes_emploi(r, (2024, 2025)) == [
        {"annee": 2024, "insee": "37261", "effectifs": 54720.0}]
    assert lignes_emploi({"code_commune": None}, (2024,)) == []
