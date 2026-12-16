"""Index des impôts et taxes : trois sources officielles réunies.

- Insee, comptes nationaux, tableau 3.217 « Principaux impôts par catégorie » (milliards d'euros,
  depuis 1995) : les grands prélèvements et le total des prélèvements obligatoires ;
- PLF, Évaluation des voies et moyens tome 1 : la liste des taxes affectées (à un opérateur, une
  caisse de Sécurité sociale, une collectivité…), avec leur rendement et leur référence juridique ;
- PLF, budget vert : la liste des dépenses fiscales (« niches ») et leur coût estimé.

Ingestion : tables ``impots_insee``, ``taxes_affectees``, ``depenses_fiscales``.
Export : ``web/data/impots.json``.
"""

from __future__ import annotations

import io
import logging
import re
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from typing import TYPE_CHECKING, Any

from finsim.connectors.ods import OdsClient
from finsim.log import get_logger, log_event
from finsim.storage import lake

if TYPE_CHECKING:
    import duckdb

    from finsim.pipeline import Context

log = get_logger(__name__)
_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def feuilles_xlsx(contenu: bytes) -> dict[str, str]:
    """Nom de feuille -> fichier XML dans l'archive, dans l'ordre du classeur."""
    z = zipfile.ZipFile(io.BytesIO(contenu))
    rel = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    cibles = {
        r.get("Id"): r.get("Target", "")
        for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    }
    out = {}
    for sh in ET.fromstring(z.read("xl/workbook.xml")).iter(f"{_NS}sheet"):
        cible = cibles.get(sh.get(rel), "").lstrip("/")
        out[sh.get("name", "")] = cible if cible.startswith("xl/") else f"xl/{cible}"
    return out


