import json

from finsim.programmes import assembler


def test_assembler_un_candidat():
    f = {
        "tables/sources.csv": "source_id,url\nS1,https://x.fr\n",
        "tables/situation_depart.csv": "cle,valeur\ndette_pct_pib,119\n",
        "tables/mesures_cles.csv": "candidat_id,theme,intitule,cout_annonce,origine_chiffrage,"
                                   "sources,horizon,unite\nc1,Retraites,Age,-20,candidat,S1 ; S9,,Md€\n",
        "tables/trajectoires.csv": "candidat_id,annee,deficit_pct_pib,comparateur,dette_pct_pib\n"
                                   "c1,2032,2.5,<,\n",
        "tables/candidats.csv": "candidat_id,ordre,nom,formation,grille_statut\nc1,1,A,P,grille\n",
        "grille.json": json.dumps({"meta": {"date": "d"}, "candidats": {"c1": {"solde_2032": -5}}}),
    }
    meta, c = assembler(f)
    assert json.loads(meta["contenu"])["depart"] == {"dette_pct_pib": 119.0}
    x = json.loads(c["contenu"])
    assert x["solde_verifie"] == -5 and x["mesures"][0]["cout"] == -20.0
    assert x["mesures"][0]["sources"] == ["https://x.fr"] and x["trajectoire"][0]["dette"] is None
