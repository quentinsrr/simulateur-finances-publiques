"""Carte des finances des départements.

Ingestion : agrégats consolidés de l'OFGL par département (table ``departements``) et contours
officiels Etalab (fichier GeoJSON en cache). Export : ``departements.json`` (valeurs) et
``carte_departements.json`` (tracés SVG déjà projetés, pour un affichage sans bibliothèque).
"""

from __future__ import annotations

import json
import logging
import math
from datetime import date
from typing import TYPE_CHECKING, Any

from finsim.connectors.ods import OdsClient, odsql_any
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    from pathlib import Path

    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
LARGEUR = 600.0
# Outre-mer : encarts à gauche de la métropole (x, y, côté)
ENCARTS = {"971": (0, 440, 60), "972": (0, 505, 60), "973": (0, 570, 60), "974": (65, 570, 60),
           "976": (65, 505, 60)}
# Mêmes emplacements pour les régions d'outre-mer (codes région)
ENCARTS_REGIONS = {"01": ENCARTS["971"], "02": ENCARTS["972"], "03": ENCARTS["973"],
                   "04": ENCARTS["974"], "06": ENCARTS["976"]}


def _niveaux(src: Any) -> list[tuple[str, str, str, list[str], str]]:
    """(table, url des contours, jeu OFGL, agrégats, préfixe des champs OFGL) par niveau."""
    out = [("departements", src.contours_url, src.dataset_id, src.agregats, "dep")]
    if src.regions is not None:
        r = src.regions
        out.append(("regions", r.contours_url, r.dataset_id, r.agregats, "reg"))
    return out


def ingerer_carte(ctx: Context) -> bool:
    src = ctx.sources.sources.carte
    if src is None:
        return True
    ok = True
    ods = OdsClient(ctx.http, ctx.sources.sources.ofgl.base_url)
    depuis = date.today().year - src.annees
    for _table, url, _, _, _ in _niveaux(src):
        try:
            ctx.http.download(url, _contours(ctx, url))
        except Exception as exc:
            log_event(log, "carte.contours.failed", logging.ERROR, niveau=_table,
                      error=str(exc)[:300])
            ok = False
    for table, dataset, agregats, pre, plus in _niveaux_tables(src):
        try:
            # exer est une date côté OFGL : on filtre avec year(), pas exer="2024" (HTTP 400)
            where = f"{odsql_any('agregat', agregats)} and year(exer) >= {depuis}{plus}"
            # colonne « dep » : code de la collectivité, quel que soit le niveau
            rows = [
                {"annee": int(str(r["exer"])[:4]), "dep": r[f"{pre}_code"], "nom": r[f"{pre}_name"],
                 "agregat": r["agregat"], "montant": float(r["montant"] or 0),
                 "par_habitant": float(r["euros_par_habitant"] or 0),
                 "population": int(r["ptot"] or 0)}
                for r in ods.records(dataset, where=where)
            ]
            if not rows:
                raise ValueError("aucune ligne")
            lake.write_partition(ctx.lake_root, table, {"jeu": "ofgl"}, rows)
        except Exception as exc:
            log_event(log, "carte.ofgl.failed", logging.ERROR, niveau=table, error=str(exc)[:300])
            ok = False
    return ok


def _niveaux_tables(src: Any) -> list[tuple[str, str, list[str], str, str]]:
    """(table, jeu OFGL, agrégats, préfixe des champs, filtre en plus) par niveau ingéré."""
    out = [(t, d, a, p, "") for t, _, d, a, p in _niveaux(src)]
    if getattr(src, "villes", None) is not None:
        v = src.villes
        out.append(("villes", v.dataset_id, v.agregats, "com", f" and ptot >= {v.population_min}"))
    return out


def _contours(ctx: Context, url: str) -> Path:
    return ctx.cache_dir / url.rsplit("/", 1)[-1]


def _anneaux(geom: dict[str, Any]) -> list[list[list[float]]]:
    if geom["type"] == "Polygon":
        return geom["coordinates"]
    return [anneau for poly in geom["coordinates"] for anneau in poly]


