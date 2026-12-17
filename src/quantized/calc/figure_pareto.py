"""Export side of the Stat Stage Pareto chart (``Stage/statRenderPareto.ts``).

Draws exactly the vertices of ``calc.statplots_pareto.pareto_geometry``; the canvas maps the
same vertices to pixels and ``tests/fixtures/wire/stat_pareto.json`` pins the two together.
Artists carry gids (``pareto-bar-<k>``, ``pareto-line``, ``pareto-table``) for tests and audits.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any

import matplotlib as mpl

from quantized.calc.figure_category_axis import _axis_metrics
from quantized.calc.figure_label_step import category_label_plan, remember_step, thinned
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_pareto_table import TABLE_FONT_PT, plan_table_header
from quantized.calc.figure_qq import qq_linestyle
from quantized.calc.figure_stat_bar_values import record_series
from quantized.calc.statplots_pareto import pareto_geometry, pareto_series
from quantized.heavy_import import heavy_imports

__all__ = ["draw_pareto", "check_pareto_colors"]

# The table under the axis is its header (the category names) plus the geometry's rows, each this
# fraction of the axes height; the x title is pinned just below it (as the canvas draws it), so
# the category names, the rows and the title never share a line. The cells are centred under their
# category (as the canvas draws them), so a value never sits to the right of its name.
TABLE_ROW_FRACTION = 0.07
TITLE_GAP = 0.02


_CSS_FUNCTION = re.compile(r"^\s*[A-Za-z][\w-]*\(.*\)\s*$")


def check_pareto_colors(opts: Mapping[str, Any]) -> None:
    """Refuse a colour matplotlib cannot read, naming the field (not matplotlib's own text)."""
    with heavy_imports("matplotlib.colors"):
        from matplotlib.colors import is_color_like
    for field in ("bar_color", "line_color"):
        value = opts.get(field)
        if value and not is_color_like(value):
            # only an actual CSS function (oklch(...), color-mix(...)) gets the CSS note: any other
            # string (a typo, "red-ish") is simply not a colour
            css = isinstance(value, str) and _CSS_FUNCTION.match(value) is not None
            note = (
                "a CSS function like oklch(...) cannot be read; send a hex colour"
                if css
                else f"{value!r} is not a colour"
            )
            raise ValueError(f"{field} must be a colour such as #rrggbb ({note})")


def _category_labels(ax: Any, names: Sequence[str]) -> None:
    """The names under the bars: upright when they fit their slots, else turned 45 degrees (90 when
    the slots are narrower than 45-degree lines need), only every ``step``-th kept and the x title
    saying so (``lib/categoryLabelStep``, the canvas's twin). Names that fit keep the layout they
    always had: upright up to six categories, 45 degrees beyond."""
    measure, size, pitch = _axis_metrics(ax, len(names))
    line_h = size * 1.25
    widest = max((measure(s) for s in names), default=0.0)
    rotation, step = category_label_plan(widest, pitch, line_h)
    if rotation == 0 and len(names) > 6 and pitch >= line_h * math.sqrt(2):
        rotation = 45  # the legacy turn: more than six names, and 45-degree lines do not touch
    remember_step(ax, step)
    ax.set_xticklabels(thinned(names, step), rotation=rotation,
                       ha="right" if rotation == 45 else "center")
    ax._qz_refit_labels = lambda pt: _refit_labels(ax, names, pt)


def _refit_labels(ax: Any, names: Sequence[str], size_pt: float) -> None:
    """The same layout planned for tick labels of ``size_pt`` (the page's own tick size, applied
    by ``figure_stat_axes`` after the draw): names that fit at the default size can touch at a
    larger one, so the turn and the step are decided again over the size they are drawn at."""
    with mpl.rc_context({"xtick.labelsize": size_pt}):
        _category_labels(ax, names)
    ax.tick_params(axis="x", labelsize=size_pt)


def draw_pareto(
    ax: Any, data: Sequence[Any], labels: Sequence[str] | None, opts: Mapping[str, Any]
) -> dict[str, Any]:
    """Draw one Pareto panel on ``ax``: ``labels`` is one category per row and ``data`` one value
    per row (empty = count the rows, ``opts["count"]``). Returns the geometry drawn."""
    count = bool(opts.get("count", True))
    check_pareto_colors(opts)
    if not count and opts.get("value_categorical"):
        name = opts.get("value_label") or "the value column"
        raise ValueError(
            f'"Sum of" needs a numeric column, and {name!r} holds text categories: '
            "pick a numeric column or count the rows"
        )
    if not labels:
        raise ValueError("a Pareto chart needs one category label per row")
    if not count and len(data) != len(labels):
        raise ValueError("a Pareto chart of values needs one value per row")
    keep_order = bool(opts.get("keep_order", False))
    res = pareto_series(labels, None if count else data, keep_order)
    # The table's first row names the summed column: plain text, like the category names.
    value_label = opts.get("value_label")
    row_name = None if count or not value_label else safe_mathtext_label(str(value_label))
    geo = pareto_geometry(
        res, bool(opts.get("table", False)), row_name, opts.get("cutoff"),
        bool(opts.get("centred", False)), float(opts.get("right_max") or 100.0),
    )
    bar_color = opts.get("bar_color") or "C0"
    line_color = opts.get("line_color") or "C3"
    for k, (x0, x1, y0, y1) in enumerate(geo["bars"]):
        ax.bar((x0 + x1) / 2, y1 - y0, width=x1 - x0, bottom=y0, color=bar_color, zorder=2,
               gid=f"pareto-bar-{k}")
    if opts.get("bar_value_origin"):
        # the labels Origin drew on the bars (F-1470), written once the layout is final
        bars = geo["bars"]
        look = {"bar_value_origin": opts["bar_value_origin"],
                "bar_value_color": opts.get("bar_value_color")}
        record_series(
            ax, look, [(x0 + x1) / 2 for x0, x1, _, _ in bars],
            bars[0][1] - bars[0][0] if bars else 1.0,
            [y0 for _, _, y0, _ in bars], [y1 - y0 for _, _, y0, y1 in bars], None, False,
        )
    ax.set_xlim(*geo["x_domain"])
    ax.set_ylim(*geo["y_domain"])
    ax2 = ax.twinx()
    xs, ys = zip(*geo["line"], strict=True)
    # not clipped: the line starts on the axes' bottom-left corner and ends on the top-right one
    # (100 %), and a clipped marker there would be drawn half (the canvas draws it whole)
    ax2.plot(xs, ys, color=line_color, marker="o", markersize=4, zorder=3, gid="pareto-line",
             clip_on=False, linestyle=qq_linestyle(opts.get("line_dash"), 1.5, "-"))
    ax2.set_ylim(*geo["y2_domain"])
    ref = geo.get("cutoff")
    if ref:  # Origin's reference: dashed, right axis to the line, then down to the category axis
        for name in ("horizontal", "vertical"):
            rx, ry = zip(*ref[name], strict=True)
            ax2.plot(rx, ry, color="0.35", linewidth=0.8, linestyle=(0, (3, 3)), zorder=2.5,
                     gid=f"pareto-cutoff-{name}")
    ax2.set_ylabel(safe_mathtext_label(str(opts.get("right_label") or "Cumulative %")))
    ax.set_xticks(range(len(res["labels"])))
    names = [safe_mathtext_label(s) for s in res["labels"]]
    tab = geo.get("table")
    if tab:
        ax.set_xticklabels([])
        measure, size, pitch = _axis_metrics(ax, len(names))
        head = plan_table_header(names, lambda s: measure(s) * TABLE_FONT_PT / size, pitch)
        height = TABLE_ROW_FRACTION * (len(tab["rows"]) + head.rows)
        t = ax.table(
            cellText=tab["cells"], rowLabels=tab["rows"], colLabels=head.texts,
            bbox=[0.0, -height, 1.0, height], cellLoc="center", edges="open",
        )
        ax.xaxis.set_label_coords(0.5, -height - TITLE_GAP)
        t.set_gid("pareto-table")
        t.auto_set_font_size(False)
        t.set_fontsize(TABLE_FONT_PT)
        for (row, col), cell in t.get_celld().items():
            if row != 0 or col < 0:
                continue
            # the header row grows; the table is scaled to the bbox
            cell.set_height(cell.get_height() * head.rows)
            cell.get_text().set_fontsize(TABLE_FONT_PT * head.scale)
            if head.rotation:
                cell.get_text().set_rotation(head.rotation)
                cell.get_text().set_va("top" if head.rotation == 90 else "center")
    else:
        _category_labels(ax, names)
    return geo
