"""Registre des sources : cohérence, isolement des échecs, catalogue et garde-fous du site."""

import json
import re
from pathlib import Path

from finsim.config import ROOT
from finsim.registre import JEUX, Jeu, annees, exporter_tout
from finsim.storage import lake

WEB = ROOT / "web"


def test_tables_du_registre_declarees_dans_le_lac():
    noms = [j.nom for j in JEUX]
    assert len(noms) == len(set(noms))
    for j in JEUX:
        assert set(j.tables) <= set(lake.TABLES), j.nom
        for page in j.pages:
            assert (WEB / page).exists(), f"{j.nom} : page {page} introuvable"


def test_annees_heuristique():
    assert annees({"2019": 1, "x": {"2024-03": 2, "annees": ["2010"]}, "annee": 2026}) == {2010, 2019, 2024, 2026}
    assert annees({"code": "2100", "valeur": 2015}) == set()


class _Con:
    """Connexion minimale : aucune vue (pas de journal)."""

    def execute(self, _sql):
        class R:
            def fetchall(self):
                return []
        return R()


def _ecrire(p: Path, d):
    p.write_text(json.dumps(d))


def test_un_export_en_echec_garde_la_version_precedente(tmp_path, monkeypatch):
    def ok(_con, _ctx):
        return {"a.json": {"source": "A", "valeurs": {"2024": 1}}}

    def ko(_con, _ctx):
        raise RuntimeError("API en panne")

    base = dict(ingerer=lambda c: True, tables=(), producteur="p", acces="a", licence="l",
                frequence="f", peremption_jours=30)
    (tmp_path / "b.json").write_text('{"valeurs": {"2020": 1}}')
    (tmp_path / "catalogue.json").write_text(json.dumps({"fichiers": [
        {"fichier": "b.json", "jeu": "b", "maj": "2025-01-01T00:00:00+00:00", "annees": [2020, 2020]}]}))
    monkeypatch.setattr("finsim.registre.JEUX", (Jeu("a", exporter=ok, **base), Jeu("b", exporter=ko, **base)))
    cat = exporter_tout(_Con(), None, tmp_path, _ecrire)
    par = {f["fichier"]: f for f in cat["fichiers"]}
    assert par["a.json"]["statut"] == "ok" and par["a.json"]["annees"] == [2024, 2024]
    assert par["b.json"]["statut"] == "inchange" and par["b.json"]["maj"] == "2025-01-01T00:00:00+00:00"
    assert json.loads((tmp_path / "b.json").read_text()) == {"valeurs": {"2020": 1}}


def test_fichiers_appeles_par_les_pages_existent():
    appels = set()
    for js in (WEB / "js").glob("*.js"):
        appels |= set(re.findall(r'getJSON\(\s*[`"](data/[^`"$]+\.json)[`"]', js.read_text()))
    manquants = [a for a in sorted(appels) if not (WEB / a).exists()]
    assert not manquants, manquants


def test_poids_des_donnees():
    # Chaque page ne charge que ses fichiers : au-delà de 1,5 Mo, scinder le JSON ou l'agréger.
    lourds = {p.name: p.stat().st_size for p in (WEB / "data").glob("*.json") if p.stat().st_size > 1_500_000}
    assert not lourds, lourds
    # data/bundle.js (tout, pour l'ouverture depuis le disque) : surveiller sa croissance
    assert (WEB / "data" / "bundle.js").stat().st_size < 8_000_000