def projeter(features: list[dict[str, Any]],
             encarts: dict[str, tuple[int, int, int]] | None = None) -> dict[str, Any]:
    """Projection équirectangulaire (corrigée de la latitude moyenne), métropole + encarts.
    Les collectivités d'outre-mer hors départements (975, 977, 978, 98x) sont écartées."""
    encarts = ENCARTS if encarts is None else encarts
    features = [f for f in features
                if len(f["properties"]["code"]) == 2 or f["properties"]["code"] in encarts]

    def xy(lon: float, lat: float, lat0: float) -> tuple[float, float]:
        return lon * math.cos(math.radians(lat0)), -lat

    def cadre(codes: list[str], lat0: float) -> tuple[float, float, float, float]:
        pts = [xy(lon, lat, lat0) for f in features if f["properties"]["code"] in codes
               for a in _anneaux(f["geometry"]) for lon, lat in a]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        return min(xs), min(ys), max(xs), max(ys)

    metro = [f["properties"]["code"] for f in features if f["properties"]["code"] not in encarts]
    x0, y0, x1, y1 = cadre(metro, 46.5)
    k = LARGEUR / (x1 - x0)
    hauteur = (y1 - y0) * k
    chemins = {}
    for f in features:
        code = f["properties"]["code"]
        if code in encarts:
            lat0 = next(iter(_anneaux(f["geometry"])))[0][1]
            a0, b0, a1, b1 = cadre([code], lat0)
            ex, ey, cote = encarts[code]
            kk = cote / max(a1 - a0, b1 - b0)

            def tr(lon: float, lat: float, a0=a0, b0=b0, kk=kk, ex=ex, ey=ey, lat0=lat0):
                px, py = xy(lon, lat, lat0)
                return ex + (px - a0) * kk, ey + (py - b0) * kk
        else:
            def tr(lon: float, lat: float):
                px, py = xy(lon, lat, 46.5)
                return 140 + (px - x0) * k, (py - y0) * k
        d = []
        for anneau in _anneaux(f["geometry"]):
            pts = [tr(lon, lat) for lon, lat in anneau]
            d.append("M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in pts) + "Z")
        chemins[code] = {"nom": f["properties"]["nom"], "d": "".join(d)}
    return {"viewBox": f"0 0 {LARGEUR + 150:.0f} {max(hauteur, 640):.0f}", "chemins": chemins}


def exporter_carte(con: duckdb.DuckDBPyConnection, cache_dir: Path,
                   src: Any = None) -> dict[str, Any]:
    out: dict[str, Any] = {}
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    niveaux = _niveaux(src) if src is not None else [
        ("departements", "departements-1000m.geojson", "", [], "dep")]
    if "villes" in vues:
        valeurs_v: dict = {}
        noms_v: dict[str, str] = {}
        for annee, code, nom, agr, montant, ph, pop in con.execute(
            "SELECT annee, dep, nom, agregat, montant, par_habitant, population FROM villes"
        ).fetchall():
            noms_v[code] = nom
            valeurs_v.setdefault(agr, {}).setdefault(str(annee), {})[code] = [
                round(ph, 1), montant, pop]
        out["villes.json"] = {
            "source": "OFGL, comptes consolidés des communes (budget principal + annexes), "
                      "communes de 100 000 habitants et plus",
            "colonnes": ["euros_par_habitant", "montant", "population"],
            "noms": noms_v, "valeurs": valeurs_v,
        }
    for table, url, _, _, _ in niveaux:
        libelle = "départements" if table == "departements" else "régions"
        if table in vues:
            valeurs: dict = {}
            noms: dict[str, str] = {}
            for annee, code, nom, agr, montant, ph, pop in con.execute(
                f"SELECT annee, dep, nom, agregat, montant, par_habitant, population FROM {table}"
            ).fetchall():
                noms[code] = nom
                cellule = valeurs.setdefault(agr, {}).setdefault(str(annee), {})
                cellule[code] = [round(ph, 1), montant, pop]
            out[f"{table}.json"] = {
                "source": f"OFGL, comptes consolidés des {libelle} (budget principal + annexes)",
                "colonnes": ["euros_par_habitant", "montant", "population"],
                "noms": noms, "valeurs": valeurs,
            }
        geo = cache_dir / url.rsplit("/", 1)[-1]
        if geo.exists():
            features = json.loads(geo.read_text())["features"]
            out[f"carte_{table}.json"] = {
                "source": "Etalab, contours administratifs (Licence Ouverte), simplifiés à 1 km",
                **projeter(features, ENCARTS if table == "departements" else ENCARTS_REGIONS),
            }
    return out
