"""Interface en ligne de commande.

    finsim ingest [--perimetre ID ...] [--sans-decp]   API -> lac Parquet
    finsim export [--out web/data]                     lac -> JSON du frontend
    finsim all                                         les deux
    finsim simuler PERIMETRE [--annee A] [--preset P]  simulation en console (depuis web/data)
    finsim golden                                      régénère tests/fixtures/golden.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from finsim import log
from finsim.apu import ingerer_apu, ingerer_europe
from finsim.carte import ingerer_carte
from finsim.complements import ingerer_complements
from finsim.config import ROOT, load_mapping, load_perimetres, load_presets, load_sources
from finsim.http import HttpClient
from finsim.impots import ingerer_impots
from finsim.insee import ingerer_insee
from finsim.pipeline import Context, exporter, ingerer
from finsim.simulation.engine import appliquer_preset, comparer, projeter

WEB_DATA = ROOT / "web" / "data"
GOLDEN = ROOT / "tests" / "fixtures" / "golden.json"


def _context() -> Context:
    sources = load_sources()
    return Context(
        sources=sources,
        perimetres=load_perimetres(),
        mapping=load_mapping(),
        http=HttpClient(sources.http),
    )


def _md(x: float) -> str:
    return f"{x / 1e6:>14,.1f} M€".replace(",", " ")


def cmd_simuler(args: argparse.Namespace) -> int:
    doc = json.loads((Path(args.data) / "perimetres" / f"{args.perimetre}.json").read_text())
    annee = args.annee or max(doc["baselines"])
    h = appliquer_preset(load_presets()[args.preset], horizon=args.horizon)
    res = comparer(doc["baselines"][str(annee)], int(annee), h)
    ref, sc = res["reference"], res["scenario"]
    print(f"{doc['perimetre']['libelle']} — base {annee} — preset « {args.preset} »")
    entetes = ("solde réf.", "solde scénario", "dette scénario")
    print(f"{'année':<8}{'nature':<12}" + "".join(f"{e:>18}" for e in entetes))
    for i, a in enumerate(sc["annees"]):
        print(f"{a:<8}{sc['nature'][i]:<12}{_md(ref['totaux']['solde'][i])}"
              f"{_md(sc['totaux']['solde'][i])}{_md(sc['totaux']['dette'][i])}")
    if not sc["dette_connue"]:
        print("(encours initial inconnu : la dette affichée est la dette additionnelle cumulée)")
    return 0


def cmd_golden(_: argparse.Namespace) -> int:
    """Cas de référence partagés par les tests Python et JavaScript (parité des moteurs)."""
    baseline = json.loads((ROOT / "tests" / "fixtures" / "baseline_exemple.json").read_text())
    presets = load_presets()
    cas = []
    for nom, preset in presets.items():
        h = appliquer_preset(preset, horizon=6)
        cas.append({"nom": nom, "hypotheses": h.model_dump(),
                    "resultat": projeter(baseline, 2023, h)})
    GOLDEN.write_text(json.dumps({"annee_base": 2023, "baseline": baseline, "cas": cas},
                                 ensure_ascii=False, indent=1) + "\n")
    print(f"{len(cas)} cas écrits dans {GOLDEN.relative_to(ROOT)}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="finsim", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--log-level", default="INFO")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_ing = sub.add_parser("ingest", help="API -> lac Parquet")
    p_ing.add_argument("--perimetre", action="append", help="id, ex. epci-200011773")
    p_ing.add_argument(
        "--sans-decp", action="store_true", help="ne pas charger la commande publique"
    )
    p_exp = sub.add_parser("export", help="lac -> JSON du frontend")
    p_exp.add_argument("--out", default=str(WEB_DATA))
    p_all = sub.add_parser("all", help="ingest puis export")
    p_all.add_argument("--sans-decp", action="store_true")
    p_all.add_argument("--out", default=str(WEB_DATA))
    p_sim = sub.add_parser("simuler", help="simulation en console")
    p_sim.add_argument("perimetre")
    p_sim.add_argument("--annee", type=int)
    p_sim.add_argument("--preset", default="tendanciel")
    p_sim.add_argument("--horizon", type=int, default=5)
    p_sim.add_argument("--data", default=str(WEB_DATA))
    sub.add_parser("golden", help="régénère les cas de parité Python/JS")

    args = parser.parse_args(argv)
    log.configure(args.log_level)

    if args.cmd == "simuler":
        return cmd_simuler(args)
    if args.cmd == "golden":
        return cmd_golden(args)

    ctx = _context()
    with ctx.http:
        echecs: list[str] = []
        if args.cmd in ("ingest", "all"):
            seulement = getattr(args, "perimetre", None)
            echecs = ingerer(ctx, seulement, decp=not args.sans_decp)
            if not seulement:
                if not ingerer_apu(ctx):
                    echecs.append("apu")
                if not ingerer_europe(ctx):
                    echecs.append("europe")
                if not ingerer_insee(ctx):
                    echecs.append("insee")
                if not ingerer_carte(ctx):
                    echecs.append("carte")
                if not ingerer_impots(ctx):
                    echecs.append("impots")
                echecs += ingerer_complements(ctx)
        if args.cmd in ("export", "all"):
            exporter(ctx, Path(args.out), load_presets())
    if echecs:
        print(f"Échecs : {', '.join(echecs)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
