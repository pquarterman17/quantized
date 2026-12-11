"""Horizontal (sideways) grouped and stacked bar specimens (lane ``origin-bars-sideways``, wave 35).

``TEA_ExcelGraphs`` Graph9 (a stacked sideways bar of positive and negative series over text
categories) and Graph13 (a grouped sideways bar of three series over text categories) are left out
of the import. Each variant here builds a fresh sideways bar chart from the same data, changes ONE
thing, reads Origin's own state back (plot types, the layer's ``Stack/Offset``, ``Spacing/Gap`` and
``Overlap``), exports a PNG and saves ``<name>/specimen.opju`` so the layer record (byte 104) and
the curve records (role byte 6, overlap i32 at 278, gap u16 at 282) can be diffed.

Output goes under ``--out`` (default ``~/origin_specimens_w35/bars_sideways``), never in the repo
or ``../test-data``. ``Origin.Application`` only, through ``OriginSession``.

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/bars_sideways_w35.py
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
from origin_oracle import read_graph  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w35" / "bars_sideways"
CATS = ["alpha", "bravo", "charlie", "delta"]
POS = [[3.0, 5.0, 4.0, 6.0], [2.0, 4.0, 6.0, 5.0], [1.0, 3.0, 2.0, 4.0]]
MIXED = [[3.0, -5.0, 4.0, -6.0], [-2.0, 4.0, -6.0, 5.0], [1.0, 3.0, -2.0, 4.0]]
SP = "Groups/All/Spacing/"
# name -> (template, data, text X?, applied layer nodes ((path, value), ...), LabTalk after plot)
Spec = tuple[str, list[list[float]], bool, tuple[tuple[str, float], ...], str]
VARIANTS: dict[str, Spec] = {
    "h_group_text": ("215 Bar", POS, True, (), ""),
    "h_group_text2": ("215 Bar", POS, True, (), ""),  # a second save of the control
    "h_group_num": ("215 Bar", POS, False, (), ""),
    "v_group_text": ("203 column", POS, True, (), ""),
    "h_group_text_gap50": ("215 Bar", POS, True, (), "set %C -vg 50;"),
    "h_group_text_ov50": ("215 Bar", POS, True, ((SP + "Overlap", 50.0),), ""),
    "h_group_text_ovm50": ("215 Bar", POS, True, ((SP + "Overlap", -50.0),), ""),
    "h_stack_pos": ("215 Bar", POS, True, (("Stack/Offset", 1.0),), ""),
    "h_stack_mixed": ("215 Bar", MIXED, True, (("Stack/Offset", 1.0),), ""),
    "h_group_mixed": ("215 Bar", MIXED, True, (), ""),
    "h_stackbar_pos": ("216 StackBar", POS, True, (), ""),
    "h_stackbar_mixed": ("216 StackBar", MIXED, True, (), ""),
    "v_stack_mixed": ("203 column", MIXED, True, (("Stack/Offset", 1.0),), ""),
    "v_stackcol_mixed": ("213 StackColumn", MIXED, True, (), ""),
}
KEYS = ("Spacing/", "Stack/Offset", "Increment/Nested", "Exchange")


def build(s: Any, spec: Spec) -> str:
    template, ys, text_x, _nodes, _cmd = spec
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt(f"wks.ncols = {len(ys) + 1};")
    if text_x:
        s.lt("wks.col1.format = 2;")
    s.lt("wks.col1.type = 4;")
    xs: list[Any] = CATS if text_x else [float(i) for i in range(1, len(CATS) + 1)]
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in xs], 0, 0)
    for c, col in enumerate(ys):
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in col], 0, c + 1)
    s.lt(f"win -a {short}; worksheet -s 2 0 {len(ys) + 1} 0;")
    s.lt(f"worksheet -p {template};")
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
        for oc in ("qz_oracle.c", "qz_w27.c"):
            if not s.load_oc(HERE / oc, args.out / f"_oc_{oc}"):
                raise RuntimeError(f"{oc} failed to compile")
        for name, spec in VARIANTS.items():
            if args.only and name not in args.only:
                continue
            dest = args.out / name
            dest.mkdir(parents=True, exist_ok=True)
            with s.deadline(180):
                page = build(s, spec)
                got = [s.ltn(f'qz_w27_apply("{page}",0,-1,"{p}",{float(v)},0)') for p, v in spec[3]]
                ok = s.lt(spec[4]) if spec[4] else True
                lay = tree(s, page, -1, "", dest)
                row: dict[str, Any] = {
                    "template": spec[0],
                    "applied": spec[3],
                    "rc": got,
                    "cmd_ok": ok,
                    "layer": {k: v for k, v in lay.items() if any(t in k for t in KEYS)},
                    "graph": read_graph(s, page),
                    "png": export(s, page, dest, "specimen", 900),
                }
                s.lt(f"win -a {page};")
                row["saved"] = bool(s.app.Save(fwd(dest) + "/specimen.opju"))
            rows[name] = row
            plots = [p["plot_type"] for lay_ in row["graph"]["layers"] for p in lay_["plots"]]
            print(name, got, plots, row["layer"].get("/Page/Layers/All/Stack/Offset"), flush=True)
    finally:
        s.close()
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1, default=str), "utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
