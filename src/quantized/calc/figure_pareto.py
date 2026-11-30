"""Export side of the Stat Stage Pareto chart (``Stage/statRenderPareto.ts``).

Draws exactly the vertices of ``calc.statplots_pareto.pareto_geometry``; the canvas maps the
same vertices to pixels and ``tests/fixtures/wire/stat_pareto.json`` pins the two together.
Artists carry gids (``pareto-bar-<k>``, ``pareto-line``, ``pareto-table``) for tests and audits.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.statplots_pareto import pareto_geometry, pareto_series

__all__ = ["draw_pareto"]


def draw_pareto(
    ax: Any, data: Sequence[Any], labels: Sequence[str] | None, opts: Mapping[str, Any]
) -> dict[str, Any]:
    """Draw one Pareto panel on ``ax``: ``labels`` is one category per row and ``data`` one value
    per row (empty = count the rows, ``opts["count"]``). Returns the geometry drawn."""
    count = bool(opts.get("count", True))
    if not labels:
        raise ValueError("a Pareto chart needs one category label per row")
    if not count and len(data) != len(labels):
        raise ValueError("a Pareto chart of values needs one value per row")
    res = pareto_series(labels, None if count else data)
    geo = pareto_geometry(res, bool(opts.get("table", False)))
    bar_color = opts.get("bar_color") or "C0"
    line_color = opts.get("line_color") or "C3"
    for k, (x0, x1, y0, y1) in enumerate(geo["bars"]):
        ax.bar((x0 + x1) / 2, y1 - y0, width=x1 - x0, bottom=y0, color=bar_color, zorder=2,
               gid=f"pareto-bar-{k}")
    ax.set_xlim(*geo["x_domain"])
    ax.set_ylim(*geo["y_domain"])
    ax2 = ax.twinx()
    xs, ys = zip(*geo["line"], strict=True)
    ax2.plot(xs, ys, color=line_color, marker="o", markersize=4, zorder=3, gid="pareto-line")
    ax2.set_ylim(*geo["y2_domain"])
    ax2.set_ylabel(safe_mathtext_label(str(opts.get("right_label") or "Cumulative %")))
    ax.set_xticks(range(len(res["labels"])))
    names = [safe_mathtext_label(s) for s in res["labels"]]
    tab = geo.get("table")
    if tab:
        ax.set_xticklabels([])
        t = ax.table(
            cellText=tab["cells"], rowLabels=tab["rows"], colLabels=names, loc="bottom",
            cellLoc="right", edges="open",
        )
        t.set_gid("pareto-table")
        t.auto_set_font_size(False)
        t.set_fontsize(8)
    else:
        ax.set_xticklabels(names, rotation=45 if len(names) > 6 else 0,
                           ha="right" if len(names) > 6 else "center")
    return geo
