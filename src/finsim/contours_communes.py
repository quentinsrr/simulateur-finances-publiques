"""Contours des communes, projetés en SVG département par département (carte des villes).

Ingestion : contours Etalab simplifiés à 100 m (communes) et arrondissements municipaux de Paris,
Lyon et Marseille (API Géo), dans le cache ; pas de table dans le lac.
Export : ``web/data/contours/<dep>.json`` : ``viewBox`` et chemins SVG par code commune, chargé
à la demande par la page logement.
"""

from __future__ import annotations

import gzip
import json
import logging
import math
from pathlib import Path
from typing import TYPE_CHECKING, Any

from finsim.carte import _anneaux
from finsim.log import get_logger, log_event

if TYPE_CHECKING:
    from finsim.pipeline import Context

log = get_logger(__name__)
URL = ("https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/latest/geojson/"
       "communes-100m.geojson.gz")
ARRONDISSEMENTS = {"75": "75056", "69": "69123", "13": "13055"}
API_ARR = ("https://geo.api.gouv.fr/communes?codeDepartement={dep}&type=arrondissement-municipal"
           "&format=geojson&geometry=contour&fields=code,nom")
LARGEUR = 600


def _fichiers(cache: Path) -> tuple[Path, Path]:
    return cache / "communes-100m.geojson.gz", cache / "arrondissements-municipaux.geojson"


def ingerer_contours(ctx: Context) -> bool:
    communes, arr = _fichiers(ctx.cache_dir)
    try:
        ctx.http.download(URL, communes)
        features = []
        for dep in ARRONDISSEMENTS:
            features += ctx.http.get_json(API_ARR.format(dep=dep))["features"]
        if len(features) < 40:
            raise ValueError(f"{len(features)} arrondissements")
        arr.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
    except Exception as exc:
        log_event(log, "contours.failed", logging.ERROR, error=str(exc)[:300])
        return False
    return True


def dep_de(code: str) -> str:
    return code[:3] if code.startswith("97") else code[:2]


def projeter_dep(features: list[dict[str, Any]]) -> dict[str, Any]:
    """Projection équirectangulaire propre au département, largeur fixe, au demi-pixel."""
    anneaux = {f["properties"]["code"]: _anneaux(f["geometry"]) for f in features}
    noms = {f["properties"]["code"]: f["properties"].get("nom", "") for f in features}
    pts = [p for a in anneaux.values() for r in a for p in r]
    lat0 = (min(p[1] for p in pts) + max(p[1] for p in pts)) / 2
    c = math.cos(math.radians(lat0))
    x0, x1 = min(p[0] for p in pts) * c, max(p[0] for p in pts) * c
    y0, y1 = -max(p[1] for p in pts), -min(p[1] for p in pts)
    k = LARGEUR / (x1 - x0)
    chemins = {}
    for code, rs in anneaux.items():
        d = []
        for r in rs:
            sortie: list[tuple[float, float]] = []
            for lon, lat in r:
                p = (round((lon * c - x0) * k * 2) / 2, round((-lat - y0) * k * 2) / 2)
                if not sortie or p != sortie[-1]:
                    sortie.append(p)
            if len(sortie) >= 3:
                d.append("M" + "L".join(f"{x:g},{y:g}" for x, y in sortie) + "Z")
        if d:
            chemins[code] = {"nom": noms[code], "d": "".join(d)}
    return {"viewBox": f"0 0 {LARGEUR} {math.ceil((y1 - y0) * k)}", "chemins": chemins}


def exporter_contours(cache: Path) -> dict[str, Any]:
    communes, arr = _fichiers(cache)
    if not communes.exists():
        return {}
    feats = json.loads(gzip.decompress(communes.read_bytes()))["features"]
    if arr.exists():
        feats = [f for f in feats if f["properties"]["code"] not in ARRONDISSEMENTS.values()]
        feats += json.loads(arr.read_text())["features"]
    par_dep: dict[str, list[dict[str, Any]]] = {}
    for f in feats:
        # départements seulement : collectivités d'outre-mer (975, 977, 978, 98x) écartées
        if f.get("geometry") and dep_de(f["properties"]["code"]) not in ("97", "975", "977",
                                                                           "978", "98"):
            par_dep.setdefault(dep_de(f["properties"]["code"]), []).append(f)
    return {f"contours/{d}.json": {
        "source": "Etalab, contours administratifs des communes simplifiés à 100 m ; API Géo "
                  "(arrondissements municipaux). Licence Ouverte",
        **projeter_dep(fs)} for d, fs in sorted(par_dep.items())}
