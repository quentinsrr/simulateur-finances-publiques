from finsim.electricite import lire

CSV = ("DATE_DEBUT;DATE_FIN;P_SOUSCRITE;PART_FIXE_HT;PART_FIXE_TTC;PART_VARIABLE_HT;"
       "PART_VARIABLE_TTC\r\n"
       "23/07/2012;31/07/2013;6;65,64;82,98;0,0828;0,1263\r\n"
       "01/08/2026;;6;140;190,81;0,13;0,2001\r\n"
       ";;6;;;;\r\n")


def test_lire():
    rows = lire(CSV.encode())
    assert rows == [
        {"debut": "2012-07-23", "fin": "2013-07-31", "kva": 6, "fixe_ttc": 82.98,
         "kwh_ttc": 0.1263},
        {"debut": "2026-08-01", "fin": None, "kva": 6, "fixe_ttc": 190.81, "kwh_ttc": 0.2001}]
