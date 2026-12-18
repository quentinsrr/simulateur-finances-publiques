"""Loyers d'annonce par commune : éditions de la Carte des loyers (ministère, ANIL).

Ingestion : table ``loyers`` (edition, type, insee, nom, dep, loyer, nbobs), une partition par
édition et par type de logement de ``config/loyers.yml`` ; un fichier en échec garde sa partition.
Export : ``web/data/loyers.json`` (France et départements, moyennes pondérées par le nombre
d'annonces de chaque commune) et ``web/data/loyers/<dep>.json`` (communes, chargé à la demande).
"""

from __future__ import annotations

import csv
import io
import logging
from typing import TYPE_CHECKING, Any

from finsim.config import load_loyers
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
TYPES = ("appartement", "maison")
SOURCE = ("Ministère de la Transition écologique et ANIL, Carte des loyers : loyers d'annonce "
          "prédits par commune, charges comprises, en euros par m²")


def _nombre(v: str) -> float | None:
    v = (v or "").strip().replace(",", ".")
    try:
        return float(v)
    except ValueError:
        return None


def parse_loyers(contenu: bytes) -> list[dict[str, Any]]:
    """Lignes d'un fichier de la Carte des loyers (édition 2018 ou suivantes)."""
    for enc in ("utf-8", "cp1252"):
        try:
            texte = contenu.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    out = []
    for r in csv.DictReader(io.StringIO(texte), delimiter=";"):
        code = (r.get("INSEE_C") or r.get("INSEE") or "").strip()
        loyer = _nombre(r.get("loypredm2", ""))
        if not code or loyer is None:
            continue
        nb = _nombre(r.get("nbobs_com") or r.get("NBobs_commune") or "")
        out.append({"insee": code.zfill(5), "nom": (r.get("LIBGEO") or "").strip(),
                    "dep": (r.get("DEP") or "").strip().zfill(2), "loyer": loyer,
                    "nbobs": int(nb or 0)})
    return out


def ingerer_loyers(ctx: Context) -> list[str]:
    echecs = []
    for e in load_loyers().editions:
        for t in TYPES:
            url = getattr(e, t)
            try:
                dest = ctx.cache_dir / "loyers" / f"{e.annee}-{t}.csv"
                ctx.http.download(url, dest)
                rows = parse_loyers(dest.read_bytes())
                if len(rows) < 30000:
                    raise ValueError(f"{len(rows)} communes seulement")
            except Exception as exc:
                log_event(log, "loyers.failed", logging.ERROR, edition=e.annee, type=t,
                          error=str(exc)[:300])
                echecs.append(f"{e.annee}-{t}")
                continue
            lake.write_partition(ctx.lake_root, "loyers", {"edition": str(e.annee), "type": t},
                                 [{**r, "edition": e.annee, "type": t} for r in rows])
    return echecs


def _moyenne(lignes: list[tuple[float, int]]) -> float | None:
    """Moyenne pondérée par le nombre d'annonces ; simple si aucune annonce."""
    if not lignes:
        return None
    poids = sum(n for _, n in lignes)
    if poids == 0:
        return sum(v for v, _ in lignes) / len(lignes)
    return sum(v * n for v, n in lignes) / poids


def exporter_loyers(con: duckdb.DuckDBPyConnection) -> dict[str, Any]:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "loyers" not in vues:
        return {}
    eds = [str(e.annee) for e in load_loyers().editions]
    rows = con.execute(
        "SELECT CAST(edition AS VARCHAR), type, insee, any_value(nom), any_value(dep), "
        "max(loyer), max(nbobs) FROM loyers GROUP BY ALL ORDER BY 1"
    ).fetchall()
    communes: dict[str, dict[str, Any]] = {}
    agreg: dict[tuple[str, str, str], list[tuple[float, int]]] = {}
    for ed, t, code, nom, dep, loyer, nb in rows:
        if ed not in eds or t not in TYPES:
            continue
        c = communes.setdefault(code, {"nom": nom, "dep": dep, **{x: {} for x in TYPES}, "n": 0})
        c[t][ed] = loyer
        c["nom"], c["dep"] = nom, dep  # libellé de l'édition la plus récente
        if t == "appartement" and ed == eds[-1]:
            c["n"] = nb
        agreg.setdefault((dep, t, ed), []).append((loyer, nb))
        agreg.setdefault(("FR", t, ed), []).append((loyer, nb))
    r2 = lambda v: None if v is None else round(v, 2)  # noqa: E731
    serie = lambda dep, t: {ed: r2(_moyenne(agreg.get((dep, t, ed), []))) for ed in eds  # noqa: E731
                            if (dep, t, ed) in agreg}
    deps = sorted({c["dep"] for c in communes.values()})
    out: dict[str, Any] = {"loyers.json": {
        "source": SOURCE, "editions": eds,
        "france": {t: serie("FR", t) for t in TYPES},
        "departements": {d: {t: serie(d, t) for t in TYPES} for d in deps},
    }}
    for d in deps:
        out[f"loyers/{d}.json"] = {"dep": d, "editions": eds, "communes": [
            [code, c["nom"], *[[r2(c[t].get(ed)) for ed in eds] for t in TYPES], c["n"]]
            for code, c in sorted(communes.items()) if c["dep"] == d]}
    return out
