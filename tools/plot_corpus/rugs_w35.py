"""Axis RUG specimens: where does a scatter layer keep its top / right rug flags (wave 35)?

``plot_marginal rugs:=1`` shows rug ticks along the scatter's top and right edges; Origin reads
them back as the layer's ``Axes/X/Rugs/TopRug/Show`` and ``Axes/Y/Rugs/RightRug/Show`` nodes
(ledger F-892). A marginal page changes much more than the rug (two more layers), so this builds a
PLAIN scatter and applies ONE rug node per variant through the layer's format tree
(``qz_w27.c:qz_w27_apply``), reads the node back, exports a PNG and saves ``<name>/specimen.opju``
for the unpack diff (``opju_unpack_diff.py``). ``ctl`` and ``ctl2`` are two saves of the untouched
graph (what differs between them is save noise, not a setting).

Output goes under ``--out`` (default ``~/origin_specimens_w35/rugs``), never in the repo or
``../test-data``. ``Origin.Application`` only, through ``OriginSession``.

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/rugs_w35.py
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from names_w52 import export, fwd, start, tree  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w35" / "rugs"
XS = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0]
YS = [2.0, 3.5, 3.0, 5.0, 4.5, 6.0, 5.5, 7.0]
RUG = "Axes/{ax}/Rugs/{side}/Show"
# name -> ((path, value), ...) applied to the layer's own tree; () is a control
VARIANTS: dict[str, tuple[tuple[str, float], ...]] = {
    "ctl": (),
    "ctl2": (),
    "top": ((RUG.format(ax="X", side="TopRug"), 1.0),),
    "right": ((RUG.format(ax="Y", side="RightRug"), 1.0),),
    "top_right": (
        (RUG.format(ax="X", side="TopRug"), 1.0),
        (RUG.format(ax="Y", side="RightRug"), 1.0),
    ),
    "bottom": ((RUG.format(ax="X", side="BottomRug"), 1.0),),
    "left": ((RUG.format(ax="Y", side="LeftRug"), 1.0),),
    "all_on": (("Axes/All/Rugs/All/Show", 1.0),),
    "top_then_off": (
        (RUG.format(ax="X", side="TopRug"), 1.0),
        (RUG.format(ax="X", side="TopRug"), 0.0),
    ),
}
KEYS = ("Rugs",)
# the same one-node variants on a MARGINAL scatter, whose layer tree HOLDS the rug nodes (a plain
# scatter's does not: the apply above returns -4), plus Origin's own ``rugs:=1`` as the reference
MARGINAL: dict[str, tuple[str, tuple[tuple[str, float], ...]]] = {
    "m_ctl": ("rugs:=0", ()),
    "m_ctl2": ("rugs:=0", ()),
    "m_rugs_option": ("rugs:=1", ()),
    "m_rugs_top_off": ("rugs:=1", ((RUG.format(ax="X", side="TopRug"), 0.0),)),
    "m_rugs_right_off": ("rugs:=1", ((RUG.format(ax="Y", side="RightRug"), 0.0),)),
    "m_rugs_both_off": (
        "rugs:=1",
        (
            (RUG.format(ax="X", side="TopRug"), 0.0),
            (RUG.format(ax="Y", side="RightRug"), 0.0),
        ),
    ),
    "m_rugs_option2": ("rugs:=1", ()),
    "m_top": ("rugs:=0", ((RUG.format(ax="X", side="TopRug"), 1.0),)),
    "m_right": ("rugs:=0", ((RUG.format(ax="Y", side="RightRug"), 1.0),)),
    "m_top_right": (
        "rugs:=0",
        (
            (RUG.format(ax="X", side="TopRug"), 1.0),
            (RUG.format(ax="Y", side="RightRug"), 1.0),
        ),
    ),
}


def build_marginal(s: Any, option: str) -> str:
    import numpy as np

    r = np.random.default_rng(35)
    x = np.round(r.normal(0, 1, 60), 4)
    y = np.round(0.6 * x + r.normal(0, 0.8, 60), 4)
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt("wks.ncols = 2;")
    s.lt("wks.col1.type = 4;")
    s.app.PutWorksheet(f"[{short}]1", [[float(v)] for v in x], 0, 0)
    s.app.PutWorksheet(f"[{short}]1", [[float(v)] for v in y], 0, 1)
    s.lt(f"win -a {short}; worksheet -s 1 0 2 0;")
    s.lt(f"plot_marginal iy:=[{short}]1!(1:2) top:=hist right:=hist {option};")
    page = str(s.lts('"%H"'))
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    return page


def build(s: Any) -> str:
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt("wks.ncols = 2;")
    s.lt("wks.col1.type = 4;")
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in XS], 0, 0)
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in YS], 0, 1)
    s.lt(f"win -a {short}; worksheet -s 2 0 2 0;")
    s.lt("worksheet -p 201 Scatter;")
    page = str(s.lts('"%H"'))
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    return page


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--only", nargs="*")
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    rows: dict[str, Any] = {}
    s = start(args.out)
    try:
        if not s.load_oc(HERE / "qz_w27.c", args.out / "_oc_w27"):
            raise RuntimeError("qz_w27.c failed to compile")
        table = {n: ("", st) for n, st in VARIANTS.items()} | MARGINAL
        for name, (option, steps) in table.items():
            if args.only and name not in args.only:
                continue
            dest = args.out / name
            dest.mkdir(parents=True, exist_ok=True)
            with s.deadline(180):
                page = build_marginal(s, option) if option else build(s)
                got = [s.ltn(f'qz_w27_apply("{page}",0,-1,"{p}",{v},0)') for p, v in steps]
                lay = tree(s, page, -1, "Rugs", dest)
                row: dict[str, Any] = {
                    "applied": steps,
                    "rc": got,
                    "rugs": {k: v for k, v in lay.items() if any(t in k for t in KEYS)},
                    "png": export(s, page, dest, "specimen", 800),
                }
                s.lt(f"win -a {page};")
                row["saved"] = bool(s.app.Save(fwd(dest) + "/specimen.opju"))
            rows[name] = row
            on = {k.split("Rugs/")[-1]: v for k, v in row["rugs"].items() if k.endswith("/Show")}
            print(name, got, on, flush=True)
    finally:
        s.close()
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1, default=str), "utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