def lire_xlsx(contenu: bytes, feuille_nom: str | None = None) -> list[list[str | None]]:
    """Une feuille d'un classeur xlsx (la première par défaut), en lignes de textes
    (bibliothèque standard seule)."""
    z = zipfile.ZipFile(io.BytesIO(contenu))
    partages = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(f"{_NS}si"):
            partages.append("".join(t.text or "" for t in si.iter(f"{_NS}t")))
    feuille = (feuilles_xlsx(contenu)[feuille_nom] if feuille_nom is not None
               else sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet"))[0])
    lignes: list[list[str | None]] = []
    for row in ET.fromstring(z.read(feuille)).iter(f"{_NS}row"):
        cellules: dict[int, str | None] = {}
        for c in row.iter(f"{_NS}c"):
            lettres = re.match(r"[A-Z]+", c.get("r", "A"))
            col = 0
            for ch in lettres.group(0) if lettres else "A":
                col = col * 26 + ord(ch) - 64
            v = c.find(f"{_NS}v")
            if c.get("t") == "inlineStr":
                texte = "".join(t.text or "" for t in c.iter(f"{_NS}t"))
            elif v is None:
                texte = None
            elif c.get("t") == "s":
                texte = partages[int(v.text or 0)]
            else:
                texte = v.text
            cellules[col - 1] = texte
        n = int(row.get("r", len(lignes) + 1))
        while len(lignes) < n - 1:  # lignes vides omises dans le XML
            lignes.append([])
        lignes.append([cellules.get(i) for i in range(max(cellules, default=-1) + 1)])
    return lignes


def _nombre(v: Any) -> float | None:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def parse_insee_3217(
    lignes: list[list[str | None]],
) -> tuple[list[dict[str, Any]], dict[int, float]]:
    """Lignes d'impôts (libellé, niveau, catégorie, année, valeur) et total des prélèvements
    obligatoires par année."""
    entete = next(i for i, r in enumerate(lignes) if sum(1 for c in r if c and c.isdigit()) >= 2)
    annees = {j: int(c) for j, c in enumerate(lignes[entete]) if c and c.isdigit()}
    col_lib = min(annees) - 1  # le libellé est dans la colonne qui précède la première année
    rows: list[dict[str, Any]] = []
    po: dict[int, float] = {}
    categorie, fin = "", False
    for ordre, r in enumerate(lignes[entete + 1:]):
        lib = r[col_lib] if col_lib < len(r) else None
        if not lib or not lib.strip():
            continue
        propre = lib.strip()
        if propre.startswith("Prélèvements obligatoires"):
            po = {a: x for j, a in annees.items()
                  if j < len(r) and (x := _nombre(r[j])) is not None}
            break
        if fin:  # après les cotisations : rapprochement comptable, sans nouvel impôt
            continue
        if propre.startswith("Impôts et cotisations susceptibles"):
            fin = True
            continue
        retrait = len(lib) - len(lib.lstrip())
        niveau = 0 if retrait == 0 else 2 if (retrait > 2 or propre.startswith("dont")) else 1
        if niveau == 0:
            categorie = propre
        for j, a in annees.items():
            x = _nombre(r[j]) if j < len(r) else None
            if x is not None:
                rows.append({"ordre": ordre, "libelle": propre, "niveau": niveau,
                             "categorie": categorie, "annee": a, "valeur": x})
    return rows, po


def parse_references(lignes: list[list[str | None]]) -> dict[str, str]:
    """Taxe affectée -> référence juridique, depuis le classeur « voies et moyens » (tome 1)."""
    i = next(i for i, r in enumerate(lignes) if r.count("Libellé") >= 2)
    tete = lignes[i]
    col_lib = [j for j, c in enumerate(tete) if c == "Libellé"][1]
    col_ref = max(j for j, c in enumerate(tete) if c == "Référence juridique")
    refs = {}
    for r in lignes[i + 1:]:
        lib = r[col_lib] if col_lib < len(r) else None
        ref = r[col_ref] if col_ref < len(r) else None
        if lib and ref:
            refs[_cle(lib)] = ref.strip()
    return refs


def _cle(libelle: str) -> str:
    return re.sub(r"\W+", " ", libelle.lower()).strip()


def ingerer_impots(ctx: Context) -> bool:
    src = ctx.sources.sources.impots
    if src is None:
        return True
    ok = True
    try:
        rows, po = parse_insee_3217(lire_xlsx(ctx.http.get_bytes(src.insee_xlsx)))
        if not rows:
            raise ValueError("tableau 3.217 vide")
        lake.write_partition(ctx.lake_root, "impots_insee", {"jeu": "t3217"}, rows + [
            {"ordre": -1, "libelle": "Prélèvements obligatoires", "niveau": -1, "categorie": "",
             "annee": a, "valeur": v} for a, v in sorted(po.items())
        ])
    except Exception as exc:
        log_event(log, "impots.insee_failed", logging.ERROR, error=str(exc)[:300])
        ok = False

    ods = OdsClient(ctx.http, src.base_url)
    try:
        refs: dict[str, str] = {}
        if src.references_xlsx:
            try:
                refs = parse_references(lire_xlsx(ctx.http.get_bytes(src.references_xlsx)))
            except Exception as exc:  # les montants restent utiles sans les références
                log_event(log, "impots.references_failed", logging.WARNING, error=str(exc)[:300])
        a = src.taxes_affectees_annee
        rows = []
        for r in ods.records(src.taxes_affectees):
            taxe = (r.get("empty4") or "").strip()
            if not taxe or taxe == "Libellé":
                continue
            rows.append({
                "code": str(int(r["taxe_affectee"])) if _nombre(r.get("taxe_affectee")) else "",
                "taxe": taxe,
                "beneficiaire": (r.get("empty3") or "").strip(),
                "secteur": (r.get("nature_juridique_du_beneficiaire") or "").strip(),
                "mission": (r.get("rattachement_d_un_operateur") or "").strip(),
                f"montant_{a - 2}": _nombre(r.get("empty5")),
                f"montant_{a - 1}": _nombre(r.get("empty8")),
                f"montant_{a}": _nombre(r.get("empty11")),
                f"plafond_{a}": _nombre(r.get("empty12")),
                "reference": refs.get(_cle(taxe), ""),
            })
        if not rows:
            raise ValueError("liste des taxes affectées vide")
        lake.write_partition(ctx.lake_root, "taxes_affectees", {"annee": str(a)}, rows)
    except Exception as exc:
        log_event(log, "impots.affectees_failed", logging.ERROR, error=str(exc)[:300])
        ok = False

    try:
        a = src.depenses_fiscales_annee
        champs = {
            "execution_2024_cp": f"montant_{a - 2}",
            "lfi_2025_cp_ou_prevision_2025_si_depense_fiscale": f"montant_{a - 1}",
            "plf_2026_cp_ou_prevision_2026_si_depense_fiscale": f"montant_{a}",
        }
        rows, note = [], src.depenses_fiscales_note
        for r in ods.records(src.depenses_fiscales, where='type_depense="Dépenses fiscales"'):
            ligne = {
                "code": str(r.get("code_depense") or ""),
                "libelle": (r.get("libelle") or "").strip(),
                "impot": (r.get("impot_si_depense_fiscale") or "").strip(),
                "mission": (r.get("mission") or "").strip(),
                "note": str(r.get(note) or "") if note else "",
            }
            for k, nom in champs.items():
                ligne[nom] = _nombre(r.get(k))
            rows.append(ligne)
        if not rows:
            raise ValueError("liste des dépenses fiscales vide")
        lake.write_partition(ctx.lake_root, "depenses_fiscales", {"annee": str(a)}, rows)
    except Exception as exc:
        log_event(log, "impots.niches_failed", logging.ERROR, error=str(exc)[:300])
        ok = False
    return ok


# --- export ------------------------------------------------------------------------------


def _vues(con: duckdb.DuckDBPyConnection) -> set[str]:
    return {r[0] for r in con.execute("SELECT view_name FROM duckdb_views()").fetchall()}


def _dicts(con: duckdb.DuckDBPyConnection, sql: str) -> list[dict[str, Any]]:
    cur = con.execute(sql)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r, strict=True)) for r in cur.fetchall()]


