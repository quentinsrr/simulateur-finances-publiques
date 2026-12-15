"""Jobs du pipeline : ingestion (API -> lac Parquet) puis export (lac -> JSON du frontend).

Chaque job est idempotent : il remplace ses partitions et réécrit ses fichiers de sortie.
"""

from __future__ import annotations

import json
import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import duckdb

from finsim.apu import exporter_apu, exporter_europe
from finsim.carte import exporter_carte
from finsim.complements import exporter_complements
from finsim.config import (
    ROOT,
    MappingConfig,
    PerimetresConfig,
    SourcesConfig,
    TabularResource,
    load_hors_po,
)
from finsim.connectors.economie import EconomieConnector
from finsim.connectors.geo import GeoConnector
from finsim.connectors.ods import OdsClient
from finsim.connectors.ofgl import FILTRES, OfglConnector
from finsim.connectors.tabular import TabularConnector
from finsim.http import HttpClient
from finsim.impots import exporter_impots
from finsim.insee import exporter_insee
from finsim.log import get_logger, log_event
from finsim.models import OfglAgregat, Perimetre
from finsim.referentiel import resoudre
from finsim.storage import lake
from finsim.transform.baseline import build_baseline

log = get_logger(__name__)


@dataclass
class Context:
    sources: SourcesConfig
    perimetres: PerimetresConfig
    mapping: MappingConfig
    http: HttpClient
    data_dir: Path = ROOT / "data"

    @property
    def lake_root(self) -> Path:
        return self.data_dir / "lake"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "finsim.duckdb"

    @property
    def cache_dir(self) -> Path:
        return self.data_dir / "cache"


# --- ingestion -------------------------------------------------------------------------


def _sommer(*listes: list[OfglAgregat]) -> list[dict[str, Any]]:
    acc: dict[tuple[int, str], float] = defaultdict(float)
    for liste in listes:
        for r in liste:
            acc[(r.annee, r.agregat)] += r.montant
    return [{"annee": a, "agregat": g, "montant": m} for (a, g), m in sorted(acc.items())]


def extraire_faits(ctx: Context, p: Perimetre) -> tuple[list[dict[str, Any]], str]:
    """Agrégats réels du périmètre pour les années configurées, et la source utilisée."""
    annees = ctx.perimetres.annees
    ofgl_src = ctx.sources.sources.ofgl
    if p.type == "etat":
        eco_src = ctx.sources.sources.economie
        eco = EconomieConnector(OdsClient(ctx.http, eco_src.base_url), eco_src)
        return _sommer(eco.execution_etat(annees)), f"data.economie:{eco_src.datasets['etat']}"

    ofgl = OfglConnector(OdsClient(ctx.http, ofgl_src.base_url), ofgl_src)
    if p.type == "bloc_communal":
        faits = _sommer(
            ofgl.agregats("epci", [p.code], annees),
            ofgl.agregats("commune", p.membres_insee, annees),
        )
        ds = f"{ofgl_src.datasets['epci']}+{ofgl_src.datasets['commune']}"
        return faits, f"ofgl:{ds}"
    faits = _sommer(ofgl.agregats(p.type, [p.code], annees))
    return faits, f"ofgl:{ofgl_src.datasets[FILTRES[p.type][0]]}"


def ingerer(ctx: Context, seulement: list[str] | None = None, decp: bool = True) -> list[str]:
    """Ingère les périmètres configurés. Renvoie la liste des identifiants en échec."""
    geo = GeoConnector(ctx.http, ctx.sources.sources.geo.base_url)
    extrait_le = datetime.now(UTC).isoformat(timespec="seconds")
    resolus: list[Perimetre] = []
    echecs: list[str] = []

    for cfg in ctx.perimetres.perimetres:
        if seulement and cfg.id not in seulement:
            continue
        try:
            p = resoudre(cfg, geo)
            faits, source = extraire_faits(ctx, p)
        except Exception as exc:  # un périmètre en échec n'arrête pas les autres
            log_event(log, "ingest.failed", logging.ERROR, perimetre=cfg.id, error=str(exc))
            echecs.append(cfg.id)
            continue
        part = {"perimetre": p.id}
        lake.write_partition(
            ctx.lake_root,
            "faits",
            part,
            [{**f, "source": source, "extrait_le": extrait_le} for f in faits],
        )
        lake.write_partition(
            ctx.lake_root,
            "perimetres",
            part,
            [
                {
                    **p.model_dump(exclude={"id", "siren", "membres_insee"}),
                    "siren": json.dumps(p.siren),
                    "membres_insee": json.dumps(p.membres_insee),
                    "source": source,
                    "extrait_le": extrait_le,
                }
            ],
        )
        resolus.append(p)
        log_event(log, "ingest.done", perimetre=p.id, faits=len(faits))

    res = ctx.sources.sources.tabular.resources.get("decp")
    if decp and res and res.enabled and resolus:
        try:
            ingerer_commande_publique(ctx, res, resolus)
        except Exception as exc:
            log_event(log, "decp.failed", logging.ERROR, error=str(exc))
            echecs.append("decp")
    return echecs


