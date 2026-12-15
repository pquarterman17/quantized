"""Plot-group BINDING specimens (``plot-groups`` lane, wave 56; ledger F-1140 onward).

Wave 55 found the group's ``Increment`` arrays in the file's tail tree stream but not which
layer a block belongs to (F-1023). This builds projects of SEVERAL graphs / layers whose blocks
differ in a tag word (``Subgroup[0]``, which Origin keeps verbatim and which draws nothing), so
the tag read out of the saved file names the block and the COM read-back names its layer.

Each variant is ``name -> list of graphs``; a graph is a list of layers; a layer is
``(nplots, groups, tag)`` with ``groups`` a list of ``(first, last)`` 1-based plot ranges that
are grouped (the rest stay ungrouped). ``Origin.Application`` only, through ``OriginSession``.

    uv run --no-project --with pywin32 python tools/plot_corpus/group_bind_w56.py [--only NAME]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from names_w52 import fwd, start, tree  # noqa: E402

sys.path.insert(0, str(HERE.parents[1] / "src"))
from variant_specimens import refuse_out  # noqa: E402

from quantized.io.origin_project.opju_figure_curves import opju_pages  # noqa: E402
from quantized.io.origin_project.opju_group_tail import bind_pages, tail_blocks  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w56"
XS = [float(i) for i in range(1, 9)]
# a layer: (plots, grouped, tag); tag 0 = leave the default arrays
Layer = tuple[int, bool, int]
VARIANTS: dict[str, tuple[list[list[Layer]], str]] = {
    # one layer per graph, sizes 2..5, tags 101..104, created in this order
    "four": ([[(2, True, 101)], [(3, True, 102)], [(4, True, 103)], [(5, True, 104)]], ""),
    # graphs with no group between grouped ones
    "gap": ([[(3, True, 41)], [(2, False, 0)], [(1, False, 0)], [(3, True, 42)]], ""),
    # graphs of two layers, the first layer of one ungrouped
    "twolay": ([[(3, True, 51), (2, True, 52)], [(4, True, 53)]], ""),
    "lay_ungrp": ([[(2, False, 0), (3, True, 61)], [(3, True, 62)]], ""),
    # four graphs, saved with Graph2 on top
    "act": ([[(2, True, 71)], [(3, True, 72)], [(4, True, 73)], [(5, True, 74)]], "Graph2"),
}


def build(s: Any, k: int, layers: list[Layer], info: list[dict[str, Any]], out: Path) -> None:
    first = layers[0][0]
    s.lt(f'newbook name:="Bk{k}" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    n = max(p for p, _g, _t in layers)
    s.lt(f"wks.ncols = {n + 1};")
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in XS], 0, 0)
    s.lt("wks.col1.type = 4;")
    for c in range(n):
        s.app.PutWorksheet(f"[{short}]1", [[v + c * (k + 1)] for v in XS], 0, c + 1)
    s.lt(f"win -a {short}; worksheet -s 2 0 {first + 1} 0;")
    s.lt("worksheet -p 202 Line+Symbol;")
    page = s.lts('"%H"')
    for li, (npl, grouped, tag) in enumerate(layers):
        s.lt(f"win -a {page};")
        if li:
            s.lt("layer -n;")
            s.lt(f"plotxy iy:=[{short}]1!(1,2:{npl + 1}) plot:=202 ogl:={li + 1};")
        s.lt(f"win -a {page}; page.active = {li + 1};")
        if not grouped:
            s.ltn(f'qz_cs_ungroup("{page}", {li})')
        elif tag:
            s.ltn(f'qz_w55_arr("{page}", {li}, "Subgroup", "{tag},0,0")')
        g = tree(s, page, li, "Groups/All", out)
        sub = g.get("/Page/Layers/All/Groups/All/Increment/Subgroup")
        info.append({"page": page, "layer": li, "n": npl, "grouped": grouped, "tag": tag,
                     "sub_b64": sub})


def check(out: Path, only: list[str] | None) -> int:
    """Per saved variant: the graph pages in FILE order and the own block's Subgroup[0] the rule
    (``opju_group_tail.bind_pages``) gives each, against the tag the page was written with."""
    rows = json.loads((out / "bind_readback.json").read_text(encoding="utf-8"))
    bad = 0
    for name, row in rows.items():
        if only and name not in only:
            continue
        b = (out / f"{name}.opju").read_bytes()
        order = [n for _o, n in opju_pages(b) if n.startswith("Graph")]
        want = {i["page"]: i["tag"] for i in row["layers"] if i["layer"] == 0 and i["grouped"]}
        got = bind_pages(tail_blocks(b), [pg in want for pg in order])
        tags = None if got is None else [g.subgroup[0] if g else None for g in got]
        exp = [want.get(pg) for pg in order]
        ok = tags == exp
        bad += not ok
        print(name, "file order", order, "own tags", tags, "written", exp, "OK" if ok else "DIFF")
    return 1 if bad else 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--check", action="store_true", help="read the saved files")
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    if args.check:
        return check(args.out, args.only)
    s = start(args.out)
    rows: dict[str, Any] = {}
    try:
        if not s.load_oc(HERE / "qz_w55.c", args.out / "_oc55"):
            raise RuntimeError("qz_w55.c failed to compile")
        if not s.load_oc(HERE / "qz_curve.c", args.out / "_occ"):
            raise RuntimeError("qz_curve.c failed to compile")
        for name, (graphs, top) in VARIANTS.items():
            if args.only and name not in args.only:
                continue
            with s.deadline(300):
                s.app.NewProject()
                info: list[dict[str, Any]] = []
                for k, layers in enumerate(graphs):
                    build(s, k, layers, info, args.out)
                s.lt(f"win -a {top or 'Graph1'};")
                saved = bool(s.app.Save(fwd(args.out) + f"/{name}.opju"))
            rows[name] = {"saved": saved, "layers": info}
            print(name, saved, [(i["page"], i["layer"], i["tag"]) for i in info], flush=True)
    finally:
        s.close()
    (args.out / "bind_readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
