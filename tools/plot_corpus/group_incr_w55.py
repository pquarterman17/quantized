"""Plot-group increment specimens (item 51, ``plot-groups`` lane, wave 55; ledger F-545 onward).

One variant = one fresh book of five identical Y columns plotted as line + symbol (one layer, one
plot group), ONE increment setting changed, then: the grouped layer's tree leaves (``Groups/All``)
and its PNG, the saved ``<name>.opju`` (for ``opju_unpack_diff.py``), and the DRAWN style of each
member read after ``GraphLayer::UngroupPlots`` in memory (colour, shape, dash: what
``group_member_oracle`` reads). ``Origin.Application`` only, through ``OriginSession``;
output under ``--out``.

    uv run --no-project --with pywin32 python tools/plot_corpus/group_incr_w55.py [--only NAME]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from curve_style_oracle import read_layer  # noqa: E402
from names_w52 import export, fwd, start, tree  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

DEFAULT_OUT = Path.home() / "origin_specimens_w55"
NCURVES = 5
XS = [float(i) for i in range(1, 9)]
KIND = "Line+Symbol"


# name -> steps: ("arr", which, "v,v,v") | ("lt", labtalk)
def _a(which: str, v: str) -> tuple[str, ...]:
    return ("arr", which, v)


VARIANTS: dict[str, tuple[tuple[str, ...], ...]] = {
    "base": (),
    "base2": (),
    "n01": (_a("Nester", "0,1"),),
    "e8_base": (),
    "e8_n03": (_a("Nester", "0,3"),),
    "e8_n03_sub2": (_a("Nester", "0,3"), _a("Subgroup", "2,0,0,0")),
    "e8_n03_sub3": (_a("Nester", "0,3"), _a("Subgroup", "3,0,0,0")),
    "e8_n30_sub2": (_a("Nester", "3,0"), _a("Subgroup", "2,0,0,0")),
    "e8_n03_sub2b": (_a("Nester", "0,3"), _a("Subgroup", "0,0,0,2")),
    "e8_n0_s2": (_a("Stretch", "2,0,0"),),
    "sc_base": (),
    "sc_n0": (_a("Nester", "0"),),
    "sc_n3": (_a("Nester", "3"),),
    "sc_n03": (_a("Nester", "0,3"),),
    "sc_n30": (_a("Nester", "3,0"),),
    "sc_n03_sub": (_a("Nester", "0,3"), _a("Subgroup", "2,0,0,0")),
    "sc_n03_sub3": (_a("Nester", "0,3"), _a("Subgroup", "0,0,0,2")),
    "sc_n3_s2": (_a("Nester", "3"), _a("Stretch", "0,0,0,2")),
    "sc_n4": (_a("Nester", "4"),),
    "sc_n1": (_a("Nester", "1"),),
    "sc_n5": (_a("Nester", "5"),),
    "sc_n6": (_a("Nester", "6"),),
    "sc_n7": (_a("Nester", "7"),),
    "sc_n8": (_a("Nester", "8"),),
    **{f"k{k}": (_a("Nester", str(k)),) for k in range(1, 10)},
    "n1": (_a("Nester", "1"),),
    "n0_1": (_a("Nester", "1,0"),),
    "n012": (_a("Nester", "0,1,2"),),
    "n2": (_a("Nester", "2"),),
    "s000": (_a("Stretch", "0,0,0"),),
    "s100": (_a("Stretch", "1,0,0"),),
    "s200": (_a("Stretch", "2,0,0"),),
    "s300": (_a("Stretch", "3,0,0"),),
    "s010": (_a("Stretch", "1,1,0"),),
    "s001": (_a("Stretch", "1,0,1"),),
    "sub200": (_a("Subgroup", "2,0,0"),),
    "sub300": (_a("Subgroup", "3,0,0"),),
    "sub020": (_a("Subgroup", "0,2,0"),),
    "n01_sub020": (_a("Nester", "0,1"), _a("Subgroup", "0,2,0")),
}


def build(s: Any, kind: str = "202 Line+Symbol", ncurves: int = NCURVES) -> str:
    s.app.NewProject()
    s.lt('newbook name:="Specimen" sheet:=1 option:=lsname;')
    short = s.lts('"%H"')
    s.lt(f"wks.ncols = {NCURVES + 1};")
    s.app.PutWorksheet(f"[{short}]1", [[v] for v in XS], 0, 0)
    s.lt("wks.col1.type = 4;")
    for c in range(NCURVES):
        ys = [v + 1.0 * c for v in XS]
        s.app.PutWorksheet(f"[{short}]1", [[v] for v in ys], 0, c + 1)
    s.lt(f"win -a {short}; worksheet -s 2 0 {NCURVES + 1} 0;")
    s.lt(f"worksheet -p {kind};")
    page = s.lts('"%H"')
    s.lt(f"win -a {page}; page.active = 1; layer -c;")
    return page


def members(s: Any, page: str, out: Path) -> list[dict[str, Any]]:
    """The drawn style of each member: ungroup in memory, then the grouped read-back's fields."""
    s.ltn(f'qz_cs_ungroup("{page}", 0)')
    lay = read_layer(s, page, 0, out)
    keys = ("get_color", "get_kind", "get_dash", "get_width", "get_size", "get_connect")
    tk = {
        "/Symbol/Interior": "interior",
        "/Global/SymbolFillColor": "fill",
        "/Global/SymbolEdgeColor": "edge",
    }
    out = []
    for p in lay["plots"]:
        m = {k: p.get(k) for k in keys}
        for tp, v in p.get("tree", {}).items():
            for suffix, nm in tk.items():
                if tp.endswith(suffix) and "/Groups/" not in tp:
                    m[nm] = v
        out.append(m)
    return out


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
        for oc, sub in (("qz_curve.c", "_occ"), ("qz_w55.c", "_oc55")):
            if not s.load_oc(HERE / oc, args.out / sub):
                raise RuntimeError(f"{oc} failed to compile")
        for name, steps in VARIANTS.items():
            if args.only and name not in args.only:
                continue
            with s.deadline(240):
                kind = "201 Scatter" if name.startswith("sc_") else "202 Line+Symbol"
                page = build(s, kind, 8 if name.startswith("e8_") else NCURVES)
                rc = []
                for st in steps:
                    if st[0] == "arr":
                        rc.append(s.ltn(f'qz_w55_arr("{page}", 0, "{st[1]}", "{st[2]}")'))
                    elif st[0] == "lt":
                        rc.append(s.lt(st[1]))
                s.lt(f"win -a {page}; page.active = 1; layer -c;")
                grp = tree(s, page, 0, "Groups/All", args.out)
                inc = {k: v for k, v in grp.items() if "Increment" in k or "ListValues" in k}
                png = export(s, page, args.out, name, 700)
                s.lt(f"win -a {page};")
                saved = bool(s.app.Save(fwd(args.out) + f"/{name}.opju"))
                mem = members(s, page, args.out)
            rows[name] = {"rc": rc, "inc": inc, "png": png, "saved": saved, "members": mem}
            (args.out / f"{name}_group.json").write_text(json.dumps(grp), encoding="utf-8")
            nes = inc.get("/Page/Layers/All/Groups/All/Increment/Nester")
            print(
                name,
                rc,
                nes,
                [m["get_color"] for m in mem],
                [m["get_kind"] for m in mem],
                [m["get_dash"] for m in mem],
                [m.get("interior") for m in mem],
                [m["get_size"] for m in mem],
                [m["get_width"] for m in mem],
                flush=True,
            )
    finally:
        s.close()
    prev = args.out / "readback.json"
    old = json.loads(prev.read_text(encoding="utf-8")) if prev.exists() else {}
    old.update(rows)
    prev.write_text(json.dumps(old, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