def ingerer_commande_publique(
    ctx: Context, res: TabularResource, perimetres: list[Perimetre]
) -> None:
    """Marchés notifiés par les acheteurs du périmètre (SIREN = 9 premiers chiffres du SIRET)."""
    cibles = [p for p in perimetres if p.siren]
    prefixes = sorted({s for p in cibles for s in p.siren})
    if not prefixes:
        return
    tab = TabularConnector(ctx.http, ctx.sources.sources.tabular, ctx.cache_dir)
    con = duckdb.connect()
    mode = tab.load_filtered(con, res, "decp_raw", res.buyer_column, prefixes)
    for p in cibles:
        rows = agreger_commande_publique(con, res, p.siren, ctx.perimetres.annees)
        for r in rows:
            r["mode"] = mode
        lake.write_partition(ctx.lake_root, "commande_publique", {"perimetre": p.id}, rows)


def agreger_commande_publique(
    con: duckdb.DuckDBPyConnection, res: TabularResource, siren: list[str], annees: list[int]
) -> list[dict[str, Any]]:
    """Total, nombre de marchés et répartition par titulaire / division CPV, par année."""
    q = lambda c: '"' + c.replace('"', '""') + '"'  # noqa: E731
    cpv = f"left(CAST({q(res.cpv_column)} AS VARCHAR), 2)" if res.cpv_column else "NULL"
    # Sans identifiant de marché, chaque ligne compte pour un marché.
    ident = f"CAST({q(res.id_column)} AS VARCHAR)" if res.id_column else "CAST(rowid AS VARCHAR)"
    sirens = ", ".join(f"'{s}'" for s in siren)  # SIREN validés (9 chiffres) par Perimetre
    con.execute(
        f"""
        CREATE OR REPLACE TEMP VIEW marches AS
        SELECT year(TRY_CAST({q(res.date_column)} AS DATE)) AS annee,
               {ident} AS id_marche,
               TRY_CAST({q(res.amount_column)} AS DOUBLE) AS montant,
               CAST({q(res.supplier_column)} AS VARCHAR) AS titulaire,
               {cpv} AS cpv
        FROM decp_raw
        WHERE left(CAST({q(res.buyer_column)} AS VARCHAR), 9) IN ({sirens})
        """
    )
    filtre = "annee IN (SELECT unnest(?::INTEGER[])) AND montant BETWEEN 0 AND ?"
    params = [annees, res.montant_max]
    totaux = con.execute(
        # Un marché à plusieurs titulaires apparaît sur plusieurs lignes : compté une fois.
        f"SELECT annee, sum(m), count(*) FROM (SELECT annee, id_marche, max(montant) AS m "
        f"FROM marches WHERE {filtre} GROUP BY 1, 2) GROUP BY 1 ORDER BY 1",
        params,
    ).fetchall()

    def top(col: str, annee: int) -> list[dict[str, Any]]:
        return [
            {"nom": n, "montant": round(m, 2), "nb": k}
            for n, m, k in con.execute(
                f"SELECT coalesce({col}, 'Non renseigné'), sum(montant), count(*) FROM marches "
                f"WHERE {filtre} AND annee = ? GROUP BY 1 ORDER BY 2 DESC LIMIT 10",
                [*params, annee],
            ).fetchall()
        ]

    return [
        {
            "annee": a,
            "montant_total": round(m, 2),
            "nb_marches": n,
            "top_titulaires": json.dumps(top("titulaire", a), ensure_ascii=False),
            "top_cpv": json.dumps(top("cpv", a), ensure_ascii=False),
        }
        for a, m, n in totaux
    ]


# --- export vers le frontend -----------------------------------------------------------


