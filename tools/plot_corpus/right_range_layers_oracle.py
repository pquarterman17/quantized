"""Multi-layer specimens for the layer-to-object map of a right-axis range (F-980), from Origin.

``Origin.Application`` only (``OriginSession``: one instance, killed by its exact PID). A graph of
several layers is built and each state is saved with ``layer.y.from`` / ``to``, ``layer.y2.from`` /
``to`` and the layer's ``Axes/Y/IndividualRescale`` / ``Scale2`` nodes read back PER LAYER: which
layers are independent, their ranges (distinct per layer), a layer added and one deleted, and a
linked (Double-Y) page. Output ``<out>/right_range_layers/<tag>.opju`` and ``states.json``.

    uv run --no-project --with pywin32 --with numpy python \
        tools/plot_corpus/right_range_layers_oracle.py specimens --out <specimen dir>
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from stat_right_y_oracle import axes_leaves, fwd, new_session  # noqa: E402
from variant_specimens import refuse_out  # noqa: E402

LT = ("layer.y.from", "layer.y.to", "layer.y2.from", "layer.y2.to")


def build_page(s: Any, layers: int, template: str = "line") -> str:
    """A worksheet of four columns and a graph page of ``layers`` layers (each on its own Y)."""
    rng = np.random.default_rng(3)
    s.lt('newbook name:="RL" sheet:=1 option:=lsname;')
    book = s.lts('"%H"')
    s.lt("wks.ncols = 4;")
    for ci in range(1, 5):
        s.lt(f"wks.col{ci}.type = {4 if ci == 1 else 1};")
        col = np.arange(20.0) if ci == 1 else rng.normal(ci, 0.3, 20)
        s.app.PutWorksheet(f"[{book}]1", [[float(v)] for v in col], 0, ci - 1)
    s.lt(f"win -a {book}; worksheet -s 1 0 2 0; worksheet -p 200 {template};")
    s.lt('string __g$ = ""; doc -e G { __g$ = "%(__g$)%H;"; }')
    page = s.lts("__g$").split(";")[0]
    for _ in range(layers - 1):
        s.lt(f"win -a {page}; layer -n;")
    return page


def read_layers(s: Any, page: str, tmp: Path) -> list[dict[str, Any]]:
    rows = []
    s.lt(f"win -a {page};")
    for li in range(int(s.ltn("page.nlayers") or 0)):
        s.lt(f"win -a {page}; page.active = {li + 1};")
        lf = tmp / "layer.txt"
        s.ltn(f'qz_bx_layer("{page}", {li}, "{fwd(lf)}", 1, 0)')
        rows.append({"index": li, "lt": {q: s.ltn(q) for q in LT}, "axes": axes_leaves(lf)})
    return rows


def set_range(s: Any, page: str, li: int, lo: float | None, hi: float | None, tmp: Path) -> None:
    """Layer ``li`` independent with right range ``lo`` to ``hi`` (``None``: independent off)."""
    lf = tmp / "layer.txt"

    def node(path: str, v: float) -> None:
        s.ltn(f'qz_bx_layer("{page}", {li}, "{fwd(lf)}", 1, 0)')  # a write only takes after a read
        s.ltn(f'qz_w27_apply("{page}", {li}, -1, "Axes/Y/{path}", {v!r}, 0)')

    if lo is None or hi is None:
        node("IndividualRescale", 0)
        return
    node("IndividualRescale", 1)
    node("Scale2/From", lo)
    node("Scale2/To", hi)


def run_specimens(args: argparse.Namespace) -> int:
    out = args.out / "right_range_layers"
    out.mkdir(parents=True, exist_ok=True)
    states: dict[str, Any] = {}
    s = new_session(out)

    def save(tag: str, page: str) -> None:
        s.lt(f"win -a {page};")
        ok = bool(s.app.Save(str((out / f"{tag}.opju").resolve())))
        states[tag] = {"page": page, "saved": ok, "layers": read_layers(s, page, out)}
        print(
            tag,
            [
                (r["axes"].get("IndividualRescale"), r["lt"]["layer.y2.from"])
                for r in states[tag]["layers"]
            ],
            flush=True,
        )

    try:
        plan: dict[str, list[tuple[float, float] | None]] = {
            "a0_none": [None, None, None],
            "b1_l1": [(0.2, 0.7), None, None],
            "b2_l2": [None, (0.2, 0.7), None],
            "b3_l3": [None, None, (0.2, 0.7)],
            "c_l1_l3": [(1.0, 2.0), None, (5.0, 9.0)],
            "d_all": [(0.1, 0.2), (3.0, 4.0), (50.0, 60.0)],
            "e_l3_l2_swapped": [(50.0, 60.0), (3.0, 4.0), (0.1, 0.2)],
        }
        for tag, ranges in plan.items():
            s.app.NewProject()
            page = build_page(s, 3)
            for li, r in enumerate(ranges):
                if r is not None:
                    set_range(s, page, li, r[0], r[1], out)
            save(tag, page)
        # one layer switched off again after being on
        s.app.NewProject()
        page = build_page(s, 3)
        for li, r in enumerate(plan["d_all"]):
            set_range(s, page, li, r[0], r[1], out)  # type: ignore[index]
        set_range(s, page, 1, None, None, out)
        save("f_l2_off_again", page)
        # a layer deleted (the middle one of d_all): the page keeps layers 1 and 3
        s.app.NewProject()
        page = build_page(s, 3)
        for li, r in enumerate(plan["d_all"]):
            set_range(s, page, li, r[0], r[1], out)  # type: ignore[index]
        s.lt(f"win -a {page}; page.active = 2; layer -d;")
        save("g_l2_deleted", page)
        # a layer added after the others carry a range
        s.app.NewProject()
        page = build_page(s, 2)
        set_range(s, page, 0, 1.0, 2.0, out)
        s.lt(f"win -a {page}; layer -n;")
        set_range(s, page, 2, 7.0, 8.0, out)
        save("h_l3_added", page)
        # linked layers: the Double-Y template (layer 2 linked to layer 1)
        s.app.NewProject()
        page = build_page(s, 1, "DoubleY")
        set_range(s, page, 0, 0.3, 0.6, out)
        save("i_doubley_l1", page)
        set_range(s, page, 1, 11.0, 12.0, out)
        save("j_doubley_l1_l2", page)
        s.app.NewProject()
    finally:
        s.close()
        (out / "states.json").write_text(json.dumps(states, indent=1), encoding="utf-8")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sp = sub.add_parser("specimens")
    sp.add_argument("--out", type=Path, required=True)
    args = ap.parse_args(argv)
    refuse_out(args.out)
    sys.stdout.reconfigure(errors="backslashreplace")  # type: ignore[union-attr]
    return run_specimens(args)


if __name__ == "__main__":
    raise SystemExit(main())
