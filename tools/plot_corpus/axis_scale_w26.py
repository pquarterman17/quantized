"""One ``.opju`` per axis scale type, X and Y, plus controls (wave 26, ``origin-decodes``; F-780).

A line+symbol graph of nine points (1 to 99) with the range fixed to 2..98; the variant sets
ONLY ``layer.x.type`` or ``layer.y.type`` (LabTalk codes of ledger F-693: 1 linear, 2 log10,
3 probability, 4 probit, 5 reciprocal, 6 offset reciprocal, 7 logit, 8 ln, 9 log2, 10 Weibull,
11 to 13 unnamed) and saves ``<name>.opju`` with Origin's read-back of both types. ``ctl`` and
``ctl2`` are two saves of the untouched graph: what differs between them is save noise.
Output under ``--out`` (default ``~/origin_specimens_w26/scales``), never into the repo.
``Origin.Application`` only, through ``OriginSession``.

    uv run --no-project --with pywin32 python tools/plot_corpus/axis_scale_w26.py [--codes 1,2,3]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from names_w52 import fwd, start  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w26" / "scales"
PTS = [1.0, 2.0, 5.0, 10.0, 20.0, 50.0, 80.0, 95.0, 99.0]
CODES = list(range(0, 15))


def build(s: Any) -> str:
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt("wks.ncols = 2;")
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in PTS], 0, 0)
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in PTS], 0, 1)
    s.lt("wks.col1.type = 4;")
    s.lt(f"win -a {short}; worksheet -s 1 0 2 0;")
    s.lt("worksheet -p 202 scatter;")
    page = s.lts('"%H"')
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    return page


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--codes", default=",".join(str(c) for c in CODES))
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    codes = [int(c) for c in args.codes.split(",")]
    variants: dict[str, tuple[int, int]] = {"ctl": (1, 1), "ctl2": (1, 1)}
    for c in codes:
        variants[f"x{c}"] = (c, 1)
        variants[f"y{c}"] = (1, c)
    rows: dict[str, Any] = {}
    s = start(args.out)
    try:
        for name, (xt, yt) in variants.items():
            with s.deadline(120):
                page = build(s)
                sent = [
                    {"sent": c, "ok": s.lt(c)}
                    for c in (
                        f"layer.x.type = {xt}; layer.y.type = {yt};",
                        "layer.x.from = 2; layer.x.to = 98; layer.y.from = 2; layer.y.to = 98;",
                    )
                ]
                row: dict[str, Any] = {
                    "asked": {"x": xt, "y": yt},
                    "sent": sent,
                    "readback": {
                        f"{ax}_{f}": s.ltn(f"layer.{ax}.{f}")
                        for ax in ("x", "y")
                        for f in ("type", "from", "to")
                    },
                }
                s.lt(f"win -a {page};")
                row["saved"] = bool(s.app.Save(fwd(args.out) + f"/{name}.opju"))
            rows[name] = row
            print(name, row["asked"], row["readback"], row["saved"], flush=True)
    finally:
        s.close()
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
