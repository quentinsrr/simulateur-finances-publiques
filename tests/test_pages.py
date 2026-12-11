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


def _dom(url: str) -> str:
    out = subprocess.run(
        [CHROME, "--headless=new", "--no-sandbox", "--disable-gpu", "--virtual-time-budget=6000",
         "--window-size=1300,1000", "--dump-dom", url],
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
    assert '<svg' in dom and 'aria-label="Barres' in dom
