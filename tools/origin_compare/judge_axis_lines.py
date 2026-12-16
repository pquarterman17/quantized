"""Judge the axis lines and tick decimals the importer reads (F-1260, F-1262) against the
``export_axis_lines.py`` read-back.

For every project the oracle exported (``run_axis_oracle.py`` output directory), imports it as the
app does and joins each figure layer to the COM layer by ``(page name, layer number)``. Per axis:

* ``sides``: the figure's ``axis_sides`` (the lines Origin draws, said only when not all four)
  against ``layer.<axis>.showAxes`` (bit 1 bottom / left, bit 2 top / right), per side:
  ``equal_*`` (claim = Origin), ``contradicted_*`` (a wrong line), ``silent_shown`` (nothing said,
  Origin draws it: the box the app always drew is right) and ``silent_hidden_MISS`` (nothing said,
  Origin hides it: a miss, never a wrong value);
* ``decimals``: ``tick_decimals`` against ``layer.<axis>.label.decPlaces`` (-1 automatic).

Usage::

    uv run python tools/origin_compare/judge_axis_lines.py <oracle_dir> [--root <test-data root>]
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


_SIDES = {"x": (("bottom", 1), ("top", 2)), "y": (("left", 1), ("right", 2))}


def _sides(fig: dict[str, Any], axis: str, row: dict[str, Any]) -> list[str]:
    """One verdict per side of the axis: the figure's ``axis_sides`` claim against showAxes."""
    claim = fig.get("axis_sides")
    out = []
    for name, bit in _SIDES[axis]:
        shown = int(row["showAxes"] or 0) & bit != 0
        if claim is None:  # silent: the box the app always drew
            out.append("silent_shown" if shown else "silent_hidden_MISS")
        elif name in claim:
            out.append("equal_shown" if shown else "contradicted_shown")
        else:
            out.append("equal_hidden" if not shown else "contradicted_hidden")
    return out


def _decimals(fig: dict[str, Any], axis: str, row: dict[str, Any]) -> str:
    com = row["decPlaces"]
    claim = (fig.get("tick_decimals") or {}).get(axis)
    if claim is not None:
        return "equal" if com == claim else "contradicted"
    return "unclaimed_set" if com is not None and com >= 0 else "unclaimed_auto"  # hidden / sci


def judge(oracle: Path, root: Path) -> dict[str, Counter[str]]:
    from quantized.routes.parsers import _import_with_books  # heavy: after the path insert

    status = json.loads((oracle / "status.json").read_text(encoding="utf-8"))
    out: dict[str, Counter[str]] = {k: Counter() for k in ("sides", "decimals", "files")}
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
                for verdict in _sides(fig, axis, row[axis]):
                    out["sides"][verdict] += 1
                out["decimals"][_decimals(fig, axis, row[axis])] += 1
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
