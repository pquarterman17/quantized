"""Side-by-side vs overlaid multi-column histogram specimens (``hist-layout`` lane, wave 35).

F-825 left open why a grouped, unstacked histogram of several columns is drawn side by side
(SOP_meas Graph7 / 8 / 16: ``Overlap`` 0 clusters the bars) or overlaid (a fresh ``Hist``: no
``Overlap`` changes it). Every variant builds the SAME three columns by a different route (the
template, per-column ``plotxy``, regrouping), exports a PNG, reads back the layer's group nodes and
saves ``<name>.opju`` for ``opju_unpack_diff.py`` / ``hist_layout_judge_w27.py``.

    uv run --no-project --with pywin32 python tools/plot_corpus/hist_side_w35.py [--only NAME]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from hist_layout_w27 import DATA  # noqa: E402
from names_w52 import export, fwd, start, tree  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w35" / "hist_layout"
KEYS = ("Increment/Nester", "Increment/Stretch", "Spacing/Overlap", "Spacing/Gap", "Stack/Offset")


def book(s: Any) -> str:
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt(f"wks.ncols = {len(DATA)};")
    for c, col in enumerate(DATA):
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in col], 0, c)
    return short


def route_template(s: Any, short: str) -> str:
    s.lt(f"win -a {short}; worksheet -s 1 0 {len(DATA)} 0; worksheet -p 219 Hist;")
    return s.lts('"%H"')


def route_plotxy(s: Any, short: str) -> str:
    s.lt(f"win -a {short};")
    s.lt(f"plotxy iy:=[{short}]1!1 plot:=219;")
    page = s.lts('"%H"')
    for c in range(2, len(DATA) + 1):
        s.lt(f"plotxy iy:=[{short}]1!{c} plot:=219 ogl:=1;")
    return page


# name -> (route, then: ungroup / group, extra LabTalk)
VARIANTS: dict[str, tuple[Any, tuple[str, ...]]] = {
    "tpl": (route_template, ()),
    "tpl_ungroup": (route_template, ("ungroup",)),
    "tpl_regroup": (route_template, ("ungroup", "group")),
    "plotxy": (route_plotxy, ()),
    "plotxy_group": (route_plotxy, ("group",)),
    "plotxy_ungroup": (route_plotxy, ("ungroup",)),
    # the group's Increment lists written directly (Origin C ``nVals``): "incr:<nester>:<stretch>"
    "tpl_n0": (route_template, ("incr:0:",)),
    "tpl_n01": (route_template, ("incr:0,1:",)),
    "tpl_s11": (route_template, ("incr::1,1",)),
    "tpl_n0s11": (route_template, ("incr:0:1,1",)),
    "tpl_n01s11": (route_template, ("incr:0,1:1,1",)),
    "pxg_n1s01": (route_plotxy, ("group", "incr:1:0,1")),
    # does the group's Gap decide it? (the plotxy route draws Gap 20, the template Gap 0)
    "pxg_gap0": (route_plotxy, ("group", "apply:-1:Groups/All/Spacing/Gap:0")),
    "tpl_gap20": (route_template, ("apply:-1:Groups/All/Spacing/Gap:20",)),
    "tpl_gap20_ov50": (
        route_template,
        ("apply:-1:Groups/All/Spacing/Gap:20", "apply:-1:Groups/All/Spacing/Overlap:-50"),
    ),
}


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
        if not s.load_oc(HERE / "qz_w27.c", args.out / "_oc27"):
            raise RuntimeError("qz_w27.c failed to compile")
        if not s.load_oc(HERE / "qz_w35.c", args.out / "_oc35"):
            raise RuntimeError("qz_w35.c failed to compile")
        for name, (route, steps) in VARIANTS.items():
            if args.only and name not in args.only:
                continue
            with s.deadline(180):
                page = route(s, book(s))
                s.lt(f"win -a {page}; page.active = 1;")
                rc = []
                for st in steps:
                    if st.startswith("apply:"):  # apply:<plot or -1>:<path>:<value> (qz_w27.c)
                        _, ip, path, val = st.split(":")
                        rc.append(s.ltn(f'qz_w27_apply("{page}",0,{ip},"{path}",{float(val)},0)'))
                        continue
                    if st.startswith("incr:"):
                        _, nes, stre = st.split(":")
                        rc.append(s.ltn(f'qz_w35_incr("{page}", 0, "{nes}", "{stre}")'))
                        continue
                    fn = "qz_w35_ungroup" if st == "ungroup" else "qz_w35_group"
                    call = (
                        f'{fn}("{page}", 0)'
                        if st == "ungroup"
                        else f'{fn}("{page}", 0, 0, {len(DATA) - 1})'
                    )
                    rc.append(s.ltn(call))
                lay = tree(s, page, 0, "", args.out)
                full = {"layer": tree(s, page, -1, "", args.out), "plot0": lay}
                (args.out / f"{name}_trees.json").write_text(json.dumps(full), encoding="utf-8")
                row: dict[str, Any] = {
                    "rc": rc,
                    "nplots": s.ltn("layer.nplots"),
                    "layer": {k: v for k, v in lay.items() if any(t in k for t in KEYS)},
                    "png": export(s, page, args.out, name, 800),
                }
                s.lt(f"win -a {page};")
                row["saved"] = bool(s.app.Save(fwd(args.out) + f"/{name}.opju"))
            rows[name] = row
            print(name, row["rc"], row["nplots"], row["layer"], flush=True)
    finally:
        s.close()
    (args.out / "readback.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
