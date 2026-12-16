"""Tests de bout en bout : chaque page servie en HTTP s'affiche sans erreur dans Chrome headless.

Sans Chrome (variable CHROME, google-chrome, chromium ou cache Playwright), le test est ignoré.
"""
import functools
import glob
import http.server
import os
import re
import shutil
import subprocess
import threading
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parents[1] / "web"
# Pages qui dépendent d'un service tiers (API Urssaf) : on vérifie seulement l'absence d'erreur JS
PAGES = sorted(p.name for p in WEB.glob("*.html") if p.name != "essentiel.html")


def _chrome() -> str | None:
    candidats = [os.environ.get("CHROME"), shutil.which("google-chrome"), shutil.which("chromium"),
                 shutil.which("chromium-browser"),
                 *glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome"))]
    return next((c for c in candidats if c and os.path.exists(c)), None)


CHROME = _chrome()
pytestmark = pytest.mark.skipif(CHROME is None, reason="Chrome introuvable")


@pytest.fixture(scope="module")
def serveur():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(WEB))
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def _dom(url: str, taille: str = "1300,1000") -> str:
    out = subprocess.run(
        [CHROME, "--headless=new", "--no-sandbox", "--disable-gpu", "--virtual-time-budget=6000",
         f"--window-size={taille}", "--dump-dom", url],
        capture_output=True, text=True, timeout=90)
    return out.stdout


@pytest.mark.parametrize("page", PAGES)
def test_page_sans_erreur(serveur, page):
    dom = _dom(f"{serveur}/{page}")
    assert "<main" in dom, "page vide"
    erreur = re.search(r'data-erreur-js="([^"]*)"', dom)
    assert not erreur, f"erreur JavaScript : {erreur.group(1)}"
    assert 'class="error"' not in dom
    # Menu généré et titre unique
    assert 'class="site-nav"' in dom
    assert len(re.findall(r"<h1[ >]", dom)) == 1
    # Accessibilité de base : chaque select / input est nommé (label englobant ou aria-label)
    for m in re.finditer(r"<(select|input)\b([^>]*)>", dom):
        attrs = m.group(2)
        if 'type="hidden"' in attrs or "aria-label" in attrs:
            continue
        debut = dom.rfind("<label", 0, m.start())
        fin = dom.rfind("</label>", 0, m.start())
        assert debut > fin, f"champ sans libellé : {m.group(0)[:120]}"


def test_graphiques_et_chiffres_presents(serveur):
    dom = _dom(f"{serveur}/index.html")
    assert dom.count('class="kpi kpi-lien"') >= 6
    assert dom.count('class="cent-row"') >= 8 and 'Mon salaire brut' in dom


@pytest.mark.parametrize("page", PAGES)
def test_pas_de_debordement_sur_mobile(serveur, page):
    """Sur un téléphone (390 px), aucune page ne doit défiler horizontalement : les tableaux larges
    défilent dans leur cadre (.table-wrap), pas la page entière."""
    sep = "&" if "?" in page else "?"
    dom = _dom(f"{serveur}/{page}{sep}audit", taille="390,844")
    m = re.search(r'data-largeur="(\d+)/(\d+)"', dom)
    assert m, "mesure absente"
    assert int(m.group(1)) <= int(m.group(2)), f"débordement horizontal : {m.group(1)} px pour {m.group(2)} px"


def test_recherche_et_fil_d_ariane(serveur):
    dom = _dom(f"{serveur}/index-impots.html")
    assert 'class="recherche-bouton"' in dom and "<dialog" in dom
    assert 'class="fil"' in dom and "Recettes" in dom
    assert 'class="pied-liens"' in dom
