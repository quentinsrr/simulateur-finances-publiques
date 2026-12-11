"""Jobs DREES (protection sociale, santé) et PLF : ingestion simulée puis export."""

import re

import httpx
import respx

from finsim.complements import exporter_complements, ingerer_complements
from finsim.config import PerimetresConfig
from finsim.pipeline import Context
from finsim.storage import lake


def _page(results):
    return httpx.Response(200, json={"total_count": len(results), "results": results})


CPS = [
    {"annee": "2024", "ps_niveau": "1", "ps_code": "E11-2", "ps_lib": "Vieillesse-survie",
     "si_niveau": "0", "si_code": "S0", "regime_nom": "Ensemble", "val": 426700.0},
    {"annee": "2024", "ps_niveau": "1", "ps_code": "E11-2", "ps_lib": "Vieillesse-survie",
     "si_niveau": "2", "si_code": "S13", "regime_nom": "CNAV", "val": 160000.0},
]
SHA = [
    {"annee": 2024, "hc": "HC_0", "hc_lib": "Total", "hc_niv": 0, "hf": "HF_0",
     "hf_lib": "Tous financeurs", "hf_niv": 0, "montant": 342e9},
]
SMB = [
    {"niveau_hierarchique": 0, "categorie": "Solde budgétaire", "sous_categorie": "Solde budgétaire",
     "ligne_d_information": "Solde budgétaire", "30_11_2024": -172e9, "31_12_2024": -155.9e9, "31_01_2025": None},
]
PLF = [
    {"type_mission": "BG", "code_mission": "EA", "mission": "Enseignement scolaire",
     "programme": 140.0, "libelle_programme": "Premier degré", "code_titre": 2.0, "action": "02",
     "libelle_action": "Enseignement élémentaire", "categorie": 22.0, "credits": 2.5e10},
]
CAS = [
    {"code_ligne_de_recette": "YD-1-21", "montant_recettes_plf_2024": "3.0e10", "montant_recettes_plf_2025": "3.1e10"},
    {"code_ligne_de_recette": "YD-1-51", "montant_recettes_plf_2024": "1.0e10", "montant_recettes_plf_2025": "1.1e10"},
]


def _ctx(tmp_path, sources, mapping, http):
    return Context(sources=sources,
                   perimetres=PerimetresConfig(annees=[2024], perimetres=[{"type": "etat", "code": "FR"}]),
                   mapping=mapping, http=http, data_dir=tmp_path)


@respx.mock
def test_ingestion_et_export_complements(tmp_path, sources, mapping, http):
    respx.get(url__regex=r".*305_les-comptes.*/records.*").mock(return_value=_page(CPS))
    respx.get(url__regex=r".*cns_sha/records.*").mock(return_value=_page(SHA))
    respx.get(url__regex=r".*recettes-des-cas.*/records.*").mock(return_value=_page(CAS))
    respx.get(url__regex=r".*plf.*/records.*").mock(return_value=_page(PLF))
    respx.get(url__regex=r".*situations-mensuelles.*/records.*").mock(return_value=_page(SMB))
    ctx = _ctx(tmp_path, sources, mapping, http)
    assert ingerer_complements(ctx) == []
    assert ingerer_complements(ctx) == []  # idempotent : partitions réécrites, pas dupliquées

    out = exporter_complements(lake.connect(tmp_path / "db.duckdb", ctx.lake_root))
    ps = out["protection_sociale.json"]
    assert ps["totaux"]["E11-2"] == {"2024": 426700.0}
    assert ps["detail"]["2024"]["E11-2"] == {"CNAV": 160000.0}
    assert out["sante.json"]["valeurs"]["2024"]["HF_0"]["HC_0"] == 342000.0  # euros -> M€
    lois = out["budget_etat.json"]["lois"]
    assert set(lois) == {str(j.annee) for j in sources.sources.economie.budget_etat}
    ex = out["execution_etat.json"]
    assert ex["lignes"] == [["Solde budgétaire", "Solde budgétaire", "Solde budgétaire", 0]]
    assert ex["mois"] == {"2024-11-30": [-172e9], "2024-12-31": [-155.9e9]}  # mois vides ignorés
    assert lois["2024"] == [["BG", "EA", "Enseignement scolaire", "140", "Premier degré", "2", 2.5e10,
                             "02", "Enseignement élémentaire", "22"]]
    assert out["budget_etat.json"]["pensions"]["2024"] == {"civils": 3.0e10, "militaires": 1.0e10}


@respx.mock
def test_un_job_en_echec_n_arrete_pas_les_autres(tmp_path, sources, mapping, http):
    respx.get(url__regex=r".*305_les-comptes.*").mock(return_value=httpx.Response(404))
    respx.get(url__regex=r".*cns_sha.*").mock(return_value=_page(SHA))
    respx.get(url__regex=r".*recettes-des-cas.*").mock(return_value=_page(CAS))
    respx.get(url__regex=re.compile(r".*plf.*")).mock(return_value=_page(PLF))
    respx.get(url__regex=r".*situations-mensuelles.*").mock(return_value=_page(SMB))
    assert ingerer_complements(_ctx(tmp_path, sources, mapping, http)) == ["protection_sociale"]
