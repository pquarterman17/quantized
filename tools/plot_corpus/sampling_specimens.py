"""Build and read back plots of columns WITH an even-X sampling interval (dead-pages lane, F-484).

A worksheet column can carry an interval (LabTalk ``wks.colN.xinit``, ``.xinc``, ``.xname``,
``.xunits``; menu "Set Sampling Interval"); a plot of it with no X column is drawn against
``x0 + i * dx``, not the row numbers. This builds NEW workbooks in an owned ``Origin.Application``
session (``OriginSession``; never ``ApplicationSI``), plots each with no X column, saves each as
``<out>/sampling/<name>/specimen.opju`` and reads back, per plot, ``DataPlot::GetDataPoints`` (the X
the plot draws: count, first two, last) and the X axis title Origin shows::

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/sampling_specimens.py --out C:/Users/patri/origin_specimens_w46

Writes ``<out>/sampling/readback.json``. Never touches a corpus project.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from curve_style_oracle import new_session  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

N = 12
# name -> per Y column (x0, dx, name, unit); None = no interval set (the control)
SPECIMENS: dict[str, list[tuple[float, float, str, str] | None]] = {  # noqa: E501
    "ctl": [None],
    "x05_dx025": [(0.5, 0.25, "", "")],
    "x0_dx1e4_named": [(0.0, 1e-4, "Time", "s")],
    "x1_dx1": [(1.0, 1.0, "", "")],
    "two_intervals": [(0.5, 0.25, "", ""), (10.0, 2.0, "", "")],
}


Interval = tuple[float, float, str, str] | None


def build(s: Any, name: str, cols: list[Interval], dest: Path) -> dict[str, Any]:
    s.app.NewProject()
    s.lt(f'newbook name:="{name}" sheet:=1 option:=lsname;')
    s.lt(f"wks.ncols = {len(cols)};")
    for i, iv in enumerate(cols, 1):
        base = 100 * i
        s.lt(f"col({i}) = {{{', '.join(str(base + k) for k in range(N))}}}; wks.col{i}.type = 1;")
        if iv is not None:
            x0, dx, xn, xu = iv
            s.lt(f"wks.col{i}.xinit = {x0}; wks.col{i}.xinc = {dx};")
            if xn:
                s.lt(f'wks.col{i}.xname$ = "{xn}";')
            if xu:
                s.lt(f'wks.col{i}.xunits$ = "{xu}";')
    props = [
        {"xinit": s.ltn(f"wks.col{i}.xinit"), "xinc": s.ltn(f"wks.col{i}.xinc")}
        for i in range(1, len(cols) + 1)
    ]
    s.lt(f"plotxy iy:=[{name}]1!col(1) plot:=200 ogl:=[<new template:=line>];")
    page = s.lts("%H")
    for i in range(2, len(cols) + 1):  # further columns join the SAME layer
        s.lt(f"plotxy iy:=[{name}]1!col({i}) plot:=200 ogl:=[{page}]1!;")
    row: dict[str, Any] = {"page": page, "intervals": [list(c) if c else None for c in cols]}
    row["readback_props"] = props
    row["x_title"] = s.lts("xb.text$")
    plots = []
    fwd = str((dest / "xv.txt").resolve()).replace(chr(92), "/")
    n = int(s.ltn("layer.nplots") or 0) if False else len(cols)
    for pi in range(n):
        s.lt(f"layer.plot = {pi + 1};")
        rec: dict[str, Any] = {"dataset": s.lts('"%C"')}
        s.lt("%A = xof(%C);")
        rec["xof"] = s.lts('"%A"')
        got = s.ltn(f'qz_xv_file("{page}", 0, {pi}, "{fwd}")')
        rec["points"] = got
        if got and got > 0:
            for line in (dest / "xv.txt").read_text(encoding="utf-8").splitlines():
                k, _, v = line.partition("=")
                if k:
                    rec[k] = v
        plots.append(rec)
    row["plots"] = plots
    row["saved"] = bool(s.app.Save(str((dest / "specimen.opju").resolve())))
    return row


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    odir = args.out / "sampling"
    odir.mkdir(parents=True, exist_ok=True)
    s = new_session(odir)
    s.load_oc(HERE / "qz_xvals.c", odir / "_oc")
    result: dict[str, Any] = {}
    try:
        for name, cols in SPECIMENS.items():
            dest = odir / name
            dest.mkdir(parents=True, exist_ok=True)
            with s.deadline(100):
                result[name] = build(s, name, cols, dest)
            print(name, json.dumps(result[name])[:400], flush=True)
        s.app.NewProject()
    finally:
        s.close()
    (odir / "readback.json").write_text(json.dumps(result, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
