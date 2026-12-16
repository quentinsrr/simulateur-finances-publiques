from finsim.ircom import code_insee, faits_ircom, millesimes


def test_code_insee():
    assert code_insee("010", "004") == "01004"
    assert code_insee("2A0", "004") == "2A004"
    assert code_insee("971", "101") == "97101"


def test_faits_ircom_garde_les_totaux_et_ignore_le_secret():
    lignes = [[None, "Dép.", "Commune"],
              [None, "330", "063", "Bordeaux", "Total", "100", "3000", "250", "52"],
              [None, "330", "063", "Bordeaux", "0 à 10 000", "10", "50", "0", "n.c."],
              [None, "010", "001", "X", "Total", "5", "n.c.", "1", "n.c."]]
    f = {(x.perimetre, x.code): x.montant for x in faits_ircom(2024, lignes)}
    assert f[("commune:33063", "rfr")] == 3_000_000 and f[("commune:33063", "imposes")] == 52
    assert ("commune:01001", "rfr") not in f and len(f) == 6


def test_millesimes():
    res = [{"url": "https://x/ircom-2025-revenus-2024.zip"}, {"url": "https://x/a.xlsx"}]
    assert millesimes(res) == {2024: "https://x/ircom-2025-revenus-2024.zip"}
