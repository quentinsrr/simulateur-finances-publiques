import duckdb

from finsim.amendements import TEXTES, categorie, exporter_amendements, ligne

NIL = {"@xsi:nil": "true"}


def am(uid, auteur, groupe, etat, sort, mission=None):
    return {"uid": uid, "signataires": {"auteur": {"typeAuteur": auteur,
                                                   "groupePolitiqueRef": groupe or NIL}},
            "cycleDeVie": {"etatDesTraitements": {"etat": {"libelle": etat}},
                           "sort": sort or NIL, "dateDepot": "2025-10-15"},
            "pointeurFragmentTexte": {"missionVisee": {"libelleMission": mission}
                                      if mission else NIL}}


def test_textes_et_categories():
    assert TEXTES.match("Projet de loi de finances pour 2026")
    assert TEXTES.match("Projet de loi de financement de la sécurité sociale pour 2026")
    assert not TEXTES.match("Projet de loi de finances de fin de gestion pour 2025")
    assert categorie("Discuté", "Adopté") == "Adopté"
    assert categorie("Irrecevable 40", None) == "Irrecevable (article 40)"
    assert categorie("En traitement", None) == "Sans décision"


def test_export_par_groupe_et_mission():
    rows = [ligne(am("A1", "Député", "PO1", "Discuté", "Adopté", "Santé"), "D", "PLF"),
            ligne(am("A2", "Député", "PO1", "Irrecevable 40", None), "D", "PLF"),
            ligne(am("A3", "Gouvernement", None, "Discuté", "Adopté"), "D", "PLF")]
    assert rows[1]["groupe"] is None or rows[1]["groupe"] == "PO1"
    con = duckdb.connect()
    con.execute("CREATE TABLE t AS SELECT * FROM (VALUES " + ", ".join(
        "(" + ", ".join("NULL" if r[k] is None else f"'{r[k]}'" for k in
                        ("dossier", "titre", "uid", "auteur", "groupe", "etat", "sort",
                         "mission", "date")) + ")" for r in rows)
        + ") v(dossier, titre, uid, auteur, groupe, etat, sort, mission, date)")
    con.execute("CREATE VIEW amendements AS SELECT * FROM t")
    con.execute("CREATE VIEW an_groupes AS SELECT 'PO1' code, 'RN' abrege, "
                "'Rassemblement National' libelle")
    t = exporter_amendements(con)["amendements.json"]["textes"][0]
    assert t["n"] == 3 and t["sorts"] == {"Adopté": 2, "Irrecevable (article 40)": 1}
    assert t["groupes"][0] == {"nom": "RN", "n": 2, "adoptes": 1, "art40": 1}
    assert t["missions"] == [{"nom": "Santé", "n": 1, "adoptes": 1, "art40": 0}]
