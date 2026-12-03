"""What X does Origin give a plot of a column that has no X column? (dead-pages lane, F-483).

Builds a throw-away workbook of ONE Y column (rows 10, 20, ... 50) in an owned
``Origin.Application``
session (``OriginSession``; never ``ApplicationSI``), plots it with ``plotxy iy:=`` (no X column),
rescales the layer and reads back the layer's X range and the plot's X dataset name. Rows 1..5 as X
rescale to 0.88-5.12 (Origin pads 3% of the span), rows 0..4 would give -0.12-4.12. Nothing is
saved. Prints one JSON object::

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/row_number_x_probe.py --out C:/Users/patri/origin_specimens_w46
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from legend_oracle import start_session  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    odir = args.out / "row_number_x"
    odir.mkdir(parents=True, exist_ok=True)
    s = start_session(odir)
    out: dict[str, object] = {}
    try:
        with s.deadline(90):
            s.app.NewProject()
            s.lt('newbook name:="RowX" sheet:=1 option:=lsname;')
            s.lt("wks.ncols = 1; col(1) = {10, 20, 30, 40, 50};")
            s.lt("wks.col1.type = 1;")  # 1 = Y (4 = X): the column has no X partner
            s.lt("plotxy iy:=[RowX]1!col(1) plot:=200 ogl:=[<new template:=line>];")
            s.lt("layer -a;")
            out["x_from"] = s.ltn("layer.x.from")
            out["x_to"] = s.ltn("layer.x.to")
            s.lt("%A = xof(%C);")
            out["x_dataset"] = s.lts('"%A"')
            s.app.NewProject()
    finally:
        s.close()
    print(json.dumps(out, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
