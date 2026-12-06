"""Multi-column histogram layout specimens (decode lane ``origin-decodes2``, wave 27).

Builds a histogram of three columns with each template (``Hist``, ``HistStacked``) and records, for
every plot, Origin's whole format tree, a PNG export and the saved ``.opju``, so
``opju_unpack_diff.py`` and a tree diff show what a stacked / overlaid layout changes. Output goes
under ``--out`` (default ``~/origin_specimens_w27/hist_layout``), refused inside the repo or
``test-data``. ``Origin.Application`` only, through ``OriginSession``.

    uv run --no-project --with pywin32 python tools/plot_corpus/hist_layout_w27.py [--only NAME]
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

DEFAULT_OUT = Path.home() / "origin_specimens_w27" / "hist_layout"
DATA = [
    [1.0, 2.0, 2.5, 3.0, 3.2, 4.0, 4.4, 5.0, 6.0, 7.5, 8.0, 9.0],
    [2.0, 3.0, 3.5, 4.0, 4.2, 5.0, 5.4, 6.0, 7.0, 8.5, 9.0, 10.0],
    [0.5, 1.0, 1.5, 2.0, 2.2, 3.0, 3.4, 4.0, 5.0, 6.5, 7.0, 8.0],
]
# name -> (create command, LabTalk after the plot exists)
VARIANTS: dict[str, tuple[str, tuple[str, ...]]] = {
    "hist": ("worksheet -p 219 Hist;", ()),
    "hist2": ("worksheet -p 219 Hist;", ()),
    "stacked": ("worksheet -pk 219 HistStacked;", ()),
}


def make_hist(s: Any, create: str) -> str:
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt(f"wks.ncols = {len(DATA)};")
    for c, col in enumerate(DATA):
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in col], 0, c)
    s.lt(f"win -a {short}; worksheet -s 1 0 {len(DATA)} 0;")
    s.lt(create)
    page = s.lts('"%H"')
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
        for name, (create, extra) in VARIANTS.items():
            if args.only and name not in args.only:
                continue
            with s.deadline(180):
                page = make_hist(s, create)
                ok = [s.lt(c) for c in extra]
                trees = {f"plot{i}": tree(s, page, i, "", args.out) for i in range(3)}
                n = s.ltn("layer.nplots")
                row: dict[str, Any] = {
                    "create": create,
                    "extra_ok": ok,
                    "nplots": n,
                    "trees": trees,
                }
                row["png"] = export(s, page, args.out, name, 800)
                s.lt(f"win -a {page};")
                row["saved"] = bool(s.app.Save(fwd(args.out) + f"/{name}.opju"))
            rows[name] = row
            print(
                name, row["nplots"], row["saved"], {k: len(v) for k, v in trees.items()}, flush=True
            )
    finally:
        s.close()
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
