"""Fill between curves: one specimen per Origin option (lane ``origin-fill-between``, wave 35).

``heatbudget`` ``Graph1`` plot 1 is filled BETWEEN itself and another plot (red where it lies above,
green below; ledger F-945). Each variant here builds three crossing line plots (the same data every
time), changes ONE fill option of plot 1 through its format tree (``qz_tree.c:qz_fmt_set``, the
same tree the Plot Details dialog writes), reads the plot's whole tree back, exports a PNG and
saves ``<name>/specimen.opju`` so the unpacked curve records can be diffed
(``opju_unpack_diff.py``).

Output goes under ``--out`` (default ``~/origin_specimens_w35/fill_between``), never in the repo
or ``../test-data``. ``Origin.Application`` only, through ``OriginSession``.

    uv run --no-project --with pywin32 --with numpy python tools/plot_corpus/fill_between_w35.py
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from names_w52 import export, fwd, start, tree  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w35" / "fill_between"
N = 40
XS = [float(i) for i in range(N)]
A = [math.sin(i / 4.0) for i in range(N)]
B = [0.6 * math.cos(i / 3.0) for i in range(N)]
C = [0.3 * math.sin(i / 6.0) - 0.4 for i in range(N)]
P = "Page/Layers/All/Curves/All/"
L = "Line/"
PA, PB, PL = "Patterns/Above/Fill/", "Patterns/Below/Fill/", "Patterns/All/"
Step = tuple[str, float]
BASE: tuple[Step, ...] = ((L + "LineFillArea", 9),)  # "fill to next plot": drawn on its own
NOFILL_AUTO = ((PA + "Auto", 0), (PB + "Auto", 0))

# name -> (steps on plot 1, swap plots 2 and 3's data first?)
VARIANTS: dict[str, tuple[tuple[Step, ...], bool]] = {
    "ctl_none": ((), False),
    "ctl_base": (BASE, False),
    "ctl_base2": (BASE, False),  # a second save of the control: the save noise
    "next_flag_alone": (((L + "FillToNext", 1),), False),
    "base_next_flag": (BASE + ((L + "FillToNext", 1),), False),
    "swap23": (BASE, True),
}
for _n in (1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12):
    VARIANTS[f"lfa{_n}"] = (((L + "LineFillArea", _n),), False)
for _o in (1, 2, 3):
    VARIANTS[f"offset{_o}"] = (BASE + ((L + "FillToNextOffset", _o),), False)
for _o in (1, 2):
    VARIANTS[f"nameopt{_o}"] = (BASE + ((L + "FillToNameOpt", _o),), False)
for _m in (0, 1, 2, 8):
    VARIANTS[f"baseline{_m}"] = (BASE + ((L + "BaseLineMode", _m),), False)
VARIANTS["both_3_4"] = (BASE + ((PA + "FillColor", 3), (PB + "FillColor", 4)), False)
VARIANTS["auto0"] = (BASE + NOFILL_AUTO, False)
for _c in (3, 4, 5):
    VARIANTS[f"above{_c}"] = (BASE + ((PA + "FillColor", _c),), False)
    VARIANTS[f"below{_c}"] = (BASE + ((PB + "FillColor", _c),), False)
for _t in (0, 25, 50, 75, 100):
    own_trans = ((PL + "Transparency", _t), (PL + "FollowLineTransparency", 0))
    VARIANTS[f"trans{_t}"] = (BASE + own_trans, False)
    VARIANTS[f"bk2trans{_t}"] = (BASE + ((PL + "Fill/PtnBkColor2Trans", _t),), False)
for _t in (25, 50, 75):  # the LINE's transparency, which a fill that follows the line inherits
    VARIANTS[f"linetrans{_t}"] = (BASE + (("Global/LineTransparency", _t),), False)
    VARIANTS[f"linetrans{_t}_both"] = (
        BASE + (("Global/LineTransparency", _t), (PA + "FillColor", 3), (PB + "FillColor", 4)),
        False,
    )
for _s in (1, 2, 3, 5):
    VARIANTS[f"pattern{_s}"] = (BASE + ((PL + "Fill/Pattern/Style", _s),), False)


def apath(path: str) -> str:
    """A tree path: ``Global/...`` nodes hang off the root, the rest under the plot's layer."""
    return path if path.startswith("Global/") else P + path


def build(s: Any, swap: bool) -> str:
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt("wks.ncols = 4;")
    cols = [XS, A, C, B] if swap else [XS, A, B, C]
    for c, col in enumerate(cols):
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in col], 0, c)
    s.lt("wks.col1.type = 4;")
    s.lt(f"win -a {short}; worksheet -s 2 0 4 0;")
    s.lt("worksheet -p 200 line;")
    page = str(s.lts('"%H"'))
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    if s.ltn(f'qz_nm_ungroup("{page}", 0)') not in (0, 1):
        raise RuntimeError("ungroup failed")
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
        for oc in ("qz_tree.c", "qz_fill_w35.c"):
            if not s.load_oc(HERE / oc, args.out / f"_oc_{oc}"):
                raise RuntimeError(f"{oc} failed to compile")
        ctl: dict[str, str] = {}
        for name, (steps, swap) in VARIANTS.items():
            if args.only and name not in args.only:
                continue
            dest = args.out / name
            dest.mkdir(parents=True, exist_ok=True)
            with s.deadline(120):
                page = build(s, swap)
                if not ctl:
                    ctl = tree(s, page, 0, "", dest)
                rc = []
                for path, val in steps:
                    rc.append(s.ltn(f'qz_fill_set("{page}", 0, 0, "{apath(path)}", {float(val)})'))
                t = tree(s, page, 0, "", dest)
                row: dict[str, Any] = {
                    "steps": steps,
                    "swap": swap,
                    "rc": rc,
                    "changed": {k: [ctl.get(k), v] for k, v in t.items() if ctl.get(k) != v},
                    "png": export(s, page, dest, "specimen", 900),
                }
                s.lt(f"win -a {page};")
                (dest / "specimen.opju").unlink(missing_ok=True)  # Save does not overwrite
                row["saved"] = bool(s.app.Save(fwd(dest) + "/specimen.opju"))
            rows[name] = row
            print(name, rc, len(row["changed"]), flush=True)
    finally:
        s.close()
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1, default=str), "utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
