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
        "tables/mesures.csv": "mesure_id,candidat_id,libelle,sens,regle,fragile,mesure_type_id,"
                              "active\nc1.a,c1,Postes,améliore,confrontée,non,postes,\n"
                              "c1.b,c1,Vieux,améliore,confrontée,non,,non\n"
                              "c1.c,c1,Sans,dégrade,chiffrage de l'auteur,non,,\n",
        "tables/montants_annonces.csv": "mesure_id,niveau_2032_md,exclue,remplace_par\n"
                                        "c1.a,43,,\nc1.b,9,,\n",
    }
    meta, c = assembler(f)
    assert json.loads(meta["contenu"])["depart"] == {"dette_pct_pib": 119.0}
    x = json.loads(c["contenu"])
    assert "solde_verifie" not in x and x["mesures"][0]["cout"] == -20.0
    assert x["lignes"] == [{"id": "c1.a", "libelle": "Postes",
                            "type": "postes", "theme": "emploi public et rémunérations publiques",
                            "annonce": 43.0},
                           {"id": "c1.c", "libelle": "Sans",
                            "type": None, "theme": "autre",
                            "annonce": None}]
    assert x["mesures"][0]["sources"] == ["https://x.fr"] and x["trajectoire"][0]["dette"] is None


def test_poste_des_comptes_publics():
    from finsim.chiffrage import poste
    assert poste("tva_accises", "fiscalité des ménages", "TVA à 5,5 % sur l'énergie") == "D211"
    assert poste("cotisations", "cotisations et CSG", "Baisse des cotisations") == "D61"
    assert poste("impots_entreprises", "fiscalité des entreprises", "Baisse des impôts de production") == "D29"
    assert poste("impots_capital", "fiscalité du patrimoine", "Droits de succession") == "D91"
    assert poste("masse_salariale", "emploi public et rémunérations publiques", "90 000 enseignants") == "GF09"
    assert poste("transferts", "retraites", "Retraite à 62 ans") == "GF10"
    assert poste("non_affecte", "autre", "Plan divers") == "GF01"
