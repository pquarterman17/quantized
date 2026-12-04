"""Pie start angle and polar-graph options, measured with Origin (wave 52, ``polar-options``).

One Origin session, ``Origin.Application`` only (``OriginSession``: refuses to start beside another
Origin, kills the exact PID it recorded). Nothing is saved over a corpus file: every page is built
from planted data in a fresh project, and everything goes under ``--out`` (outside the repo).

The format-tree node that holds an option is not known beforehand (LabTalk exposes none for the
pie's start angle, or a polar graph's angular unit, direction and zero), so the run FINDS it: it
dumps the control page's trees, lists every numeric node whose tag matches the option's words,
sets each candidate to several values on a fresh page and exports Origin's own picture. A candidate
that changes the picture is kept (``.png`` + ``.opju`` + a tree diff). The judge is the picture.

    <out>/pie/control/{specimen.opju,specimen.png,tree_plot0.txt,tree_layer.txt}
    <out>/pie/<cand>__<value>/...        only the candidates whose picture differs
    <out>/polar/...                      the same, plus LabTalk range / step variants
    <out>/effects.json                   every try: node, value, picture changed or not

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/polar_pie_specimens.py
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from variant_build import dump_tree, fmt_set, tree_changes  # noqa: E402
from variant_specimens import refuse_out, start  # noqa: E402

DEFAULT_OUT = Path("C:/Users/patri/origin_specimens_w52/polar_pie")
DEADLINE = 90.0
MAX_CANDIDATES = 45  # per tree
BUDGET_S = 2400.0  # the probes stop adding tries after this
PIE_WORDS = re.compile(r"angle|azimuth|ccw|clock|direct|rotat|start|reverse|first", re.I)
POLAR_WORDS = re.compile(
    r"period|unit|angular|clock|direct|orient|rotat|zero|start|radar|origin|offset|begin|reverse|free|angle",
    re.I,
)
PIE_ANGLES = (45.0, 200.0, 300.0)
SMALL = (0.0, 1.0, 2.0, 3.0)
POLAR_VALUES = SMALL + (90.0, 180.0, 270.0)
PIE_VALUES = ((45.0, 200.0, 300.0) + SMALL)


T0 = time.monotonic()


def sheet(s: Any, cols: list[list[Any]], types: tuple[int, ...]) -> str:
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = str(s.lts('"%H"'))
    s.lt(f"wks.ncols = {len(cols)};")
    for i, (col, t) in enumerate(zip(cols, types, strict=True), start=1):
        if isinstance(col[0], str):
            s.lt(f"wks.col{i}.format = 2;")
        s.lt(f"wks.col{i}.type = {t};")
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in col], 0, i - 1)
    s.lt(f"win -a {short}; worksheet -s 1 0 {len(cols)} 0;")
    return short


def spiral(unit: str) -> list[list[Any]]:
    """theta 0..350 in 10 steps, r grows with theta: direction and zero are unmistakable."""
    deg = [10.0 * i for i in range(36)]
    theta = deg if unit == "deg" else [d * math.pi / 180 for d in deg]
    return [theta, [1.0 + 6.0 * d / 360.0 for d in deg]]


def make(s: Any, kind: str, unit: str = "deg", template: str = "Pie") -> str:
    """A fresh project with one graph page of ``kind`` ('pie' or 'polar'); returns its name."""
    s.app.NewProject()
    if kind == "pie":
        book = sheet(s, [["alpha", "beta", "gamma", "delta"], [50.0, 25.0, 15.0, 10.0]], (4, 1))
        s.lt(f"worksheet -p 225 {template};")
    else:
        book = sheet(s, spiral(unit), (4, 1))
        s.lt("worksheet -p 192 Polar;")
    page = str(s.lts('"%H"'))
    if page == book:
        raise RuntimeError(f"no {kind} graph was made")
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    return page


def export(s: Any, page: str, dest: Path) -> str:
    dest.mkdir(parents=True, exist_ok=True)
    s.lt(f"win -a {page};")
    fwd = str(dest.resolve()).replace("\\", "/")
    s.lt(f'expGraph type:=png path:="{fwd}" filename:="specimen" overwrite:=replace;')
    png = dest / "specimen.png"
    return hashlib.sha256(png.read_bytes()).hexdigest() if png.exists() else ""


NOISE = re.compile(r"label|text|title|font|legend|tick|shadow|border|pattern|fill", re.I)
FIRST = re.compile(r"period|unit|clock|direct|zero|radar|start|origin|orient|reverse|free", re.I)


def candidates(tree: dict[str, str], words: re.Pattern[str]) -> list[str]:
    """Numeric nodes matching ``words`` that are no text / tick / fill setting, likeliest first."""
    out = []
    for path, val in tree.items():
        text, _, num = val.rpartition("|")
        try:
            float(num)
        except ValueError:
            continue
        if (words.search(path.rsplit("/", 1)[-1]) or words.search(path)) and not NOISE.search(path):
            out.append(path)
    return sorted(out, key=lambda p: (not FIRST.search(p), p))[:MAX_CANDIDATES]


def record(s: Any, page: str, dest: Path) -> dict[str, Any]:
    layer = dump_tree(s, page, "-1", dest / "tree_layer.txt")
    plot = dump_tree(s, page, "0", dest / "tree_plot0.txt")
    ok = bool(s.app.Save(str((dest / "specimen.opju").resolve())))
    return {"saved": ok, "layer_nodes": len(layer), "plot_nodes": len(plot)}


def probe_kind(s: Any, kind: str, out: Path, words: re.Pattern[str], values: tuple[float, ...],
               effects: list[dict[str, Any]], unit: str = "deg") -> None:
    base = out / kind
    with s.deadline(DEADLINE):
        page = make(s, kind, unit)
        control_hash = export(s, page, base / "control")
        info = record(s, page, base / "control")
        trees = {
            "-1": dump_tree(s, page, "-1", base / "control" / "tree_layer.txt"),
            "0": dump_tree(s, page, "0", base / "control" / "tree_plot0.txt"),
        }
    effects.append({"kind": kind, "variant": "control", "hash": control_hash, **info})
    print(kind, "control", info, flush=True)
    for tok, tree in trees.items():
        for path in candidates(tree, words):
            for value in values:
                if time.monotonic() - T0 > BUDGET_S:
                    effects.append({"kind": kind, "note": "budget spent", "next": path})
                    return
                where = "L" if tok == "-1" else "P"
                tag = re.sub(r"[^A-Za-z0-9]+", "_", where + path) + f"__{value:g}"
                row: dict[str, Any] = {"kind": kind, "tok": tok, "path": path, "value": value,
                                       "was": tree[path]}
                try:
                    with s.deadline(DEADLINE):
                        page = make(s, kind, unit)
                        code = fmt_set(s, page, tok, path, repr(value))
                        row["code"] = code
                        h = export(s, page, base / "_try")
                        row["changed"] = bool(h) and h != control_hash
                        if row["changed"]:
                            dest = base / tag
                            export(s, page, dest)
                            row.update(record(s, page, dest))
                            now = dump_tree(s, page, tok, dest / f"tree_after_{tok}.txt")
                            row["diff"] = {k: v for k, v in tree_changes(tree, now).items()}
                except Exception as exc:  # noqa: BLE001 - a try that fails is a result
                    row["error"] = f"{type(exc).__name__}: {exc}"[:200]
                effects.append(row)
                print(kind, tok, path, value, row.get("changed"), row.get("error", ""), flush=True)


LT_VARIANTS: dict[str, list[str]] = {
    "r_range": ["layer.y.from = 0; layer.y.to = 8; layer.y.inc = 2;"],
    "r_negative": ["layer.y.from = -2; layer.y.to = 8; layer.y.inc = 2;"],
    "r_auto": [],
    "a_step_45": ["layer.x.inc = 45;"],
    "a_step_15": ["layer.x.inc = 15;"],
    "a_range_180": ["layer.x.from = 0; layer.x.to = 180;"],
    "r_log": ["layer.y.type = 2;"],
}


def lt_variants(s: Any, out: Path, effects: list[dict[str, Any]]) -> None:
    for name, cmds in LT_VARIANTS.items():
        dest = out / "polar" / f"lt_{name}"
        row: dict[str, Any] = {"kind": "polar", "variant": f"lt_{name}", "sent": cmds}
        try:
            with s.deadline(DEADLINE):
                page = make(s, "polar")
                row["ok"] = [bool(s.lt(c)) for c in cmds]
                row["readback"] = {
                    f"{ax}.{f}": s.ltn(f"layer.{ax}.{f}")
                    for ax in ("x", "y")
                    for f in ("from", "to", "inc", "type")
                }
                row["hash"] = export(s, page, dest)
                row.update(record(s, page, dest))
        except Exception as exc:  # noqa: BLE001
            row["error"] = f"{type(exc).__name__}: {exc}"[:200]
        effects.append(row)
        print("lt", name, row.get("readback"), row.get("error", ""), flush=True)


_GEO = "/Page/Layers/All/Pies/All/Geometry/"
PIE2D_NODES = (_GEO + "Azimuth", _GEO + "CCW")


def pie2d_run(s: Any, out: Path, effects: list[dict[str, Any]]) -> None:
    """The pie start angle, on the template the corpus pies use. The first run built the 3D ``Pie``
    template, whose ``Geometry/Angle`` is its tilt; its plot tree also holds ``Geometry/Azimuth``
    (270) and ``Geometry/CCW`` (0), the two nodes this run sets: the start angle 45 / 200 / 300 in
    both directions, each saved with Origin's own picture."""
    az_path, ccw_path = PIE2D_NODES
    for az in (None, 45.0, 200.0, 300.0):
        for ccw in (0.0, 1.0):
            if az is None:
                name = "control" if ccw == 0.0 else "ccw1"
            else:
                name = f"az{az:g}_ccw{ccw:g}"
            dest = out / "pie2d" / name
            row: dict[str, Any] = {"kind": "pie2d", "variant": name, "azimuth": az, "ccw": ccw}
            try:
                with s.deadline(DEADLINE):
                    page = make(s, "pie", template="Pie2D")
                    before = dump_tree(s, page, "0", dest / "tree_plot0_before.txt")
                    if az is not None:
                        row["az_code"] = fmt_set(s, page, "0", az_path, repr(az))
                    if ccw:
                        row["ccw_code"] = fmt_set(s, page, "0", ccw_path, repr(ccw))
                    row["hash"] = export(s, page, dest)
                    row.update(record(s, page, dest))
                    after = dump_tree(s, page, "0", dest / "tree_plot0_after.txt")
                    row["diff"] = dict(tree_changes(before, after))
            except Exception as exc:  # noqa: BLE001
                row["error"] = f"{type(exc).__name__}: {exc}"[:200]
            effects.append(row)
            print("pie2d", name, row.get("az_code"), row.get("ccw_code"), row.get("error", ""),
                  flush=True)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--pie2d-only", action="store_true", help="only the 2D pie's start angle")
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    effects: list[dict[str, Any]] = []
    s = start(args.out)
    try:
        print(f"origin pid {s.owned.pid if s.owned else '?'}", flush=True)
        if args.pie2d_only:
            pie2d_run(s, args.out, effects)
        else:
            probe_kind(s, "pie", args.out, PIE_WORDS, PIE_VALUES, effects)
            probe_kind(s, "polar", args.out, POLAR_WORDS, POLAR_VALUES, effects)
            probe_kind(s, "polar", args.out / "radians", POLAR_WORDS, POLAR_VALUES, effects,
                       unit="rad")
            lt_variants(s, args.out, effects)
    finally:
        (args.out / "effects.json").write_text(json.dumps(effects, indent=1), encoding="utf-8")
        s.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
