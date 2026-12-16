"""Répartition des pensions de retraite par tranche de 100 € (DREES, échantillon interrégimes).

Le jeu DREES « Distribution des pensions mensuelles » publie un classeur par vague de l'EIR
(2012, 2016, 2020…, tous les quatre ans) : huit tableaux, pension brute ou nette, de droit direct
ou totale (avec réversion), pour tous les retraités ou ceux à carrière complète, par sexe. Les
pièces jointes sont lues telles quelles : une nouvelle vague publiée est reprise sans toucher au
code.
"""

from __future__ import annotations

import re
from collections import defaultdict
from typing import TYPE_CHECKING, Any

from finsim.impots import feuilles_xlsx, lire_xlsx
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

_TRANCHE = re.compile(r"^De (\d+) à (\d+) euros", re.I)
_HAUT = re.compile(r"^(?:Supérieur à|Plus de) (\d+) euros", re.I)


def _nombre(v: Any) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def parse_classeur(contenu: bytes) -> list[dict[str, Any]]:
    """Toutes les distributions d'un classeur EIR : une ligne par tranche, sexe et tableau."""
    rows: list[dict[str, Any]] = []
    for nom in feuilles_xlsx(contenu):
        lignes = lire_xlsx(contenu, nom)
        textes = [" ".join(str(c) for c in r if c) for r in lignes]
        titre = next((t for t in textes if t.strip()), "")
        m = re.search(r"fin (\d{4})", titre)
        if "Distribution" not in titre or not m:
            continue
        annee = int(m.group(1))
        mesure = "nette" if "nette" in titre else "brute"
        pension = "totale" if "totale" in titre else "droit_direct"
        champ = "complete" if "carri" in titre and "complète" in titre else "tous"
        entete = next((r for r in lignes if any(c and "Ensemble" in c for c in r)), None)
        if entete is None:
            continue
        cols = {c.strip(): i for i, c in enumerate(entete) if c and c.strip() in
                ("Femmes", "Hommes", "Ensemble")}
        for r in lignes:
            lib = (r[0] or "").strip() if r else ""
            t, h = _TRANCHE.match(lib), _HAUT.match(lib)
            if not (t or h):
                continue
            bas = int(t.group(1) if t else h.group(1))  # type: ignore[union-attr]
            haut = int(t.group(2)) if t else None
            for sexe, i in cols.items():
                v = _nombre(r[i] if i < len(r) else None)
                if v is not None:
                    rows.append({"annee": annee, "mesure": mesure, "pension": pension,
                                 "champ": champ, "sexe": sexe, "bas": bas, "haut": haut,
                                 "part": v})
    return rows


def ingerer_pensions(ctx: Context) -> bool:
    src = ctx.sources.sources.pensions
    if src is None:
        return True
    url = f"{src.base_url}/catalog/datasets/{src.distribution}/attachments"
    rows: list[dict[str, Any]] = []
    for a in ctx.http.get_json(url).get("attachments", []):
        if a.get("metas", {}).get("mimetype", "").endswith("spreadsheetml.sheet"):
            rows += parse_classeur(ctx.http.get_bytes(a["href"]))
    if not rows:
        return False
    lake.write_partition(ctx.lake_root, "pensions_distrib", {"jeu": "eir"}, rows)
    return True


def exporter_pensions(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "pensions_distrib" not in vues:
        return None
    out: dict = defaultdict(lambda: defaultdict(lambda: {"bas": [], "Femmes": [], "Hommes": [],
                                                         "Ensemble": []}))
    for annee, mesure, pension, champ, bas, f, h, e in con.execute(
        "SELECT annee, mesure, pension, champ, bas, "
        "max(part) FILTER (WHERE sexe = 'Femmes'), max(part) FILTER (WHERE sexe = 'Hommes'), "
        "max(part) FILTER (WHERE sexe = 'Ensemble') "
        "FROM pensions_distrib GROUP BY ALL ORDER BY annee, mesure, pension, champ, bas"
    ).fetchall():
        s = out[str(annee)][f"{mesure}_{pension}_{champ}"]
        s["bas"].append(bas)
        for k, v in (("Femmes", f), ("Hommes", h), ("Ensemble", e)):
            s[k].append(None if v is None else round(v, 3))
    if not out:
        return None
    return {
        "source": "DREES, échantillon interrégimes de retraités (EIR), « Distribution des pensions "
                  "mensuelles » (data.drees, 4178_distribution-des-pensions-mensuelles)",
        "unite": "% des retraités par tranche de 100 € par mois ; dernière tranche ouverte",
        "editions": out,
    }
