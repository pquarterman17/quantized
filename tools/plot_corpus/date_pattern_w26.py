"""One ``.opju`` per Date display pattern of a column (wave 26, ``origin-decodes``; F-571).

A book with column B holding three Julian day numbers (2459000.25 = 2020-05-31 06:00 and two more),
``wks.col2.format = 3`` (Date) and ``wks.col2.subformat = N`` for every N the build accepts, the
cell text Origin shows (``col(2)[1]$``) and its read-back of format / subformat recorded in
``readback.json``; ``ctl`` is the same column left numeric and ``ctl2`` a second save of it. The
column records are then compared unpacked (``opju_unpack_diff.py``). Output under ``--out``
(default ``~/origin_specimens_w26/dates``), never into the repo. ``Origin.Application`` only.

    uv run --no-project --with pywin32 python tools/plot_corpus/date_pattern_w26.py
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

DEFAULT_OUT = Path.home() / "origin_specimens_w26" / "dates"
DAYS = [2459000.25, 2459031.75, 2459366.5]


def build(s: Any) -> str:
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt("wks.ncols = 3;")
    s.app.PutWorksheet(f"[{short}]1", [[float(i + 1)] for i in range(3)], 0, 0)
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in DAYS], 0, 1)
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in DAYS], 0, 2)  # untouched control column
    return short


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--max", type=int, default=40)
    ap.add_argument("--format", type=int, default=3, help="wks.col2.format (3 = Date)")
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    rows: dict[str, Any] = {}
    s = start(args.out)
    try:
        names = ["ctl", "ctl2"] + [f"f{args.format}_s{n}" for n in range(0, args.max)]
        for name in names:
            with s.deadline(120):
                build(s)
                row: dict[str, Any] = {}
                if name.startswith("f"):
                    sf = int(name.split("_s")[1])
                    row["sent"] = [
                        {"c": c, "ok": s.lt(c)}
                        for c in (
                            f"wks.col2.format = {args.format};",
                            f"wks.col2.subformat = {sf};",
                        )
                    ]
                row["readback"] = {
                    "format": s.ltn("wks.col2.format"),
                    "subformat": s.ltn("wks.col2.subformat"),
                    "c3_format": s.ltn("wks.col3.format"),
                }
                row["cells"] = [s.lts(f"col(2)[{i}]$") for i in (1, 2, 3)]
                row["control_cells"] = [s.lts(f"col(3)[{i}]$") for i in (1, 2, 3)]
                row["saved"] = bool(s.app.Save(fwd(args.out) + f"/{name}.opju"))
            rows[name] = row
            print(name, row["readback"], row["cells"], flush=True)
    finally:
        s.close()
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