def exporter(ctx: Context, out_dir: Path, presets: dict[str, Any]) -> int:
    """Écrit web/data/{index.json, presets.json, perimetres/<id>.json}. Renvoie le nb exporté."""
    con = lake.connect(ctx.db_path, ctx.lake_root)
    tables = {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}
    if "faits" not in tables:
        raise RuntimeError("lac vide : lancer d'abord `finsim ingest`")

    (out_dir / "perimetres").mkdir(parents=True, exist_ok=True)
    apu = exporter_apu(con)
    # Dette de l'État : absente de la situation mensuelle budgétaire, on prend la dette au sens de
    # Maastricht du sous-secteur « administrations centrales » (État + opérateurs), Eurostat.
    dette_etat = (apu or {}).get("dette", {}).get("S1311", {}).get("MIO_EUR", {})
    cur = con.execute("SELECT * FROM perimetres ORDER BY perimetre")
    colonnes = [d[0] for d in cur.description]
    perims = [dict(zip(colonnes, row, strict=True)) for row in cur.fetchall()]
    index = []
    for p in perims:
        pid = p["perimetre"]
        famille = getattr(ctx.mapping, p["famille"])
        faits = con.execute(
            "SELECT annee, agregat, montant FROM faits WHERE perimetre = ? ORDER BY 1, 2", [pid]
        ).fetchall()
        par_annee: dict[int, dict[str, float]] = defaultdict(dict)
        for annee, agregat, montant in faits:
            par_annee[int(annee)][agregat] = montant
        baselines = {}
        for annee, montants in sorted(par_annee.items()):
            b = build_baseline(montants, famille)
            if b["agregats_manquants"]:
                log_event(log, "export.agregats_manquants", logging.WARNING, perimetre=pid,
                          annee=annee, manquants=b["agregats_manquants"])
            if p["famille"] == "etat" and b["encours_dette"] is None and str(annee) in dette_etat:
                b["encours_dette"] = round(dette_etat[str(annee)] * 1e6, 2)
                b["encours_source"] = "Eurostat gov_10q_ggdebt, dette Maastricht S1311"
            baselines[str(annee)] = b

        cp: dict[str, Any] = {}
        if "commande_publique" in tables:
            for a, m, n, tt, tc, mode in con.execute(
                "SELECT annee, montant_total, nb_marches, top_titulaires, top_cpv, mode "
                "FROM commande_publique WHERE perimetre = ? ORDER BY 1",
                [pid],
            ).fetchall():
                cp[str(a)] = {
                    "montant_total": m,
                    "nb_marches": n,
                    "top_titulaires": json.loads(tt),
                    "top_cpv": json.loads(tc),
                    "mode": mode,
                }

        meta = {
            "id": pid,
            "type": p["type"],
            "code": p["code"],
            "libelle": p["libelle"],
            "famille": p["famille"],
            "population": p["population"],
            "annees": sorted(int(a) for a in baselines),
        }
        doc = {
            "perimetre": {**meta, "siren": json.loads(p["siren"]),
                          "membres_insee": json.loads(p["membres_insee"])},
            "source": p["source"],
            "extrait_le": p["extrait_le"],
            "baselines": baselines,
            "commande_publique": cp,
        }
        _write_json(out_dir / "perimetres" / f"{pid}.json", doc)
        index.append(meta)

    _write_json(
        out_dir / "index.json",
        {"genere_le": datetime.now(UTC).isoformat(timespec="seconds"), "perimetres": index},
    )
    _write_json(out_dir / "presets.json", presets)
    if apu is not None:
        _write_json(out_dir / "apu.json", apu)
    for nom, contenu in exporter_carte(con, ctx.cache_dir, ctx.sources.sources.carte).items():
        _write_json(out_dir / nom, contenu)
    macro = exporter_insee(con)
    if macro is not None:
        _write_json(out_dir / "macro.json", macro)
    europe = exporter_europe(con)
    if europe is not None:
        _write_json(out_dir / "europe.json", europe)
    impots = exporter_impots(con)
    if impots is not None:
        impots["hors_po"] = [p.model_dump() for p in load_hors_po().prelevements]
        _write_json(out_dir / "impots.json", impots)
    for nom, contenu in exporter_complements(con).items():
        _write_json(out_dir / nom, contenu)
    _write_bundle(out_dir)
    log_event(log, "export.done", perimetres=len(index), out=str(out_dir))
    return len(index)


def _write_json(path: Path, data: Any) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1, sort_keys=False) + "\n")
    tmp.replace(path)


def _write_bundle(out_dir: Path) -> None:
    """Copie de tous les JSON dans data/bundle.js (window.FINSIM_DATA), pour que les pages
    fonctionne aussi ouvert depuis le disque, où le navigateur interdit fetch()."""
    bundle = {
        f"data/{p.relative_to(out_dir).as_posix()}": json.loads(p.read_text())
        for p in sorted(out_dir.rglob("*.json"))
    }
    tmp = out_dir / "bundle.js.tmp"
    tmp.write_text(
        "// Généré par `finsim export` : ne pas modifier à la main.\n"
        f"window.FINSIM_DATA = {json.dumps(bundle, ensure_ascii=False, separators=(',', ':'))};\n"
    )
    tmp.replace(out_dir / "bundle.js")
