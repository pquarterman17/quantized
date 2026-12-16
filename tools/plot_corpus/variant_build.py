"""Build ONE variant specimen in an owned Origin session and read it back.

Used by ``variant_specimens.py``. Everything recorded in ``oracle.json`` is
Origin's own state: the LabTalk sent, the read-back of the changed property,
``GetPlotType()`` per plot (``read_graph``) and the format-tree nodes that
changed against the family's control.
"""

from __future__ import annotations

import hashlib
import shlex
from pathlib import Path
from typing import Any

from origin_oracle import read_graph
from variant_data import build_sheet
from variant_hist import dump_hist, freq_counts
from variant_types import Family, Read, Variant

# Named controls that run through the same format-tree apply as the variants they
# control (applying a tree restyles the object, so the plain control is not a fair diff).
CONTROL_NAMES = frozenset({"default_applied", "xyam_applied"})


def png_digest(path: Path) -> str:
    """Hash of a PNG's header and image data only: Origin stamps other chunks (time, text)
    that differ between byte-for-byte identical pictures."""
    data = path.read_bytes()
    h = hashlib.sha256()
    pos = 8
    while pos + 8 <= len(data):
        n = int.from_bytes(data[pos : pos + 4], "big")
        kind = data[pos + 4 : pos + 8]
        if kind in (b"IHDR", b"IDAT"):
            h.update(kind + data[pos + 8 : pos + 8 + n])
        pos += 12 + n
    return h.hexdigest()


def tree_path(path: str) -> str:
    return path.strip("/")


def _num(session: Any, token: str) -> tuple[float, str]:
    """A step value: number, ``rgb:R,G,B`` (Origin's own packed colour) or text."""
    if token.startswith("rgb:"):
        r, g, b = token[4:].split(",")
        val = session.ltn(f"color({r},{g},{b})")
        return (0.0 if val is None else val), ""
    if token.startswith("s:"):
        return 0.0, token[2:]
    return float(token), ""


def target(tok: str) -> tuple[int, int]:
    """``-1`` = layer 0's tree, ``P`` = plot P of layer 0, ``L:P`` = plot P of layer L."""
    if ":" in tok:
        il, _, ip = tok.partition(":")
        return int(il), int(ip)
    return 0, int(tok)


def fmt_set(session: Any, page: str, tok: str, path: str, value: str) -> float | None:
    il, ip = target(tok)
    val, text = _num(session, value)
    esc = text.replace('"', "'")
    if len(esc) > 200:  # a long text (a colour map's 1,368 characters) must not ride in one command
        session.lt('string __v$ = "";')
        for i in range(0, len(esc), 200):
            session.lt(f'__v$ = __v$ + "{esc[i : i + 200]}";')
        return session.ltn(f'qz_fmt_set("{page}", {il}, {ip}, "{tree_path(path)}", {val!r}, __v$)')
    return session.ltn(f'qz_fmt_set("{page}", {il}, {ip}, "{tree_path(path)}", {val!r}, "{esc}")')


def fmt_get(session: Any, page: str, tok: str, path: str) -> dict[str, Any]:
    il, ip = target(tok)
    session.lt('string __t$ = ""; ')
    session.lt(f'__t$ = qz_fmt_get("{page}", {il}, {ip}, "{tree_path(path)}")$;')
    raw = session.lts("__t$")
    if raw.startswith("ERR") or "|" not in raw:
        return {"raw": raw, "number": None}
    text, _, num = raw.rpartition("|")
    try:
        number: float | None = float(num)
    except ValueError:
        number = None
    return {"raw": text, "number": number}


def run_read(session: Any, page: str, rd: Read, book: str = "") -> Any:
    if rd.kind == "n":
        return session.ltn(rd.expr)
    if rd.kind == "s":
        return session.lts(rd.expr)
    if rd.kind == "get":
        session.lt("double __g = -987654;")
        session.lt(f"get %C -{rd.expr} __g;")
        v = float(session.app.LTVar("__g"))
        return None if v == -987654 else v
    if rd.kind == "lbox":  # a node under the layer's Histogram node, ``Sub/Tag``
        return {"number": session.ltn(f'qz_lbox_get("{page}", 0, "{rd.expr}")')}
    if rd.kind == "freq":
        col, lo, hi, inc = (float(v) for v in rd.expr.split(","))
        return freq_counts(session, int(col), lo, hi, inc)
    ip, _, path = rd.expr.partition("|")
    return fmt_get(session, page, ip, path)


def run_step(session: Any, page: str, book: str, step: str) -> dict[str, Any]:
    if step.startswith("lbox "):  # qz_box.c: a node under the layer's Histogram node
        _, pairs = step.split(" ", 1)
        il = 0
        code = session.ltn(f'qz_lbox_apply("{page}", {il}, "{pairs}")')
        return {"sent": step, "ok": code == 0, "code": code}
    if step.startswith("fmt "):
        _, ip, path, token = shlex.split(step)
        code = fmt_set(session, page, ip, path, token)
        return {"sent": step, "ok": code == 0, "code": code}
    cmd = step.format(book=book, page=page)
    return {"sent": cmd, "ok": bool(session.lt(cmd))}


