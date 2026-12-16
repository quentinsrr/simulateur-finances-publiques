from finsim.baremes import baremes_ir, en_euros

DOC = {"brackets": [
    {"threshold": {"1945-01-01": {"value": 0}}, "rate": {"1945-01-01": {"value": 0}}},
    {"threshold": {"1953-01-01": {"value": 220000}, "1960-01-01": {"value": 2300},
                   "2000-01-01": {"value": 26600}, "2001-01-01": {"value": 4121}},
     "rate": {"1953-01-01": {"value": 0.1}, "2001-01-01": {"value": 0.075}}}]}


def test_en_euros_selon_la_monnaie():
    assert round(en_euros(655957, 1959), 2) == 1000
    assert round(en_euros(6559.57, 2000), 2) == 1000
    assert en_euros(4121, 2001) == 4121


def test_baremes_ir_annuels_et_bornes():
    b = baremes_ir(DOC, 2030)
    assert max(b) == 2001  # pas d'année au-delà du dernier paramètre connu
    assert b[2000] == [(0.0, 0.0), (round(26600 / 6.55957, 2), 0.1)]
    assert b[2001] == [(0.0, 0.0), (4121.0, 0.075)]
    assert b[1955][1] == (round(220000 / 655.957, 2), 0.1)