def exporter_impots(con: duckdb.DuckDBPyConnection) -> dict[str, Any] | None:
    vues = _vues(con)
    if not vues & {"impots_insee", "taxes_affectees", "depenses_fiscales"}:
        return None
    out: dict[str, Any] = {}
    if "impots_insee" in vues:
        lignes: dict[tuple, dict[str, Any]] = {}
        po: dict[str, float] = {}
        for r in _dicts(con, "SELECT * FROM impots_insee ORDER BY ordre, annee"):
            if r["niveau"] == -1:
                po[str(r["annee"])] = round(r["valeur"], 3)
                continue
            cle = (r["ordre"], r["libelle"])
            ligne = lignes.setdefault(cle, {"lib": r["libelle"], "niv": r["niveau"],
                                            "cat": r["categorie"], "v": {}})
            ligne["v"][str(r["annee"])] = round(r["valeur"], 3)
        annees = sorted({a for ligne in lignes.values() for a in ligne["v"]})
        out["insee"] = {"annees": annees, "po": po, "lignes": list(lignes.values()),
                        "unite": "milliards d'euros"}

    if "taxes_affectees" in vues:
        rows = _dicts(con, "SELECT * FROM taxes_affectees")
        annee = max(int(r["annee"]) for r in rows)
        rows = [r for r in rows if int(r["annee"]) == annee]
        par_taxe: dict[str, dict[str, Any]] = {}
        for r in rows:
            t = par_taxe.setdefault(_cle(r["taxe"]), {
                "lib": r["taxe"], "code": r["code"], "ref": "",
                "benef": [], "m": defaultdict(float)})
            t["ref"] = t["ref"] or r["reference"] or ""
            m = r.get(f"montant_{annee}")
            t["benef"].append({"nom": r["beneficiaire"], "secteur": r["secteur"],
                               "m": None if m is None else round(m)})
            for a in (annee - 2, annee - 1, annee):
                if r.get(f"montant_{a}") is not None:
                    t["m"][str(a)] += r[f"montant_{a}"]
        out["affectees"] = {
            "annee": annee,
            "taxes": sorted(
                ({**t, "m": {a: round(v) for a, v in t["m"].items()}} for t in par_taxe.values()),
                key=lambda t: -(t["m"].get(str(annee)) or 0),
            ),
        }

    if "depenses_fiscales" in vues:
        rows = _dicts(con, "SELECT * FROM depenses_fiscales")
        annee = max(int(r["annee"]) for r in rows)
        par_code: dict[str, dict[str, Any]] = {}
        for r in (r for r in rows if int(r["annee"]) == annee):
            # le budget vert découpe certaines niches en parts (« - part artificialisante 16 % ») :
            # on les réunit pour retrouver le coût de la niche entière
            lib = re.sub(r"\s+-\s+part\b.*$", "", r["libelle"], flags=re.IGNORECASE)
            n = par_code.setdefault(r["code"] or lib, {
                "lib": lib, "code": r["code"], "impot": r["impot"], "mission": r["mission"],
                "note": r["note"], "m": {}})
            for a in (annee - 2, annee - 1, annee):
                v = r.get(f"montant_{a}")
                if v is not None:
                    n["m"][str(a)] = round(n["m"].get(str(a), 0) + v)
        out["niches"] = {"annee": annee, "niches": sorted(
            par_code.values(), key=lambda n: -(n["m"].get(str(annee - 2)) or 0))}
    return out
