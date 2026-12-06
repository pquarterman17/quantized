"""Bar Overlap / Width and histogram layout specimens (decode lane ``origin-decodes2``, wave 27).

LabTalk has no option for a group's Overlap, but a Tree applied to the layer's own format tree does
(``qz_w27.c:qz_w27_apply``: ``Groups/All/Spacing/Overlap``, ``Stack/Offset``; Origin C, the way
``qz_hist.c`` sets a bin size). Each variant builds a fresh graph, applies ONE node, reads Origin's
format-tree value back, exports a PNG and saves ``<name>.opju`` for ``opju_unpack_diff.py``.
Output under ``--out`` (default ``~/origin_specimens_w27/<family>_overlap``), refused inside the
repo or ``test-data``. ``Origin.Application`` only, through ``OriginSession``.

    uv run --no-project --with pywin32 python tools/plot_corpus/overlap_layout_w27.py column|hist
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from column_gap_w26 import make_columns  # noqa: E402
from hist_layout_w27 import VARIANTS as HIST_KINDS  # noqa: E402
from hist_layout_w27 import make_hist  # noqa: E402
from names_w52 import export, fwd, start, tree  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

SP = "Groups/All/Spacing/"
# name -> ((path, value), ...) applied to the layer's own tree; () is the control
COLUMN: dict[str, tuple[tuple[str, float], ...]] = {
    "ctl": (),
    "ctl2": (),
    "ov_m100": ((SP + "Overlap", -100.0),),
    "ov_m50": ((SP + "Overlap", -50.0),),
    "ov_m10": ((SP + "Overlap", -10.0),),
    "ov_20": ((SP + "Overlap", 20.0),),
    "ov_50": ((SP + "Overlap", 50.0),),
    "ov_100": ((SP + "Overlap", 100.0),),
    "ov_m50_gap0": ((SP + "Overlap", -50.0), (SP + "Gap", 0.0)),
    "w_0p5": ((SP + "Width", 0.5),),
    "w_2": ((SP + "Width", 2.0),),
    "w_100": ((SP + "Width", 100.0),),
    "sf_0p8": ((SP + "ScalingFactor", 0.8),),
}
HIST: dict[str, tuple[tuple[str, float], ...]] = {
    "ctl": (),
    "ctl2": (),
    "stack": (("Stack/Offset", 1.0),),
    "stack2": (("Stack/Offset", 2.0),),
    "ov_m100": ((SP + "Overlap", -100.0),),
    "ov_m50": ((SP + "Overlap", -50.0),),
    "ov_50": ((SP + "Overlap", 50.0),),
    "ov_100": ((SP + "Overlap", 100.0),),
    "gap10": ((SP + "Gap", 10.0),),
    "gap10_ov_m100": ((SP + "Gap", 10.0), (SP + "Overlap", -100.0)),
}
KEYS = ("Spacing/", "Stack/Offset", "Increment/Nested")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("family", choices=("column", "hist"))
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--only", nargs="*")
    args = ap.parse_args(argv)
    out = args.out or Path.home() / "origin_specimens_w27" / f"{args.family}_overlap"
    refuse_out(out)
    out.mkdir(parents=True, exist_ok=True)
    table = COLUMN if args.family == "column" else HIST
    rows: dict[str, Any] = {}
    s = start(out)
    try:
        if not s.load_oc(HERE / "qz_w27.c", out / "_oc2"):
            raise RuntimeError("qz_w27.c failed to compile")
        for name, steps in table.items():
            if args.only and name not in args.only:
                continue
            with s.deadline(180):
                page = (
                    make_columns(s, 3)
                    if args.family == "column"
                    else make_hist(s, HIST_KINDS["hist"][0])
                )
                got = [s.ltn(f'qz_w27_apply("{page}",0,-1,"{p}",{float(v)},0)') for p, v in steps]
                lay = tree(s, page, -1, "", out)
                row: dict[str, Any] = {
                    "applied": steps,
                    "rc": got,
                    "layer": {k: v for k, v in lay.items() if any(t in k for t in KEYS)},
                    "png": export(s, page, out, name, 800),
                }
                s.lt(f"win -a {page};")
                row["saved"] = bool(s.app.Save(fwd(out) + f"/{name}.opju"))
            rows[name] = row
            print(
                name,
                got,
                {
                    k.split("/")[-1]: v
                    for k, v in row["layer"].items()
                    if "Spacing" in k
                    and k.split("/")[-1] in ("Gap", "Overlap", "Width", "ScalingFactor")
                },
                row["layer"].get("/Page/Layers/All/Stack/Offset"),
                flush=True,
            )
    finally:
        s.close()
    (out / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
