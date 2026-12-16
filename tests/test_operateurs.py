from finsim.operateurs import lignes


def test_lignes_joint_compte_et_emplois():
    cr = [{"operateur_ou_categorie_d_operateurs_en_nomenclature_2027": "X", "nombre_d_operateurs": 2,
           "cr_total_des_charges_bi_2026": 100.0, "cr_subvention_de_l_etat_bi_2026": 60.0,
           "cr_fiscalite_affectee_bi_2026": None,
           "mission_du_programme_chef_de_file_en_nomenclature_2027": "M"}]
    em = [{"nature_de_ligne": "Catégorie d'operateur", "categorie_d_operateur": "X",
           "emplois_remuneres_par_l_operateur_sous_plafond_lfi_2026": 10.0,
           "emplois_remuneres_par_l_operateur_hors_plafond_lfi_2026": 5.0,
           "emplois_remuneres_par_l_operateur_sous_plafond_plf_2027": 99.0,
           "remuneres_par_l_etat_par_ce_programme_en_lfi_2026": 3},
          {"nature_de_ligne": "Programme", "categorie_d_operateur": "X",
           "emplois_remuneres_par_l_operateur_sous_plafond_lfi_2026": 1000.0}]
    (r,) = lignes(cr, em, 2027)
    assert (r["charges"], r["subvention_etat"], r["fiscalite"]) == (100.0, 60.0, 0.0)
    assert (r["emplois"], r["emplois_etat"], r["nombre"], r["mission"]) == (15.0, 3.0, 2, "M")