def dump_tree(session: Any, page: str, tok: str, dest: Path) -> dict[str, str]:
    """Dump an object's whole format tree to ``dest``; return {path: 'text|num'}."""
    fwd = str(dest.resolve()).replace("\\", "/")
    il, ip = target(tok)
    code = session.ltn(f'qz_fmt_file("{page}", {il}, {ip}, "", "{fwd}")')
    if code != 0 or not dest.exists():
        return {}
    out: dict[str, str] = {}
    for line in dest.read_text(encoding="utf-8", errors="replace").splitlines():
        path, sep, val = line.partition("=")
        if sep:
            out[path] = val
    return out


def tree_changes(base: dict[str, str], now: dict[str, str]) -> dict[str, list[str]]:
    keys = sorted(set(base) | set(now))
    return {
        k: [base.get(k, "<absent>"), now.get(k, "<absent>")]
        for k in keys
        if base.get(k) != now.get(k)
    }


def build_variant(
    session: Any, fam: Family, var: Variant, dest: Path, base_tree: dict[str, dict[str, str]]
) -> dict[str, Any]:
    dest.mkdir(parents=True, exist_ok=True)
    row: dict[str, Any] = {"family": fam.name, "variant": var.name, "note": var.note}
    if var.not_exercised:
        return {**row, "status": "not_exercised", "reason": var.not_exercised}
    spec = var.data or fam.data
    if var.ny is not None:
        spec = type(spec)(spec.kind, var.ny, spec.designations)
    session.app.NewProject()
    book = build_sheet(session, spec)
    cmds = var.base if var.base is not None else fam.base
    sent = [run_step(session, "", book, c) for c in cmds]
    page = str(session.lts('"%H"'))
    made = page != book and session.ltn(f"exist({page}, 3)") == 3
    row.update({"book": book, "page": page, "base_sent": sent})
    if not made:
        return {**row, "status": "failed", "reason": "base commands drew no graph"}
    session.lt(f"win -a {page}; page.active = 1; layer -c; layer.plot = 1;")
    steps = [run_step(session, page, book, s) for s in var.steps]
    row["steps_sent"] = steps
    session.lt(f"win -a {page}; layer -c;")
    reads: dict[str, Any] = {}
    for rd in (*fam.reads, *var.reads):
        session.lt(f"win -a {page}; page.active = 1; layer -c; layer.plot = 1;")
        try:
            reads[rd.key] = run_read(session, page, rd, book)
        except Exception as exc:  # noqa: BLE001 - a failed read is recorded
            reads[rd.key] = {"error": repr(exc)[:120]}
    row["readback"] = reads
    session.lt('string __o$ = ""; ')
    session.lt(f'__o$ = qz_objects("{page}", 0)$;')
    row["layer0_objects"] = session.lts("__o$")
    row["asked"] = var.asked
    row["graph"] = read_graph(session, page)
    row["plot_types"] = sorted(
        {
            p["plot_type"]
            for lay in row["graph"]["layers"]
            for p in lay["plots"]
            if p.get("plot_type")
        }
    )
    trees = {"layer": dump_tree(session, page, "-1", dest / "tree_layer.txt")}
    trees["plot0"] = dump_tree(session, page, "0", dest / "tree_plot0.txt")
    for tok in fam.extra_trees:
        name = "tree_" + tok.replace(":", "_").replace("-", "m") + ".txt"
        if tok.startswith("hist:"):
            trees[tok] = dump_hist(session, page, int(tok[5:]), dest / name)
        else:
            trees[tok] = dump_tree(session, page, tok, dest / name)
    key = f"{fam.name}:{spec.ny}"
    if var is fam.variants[0] or var.name in CONTROL_NAMES:
        base_tree[key] = trees  # a named apply-path control supersedes the first
    ref = base_tree.get(key)
    if ref is not None and ref is not trees:
        row["tree_changes"] = {k: tree_changes(ref[k], trees[k]) for k in trees}
    session.lt(f"win -a {page};")
    fwd = str(dest.resolve()).replace("\\", "/")
    session.lt(f'expGraph type:=png path:="{fwd}" filename:="specimen" overwrite:=replace;')
    row["saved"] = bool(session.app.Save(str((dest / "specimen.opju").resolve())))
    png = dest / "specimen.png"
    row["png"] = png.exists()
    if png.exists():
        digest = png_digest(png)
        if var is fam.variants[0] or var.name in CONTROL_NAMES:
            base_tree[f"{key}:png"] = {"sha": digest}
        ref_png = base_tree.get(f"{key}:png")
        is_control = var is fam.variants[0] or var.name in CONTROL_NAMES
        # None for a control or a family with no control at this column count
        row["png_differs_from_control"] = (
            None if ref_png is None or is_control else ref_png["sha"] != digest
        )
    bad = [s for s in steps if not s["ok"]]
    row["status"] = "ok" if row["saved"] and not bad else "failed"
    if bad:
        row["reason"] = f"step failed: {bad[0]['sent']}"
    row["readback_matches_ask"] = _matches(var.asked, reads)
    return row


def _matches(asked: dict[str, Any], reads: dict[str, Any]) -> dict[str, bool]:
    out: dict[str, bool] = {}
    for key, want in asked.items():
        if isinstance(want, str) and want.startswith("rgb:"):
            continue
        got = reads.get(key)
        got_n = got.get("number") if isinstance(got, dict) else got
        if isinstance(want, (int, float)) and isinstance(got_n, (int, float)):
            out[key] = abs(float(want) - float(got_n)) < 1e-6
        else:
            # an rgb: ask is Origin's own packed colour; the read-back number IS the truth
            out[key] = got_n == want
    return out
