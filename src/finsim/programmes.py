"""Programmes des candidats à la présidentielle 2027 : chiffrage indépendant de chiffrage2027.fr.

Source : chiffrage2027.fr (Nicolas Langlois d'Estaintot), CC BY 4.0, site non officiel. On lit
l'index publié (``donnees/index.json``), on vérifie l'empreinte sha256 de chaque fichier repris,
puis on garde, par candidat : identité, solde 2032 annoncé et vérifié, trajectoire visée et
mesures phares par thème (``cout_annonce`` : coût positif, économie ou recette négative, Md€).
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
from typing import TYPE_CHECKING, Any

from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

FICHIERS = ("tables/candidats.csv", "tables/mesures_cles.csv", "tables/trajectoires.csv",
            "tables/sources.csv", "tables/situation_depart.csv", "grille.json")


def _num(x: str | None) -> float | None:
    try:
        return float(x) if x not in (None, "") else None
    except ValueError:
        return None


def assembler(f: dict[str, str]) -> list[dict[str, Any]]:
    """Fichiers bruts (texte) -> lignes du lac : une par candidat, contenu en JSON."""
    lire = lambda nom: list(csv.DictReader(io.StringIO(f[nom])))  # noqa: E731
    urls = {s["source_id"]: s["url"] for s in lire("tables/sources.csv")}
    grille = json.loads(f["grille.json"])
    meta = grille.get("meta", {})
    depart = {s["cle"]: s for s in lire("tables/situation_depart.csv")}
    rows = [{"candidat": "_meta", "contenu": json.dumps({
        "date": meta.get("date"), "pib_point_md": meta.get("pib_point_md"),
        "depart": {k: _num(v.get("valeur")) for k, v in depart.items()},
    })}]
    mesures: dict[str, list] = {}
    for m in lire("tables/mesures_cles.csv"):
        srcs = [s.strip() for s in (m.get("sources") or "").split(";") if s.strip()]
        mesures.setdefault(m["candidat_id"], []).append({
            "theme": m["theme"], "intitule": m["intitule"], "cout": _num(m["cout_annonce"]),
            "unite": m.get("unite") or None, "horizon": m.get("horizon") or None,
            "origine": m.get("origine_chiffrage") or None,
            "sources": [urls[s] for s in srcs if urls.get(s)][:3],
        })
    trajs: dict[str, list] = {}
    for t in lire("tables/trajectoires.csv"):
        trajs.setdefault(t["candidat_id"], []).append({
            "annee": int(t["annee"]), "deficit": _num(t["deficit_pct_pib"]),
            "comparateur": t.get("comparateur") or None, "dette": _num(t["dette_pct_pib"])})
    for c in sorted(lire("tables/candidats.csv"), key=lambda c: int(c["ordre"])):
        g = grille.get("candidats", {}).get(c["candidat_id"], {})
        rows.append({"candidat": c["candidat_id"], "contenu": json.dumps({
            "ordre": int(c["ordre"]), "nom": c["nom"], "formation": c["formation"],
            "statut": c["grille_statut"],
            "programme_date": c.get("programme_date") or None,
            "resume": c.get("resume_neutre") or None,
            "solde_annonce": g.get("solde_annonce"), "solde_verifie": g.get("solde_2032"),
            "solde_avec_fragiles": g.get("solde_avec_fragiles"),
            "trajectoire": trajs.get(c["candidat_id"], []),
            "mesures": mesures.get(c["candidat_id"], []),
        })})
    return rows


def ingerer_programmes(ctx: Context) -> bool:
    src = ctx.sources.sources.programmes
    if src is None:
        return True
    index = ctx.http.get_json(src.index_url)
    par_nom = {x["fichier"]: x for x in index["fichiers"]}
    textes = {}
    for nom in FICHIERS:
        brut = ctx.http.get_text(par_nom[nom]["adresse"])
        if hashlib.sha256(brut.encode()).hexdigest() != par_nom[nom].get("sha256"):
            raise ValueError(f"empreinte différente : {nom}")
        textes[nom] = brut
    lake.write_partition(ctx.lake_root, "programmes", {"jeu": "programmes"}, assembler(textes))
    return True


def exporter_programmes(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    try:
        rows = con.execute("SELECT candidat, contenu FROM programmes").fetchall()
    except Exception:
        return None
    if not rows:
        return None
    d = dict(rows)
    meta = json.loads(d.pop("_meta"))
    return {
        "source": "chiffrage2027.fr, Nicolas Langlois d'Estaintot, CC BY 4.0 (site indépendant, "
                  "non officiel)",
        **meta,
        "candidats": sorted(({"id": k, **json.loads(v)} for k, v in d.items()),
                           key=lambda c: c["ordre"]),
    }
