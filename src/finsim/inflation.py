"""Inflation des ménages : indices des prix de l'Insee par poste et par type de ménage, prix moyens.

Ingestion : table ``inflation`` (requete, idbank, dimensions, titre, periode, valeur), une
partition par requête de ``config/inflation.yml`` ; une requête en échec garde sa partition.
Export : ``web/data/inflation.json``.
"""

from __future__ import annotations

import json
import logging
import re
import xml.etree.ElementTree as ET
from typing import TYPE_CHECKING, Any

from finsim.config import load_inflation
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
DIMS = ("COICOP2018", "PRIX_CONSO", "NATURE", "MENAGES_IPC", "REF_AREA", "FREQ")


def parse_series(xml: str) -> list[dict[str, Any]]:
    """Séries d'un message SDMX-ML (structure specific) : attributs et observations."""
    out = []
    for serie in ET.fromstring(xml).iter():
        if not serie.tag.endswith("Series"):
            continue
        obs = {}
        for o in serie:
            p, v = o.get("TIME_PERIOD"), o.get("OBS_VALUE")
            if p and v not in (None, "", "NaN"):
                obs[p] = float(v)
        if obs:
            out.append({"attrs": dict(serie.attrib), "obs": obs})
    return out


def ingerer_inflation(ctx: Context) -> list[str]:
    cfg = load_inflation()
    echecs = []
    for r in cfg.requetes:
        depuis = r.depuis or cfg.depuis
        try:
            xml = ctx.http.get_text(f"{cfg.base_url}/data/{r.flux}/{r.cle}",
                                    {"startPeriod": str(depuis)})
            series = parse_series(xml)
            if not series:
                raise ValueError("aucune série")
        except Exception as exc:
            log_event(log, "inflation.failed", logging.ERROR, requete=r.nom, error=str(exc)[:300])
            echecs.append(r.nom)
            continue
        rows = [{"requete": r.nom, "idbank": s["attrs"].get("IDBANK", ""),
                 "dims": json.dumps({d: s["attrs"].get(d) for d in DIMS}),
                 "titre": s["attrs"].get("TITLE_FR", ""), "periode": p, "valeur": v}
                for s in series for p, v in s["obs"].items()]
        lake.write_partition(ctx.lake_root, "inflation", {"requete": r.nom}, rows)
    return echecs


def _lib_poste(titre: str) -> str:
    """« … Nomenclature Coicop : 01.1.1 - Céréales … (ND) » -> « Céréales … »."""
    lib = titre.split("Coicop : ")[-1]
    lib = re.sub(r"^[\d.]+\s*-\s*", "", lib)
    return re.sub(r"\s*\((ND|SD|D|S)\)$", "", lib).strip()


def _lib_prix(titre: str) -> tuple[str, str]:
    """« Prix moyens mensuels … en métropole - Gazole (1 litre) » -> (« Gazole », « 1 litre »)."""
    lib = re.sub(r"^.*?métropole\s*-\s*", "", titre.replace("\xa0", " ")).strip()
    m = re.search(r"\(([^()]*)\)\s*$", lib)
    return (lib[: m.start()].strip(), m.group(1)) if m else (lib, "")


def exporter_inflation(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "inflation" not in vues:
        return None
    cfg = load_inflation()
    postes: dict[str, dict[str, Any]] = {}
    regroupements: dict[str, dict[str, Any]] = {}
    menages: dict[str, dict[str, Any]] = {}
    prix: dict[str, dict[str, Any]] = {}
    irl: dict[str, float] = {}
    for req, idbank, dims_json, titre, periode, valeur in con.execute(
        "SELECT requete, idbank, dims, any_value(titre), periode, max(valeur) FROM inflation "
        "GROUP BY requete, idbank, dims, periode ORDER BY periode"
    ).fetchall():
        d = json.loads(dims_json)
        v = round(valeur, 3)
        if req == "postes":
            p = postes.setdefault(d["COICOP2018"], {"lib": _lib_poste(titre), "indice": {},
                                                    "pond": {}})
            p["indice" if d["NATURE"] == "INDICE" else "pond"][periode] = v
        elif req in ("regroupements", "regroupements_mensuels"):
            freq = "annuel" if req == "regroupements" else "mensuel"
            cle = d["PRIX_CONSO"] if d["MENAGES_IPC"] == "ENSEMBLE" else d["MENAGES_IPC"]
            lib = cfg.regroupements.get(cle) or cfg.menages.get(cle, cle)
            if d["MENAGES_IPC"] != "ENSEMBLE":
                lib = f"{lib}, hors tabac"
            regroupements.setdefault(cle, {"lib": lib, "annuel": {}, "mensuel": {}})[freq][
                periode] = v
        elif req == "menages":
            m = d["MENAGES_IPC"]
            menages.setdefault(m, {"lib": cfg.menages.get(m, m), "indice": {}})["indice"][
                periode] = v
        elif req == "prix":
            lib, unite = cfg.prix_libelles.get(d["PRIX_CONSO"]) or _lib_prix(titre)
            e = prix.setdefault(d["PRIX_CONSO"], {"lib": lib, "unite": unite, "idbank": idbank,
                                                  "mensuel": {}})
            e["mensuel"][periode] = v
        elif req == "irl":
            irl[periode] = v
    ordre = {k: i for i, k in enumerate(cfg.menages)}
    return {
        "source": "Insee, indices des prix à la consommation (base 2025) et prix moyens de vente "
                  "au détail, base de données macroéconomiques (BDM)",
        "postes": postes,
        "regroupements": regroupements,
        "menages": dict(sorted(menages.items(), key=lambda kv: ordre.get(kv[0], 999))),
        "prix": prix,
        "irl": irl,
    }
