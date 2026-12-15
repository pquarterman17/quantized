"""Judge the opposite-side ticks and minor counts the importer reads (F-1110, F-1111) against
the ``export_tick_sides.py`` read-back.

For every project the oracle exported (``run_axis_oracle.py`` output directory), imports it the
way the app does and joins each figure layer to the COM layer by ``(page name, layer number)``.
Per axis it counts what the figure claims against Origin's ``layer.<axis>2.ticks``,
``.showAxes`` (bit 2 = the opposite side is shown), ``.minorTicks`` and ``.type``:
``equal_*`` (claim == read-back), ``contradicted_*`` (claim != read-back) and ``unclaimed_*``
(the figure says nothing; ``unclaimed_shown`` / ``unclaimed_draws_minors`` are the misses).

Usage::

    uv run python tools/origin_compare/judge_tick_sides.py <oracle_dir> [--root <test-data root>]
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "src"))

from quantized.io.origin_project.tick_marks import TICK_STYLES  # noqa: E402

_Axis = dict[str, Any]


def _opposite(claim: dict[str, Any] | None, ax: _Axis) -> str:
    """The verdict on one axis' opposite-side claim."""
    shown = int(ax["showAxes"] or 0) & 2 != 0
    style = int(ax["opposite_ticks"] if ax["opposite_ticks"] is not None else -1)
    primary = int(ax["ticks"] if ax["ticks"] is not None else -2)
    if claim is None:
        return "unclaimed_shown" if shown else "unclaimed_hidden"
    if not shown:
        return "contradicted_not_shown"
    if claim.get("ticks") is True:
        same = style == primary and style in TICK_STYLES and style != 0
        return "equal_ticks" if same else "contradicted_ticks"
    if claim.get("ticks") is False:
        return "equal_no_ticks" if style == 0 else "contradicted_no_ticks"
    differs = style != primary or style not in TICK_STYLES
    return "equal_line_only" if differs else "contradicted_line_only"


def _minor(claim: int | None, ax: _Axis) -> str:
    """The verdict on one axis' minor tick count claim."""
    linear = ax["type"] == 1
    count = int(ax["minorTicks"] or 0)
    if claim is not None:
        return "equal" if linear and count == claim else "contradicted"
    style = int(ax["ticks"] if ax["ticks"] is not None else 0)
    return "unclaimed_draws_minors" if linear and count > 0 and style & 0b1100 else "unclaimed"


def judge(oracle: Path, root: Path) -> dict[str, Counter[str]]:
    from quantized.routes.parsers import _import_with_books  # heavy: after the path insert

    status = json.loads((oracle / "status.json").read_text(encoding="utf-8"))
    out: dict[str, Counter[str]] = {k: Counter() for k in ("opposite", "minor", "files")}
    for rel, st in status.items():
        f = oracle / str(st.get("out", ""))
        if st.get("rc") != 0 or not f.is_file():
            out["files"]["no_oracle"] += 1
            continue
        com = json.loads(f.read_text(encoding="utf-8"))
        if not com.get("load"):
            out["files"]["no_load"] += 1
            continue
        try:
            payload, _ = _import_with_books(root / rel)
        except Exception:  # noqa: BLE001 -- a file the importer rejects has no figures to judge
            out["files"]["import_failed"] += 1
            continue
        out["files"]["judged"] += 1
        layers = {(g, int(r["layer"])): r for g, rows in com["pages"].items() for r in rows}
        for fig in payload.get("figures", []):
            row = layers.get((str(fig.get("name")), int(fig.get("layer", 0))))
            if row is None:
                out["files"]["layer_not_in_oracle"] += 1
                continue
            for axis in ("x", "y"):
                side = (fig.get("tick_sides") or {}).get(axis)
                out["opposite"][_opposite(side, row[axis])] += 1
                out["minor"][_minor((fig.get("minor_ticks") or {}).get(axis), row[axis])] += 1
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("oracle", type=Path)
    ap.add_argument("--root", type=Path, default=HERE.parents[2] / "test-data")
    args = ap.parse_args()
    for k, c in judge(args.oracle, args.root).items():
        print(k, dict(sorted(c.items())))


if __name__ == "__main__":
    main()
