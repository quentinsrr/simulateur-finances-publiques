from finsim.transferts import lignes_apd

CSV = """DONOR,SECTOR,MEASURE,FLOW_TYPE,UNIT_MEASURE,PRICE_BASE,TIME_PERIOD,OBS_VALUE,UNIT_MULT
FRA,_Z,1010,1160,XDC,V,2024,14283.46,6
FRA,_Z,1010,1140,XDC,V,2024,15000,6
FRA,_Z,1010,1160,USD,V,2024,15500,6
FRA,_Z,11002,1160,PT_B5G,V,2024,0.48,0
FRA,_Z,9999,1160,XDC,V,2024,1,6
"""


def test_lignes_apd_garde_equivalent_don_en_euros_et_ratio():
    rows = {(r["poste"], r["annee"]): r["valeur"] for r in lignes_apd(CSV)}
    assert rows == {("1010", 2024): 14283.46, ("PT_RNB", 2024): 0.48}
