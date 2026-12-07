"""Column plot Gap specimens (decode lane ``origin-decodes``, wave 26).

Builds one column chart (``--series`` Y columns over eight categories) per variant, changes ONLY the
spacing named by the variant (LabTalk ``set %C -vg <gap percent>``), reads Origin's own value back
from the plot's format tree (``/Page/Layers/All/Groups/All/Spacing/*``) and saves ``<name>.opju``
so ``column_gap_diff.py`` can unpack and diff the records. Output goes under ``--out`` (default
``~/origin_specimens_w26/column_gap``), never into the repo or ``../test-data``.
``Origin.Application`` only, through ``OriginSession``.

    uv run --no-project --with pywin32 python tools/plot_corpus/column_gap_w26.py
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
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w26" / "column_gap"
XS = [float(v) for v in range(1, 9)]
YS = [
    [3.0, 5.0, 4.0, 7.0, 6.0, 8.0, 5.0, 9.0],
    [2.0, 4.0, 6.0, 5.0, 7.0, 6.0, 8.0, 7.0],
    [1.0, 3.0, 2.0, 4.0, 3.0, 5.0, 4.0, 6.0],
]
SPACING = "/Page/Layers/All/Groups/All/Spacing/"
# name -> LabTalk sent after the plot exists ("" = the control). ctl2 is a second save of the
# control: whatever differs between the two is save noise, not a setting.
VARIANTS: dict[str, str] = {
    "ctl": "",
    "ctl2": "",
    "gap0": "set %C -vg 0;",
    "gap10": "set %C -vg 10;",
    "gap50": "set %C -vg 50;",
    "gap80": "set %C -vg 80;",
    "gap100": "set %C -vg 100;",
    "gap150": "set %C -vg 150;",
}


def make_columns(s: Any, nseries: int) -> str:
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt(f"wks.ncols = {nseries + 1};")
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in XS], 0, 0)
    s.lt("wks.col1.type = 4;")
    for c in range(nseries):
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in YS[c]], 0, c + 1)
    s.lt(f"win -a {short}; worksheet -s 2 0 {nseries + 1} 0;")
    s.lt("worksheet -p 203 column;")
    page = s.lts('"%H"')
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    return page


def spacing(s: Any, page: str, scratch: Path) -> dict[str, float]:
    got = tree(s, page, 0, "Spacing", scratch)
    return {k.removeprefix(SPACING): float(v) for k, v in got.items() if k.startswith(SPACING)}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--series", type=int, default=3)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    args.out.mkdir(parents=True, exist_ok=True)
    rows: dict[str, Any] = {}
    s = start(args.out)
    try:
        for name, cmd in VARIANTS.items():
            with s.deadline(120):
                page = make_columns(s, args.series)
                ok = s.lt(cmd) if cmd else True
                row: dict[str, Any] = {"sent": cmd, "ok": ok, "spacing": spacing(s, page, args.out)}
                s.lt(f"win -a {page};")
                row["saved"] = bool(s.app.Save(fwd(args.out) + f"/{name}.opju"))
            rows[name] = row
            print(name, row, flush=True)
    finally:
        s.close()
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
