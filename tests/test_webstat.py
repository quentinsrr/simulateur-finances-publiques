from finsim.webstat import faits_serie


def test_faits_serie_lit_les_champs_ods():
    rows = [{"time_period": "2025-03-14", "obs_value": "3.41"},
            {"time_period": "2025-03-15", "obs_value": None},
            {"date": "2024", "value": 2.9}]
    f = faits_serie("ecofi-x", "Taux", "PCT", rows)
    assert [(x.annee, x.periode, x.montant) for x in f] == [(2025, "2025-03-14", 3.41),
                                                           (2024, None, 2.9)]
    assert all(x.referentiel == "national" and x.flux == "taux" for x in f)
