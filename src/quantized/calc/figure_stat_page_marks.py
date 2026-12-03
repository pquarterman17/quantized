"""An Origin box / violin / strip page's colour legend and significance stars in the export.

The export twin of the Statistics stage's ``statDrawPageMarks.ts``. Which marks hold is decided by
the CLIENT, live against the columns it draws (``components/Stage/statPageMarks.ts``: the legend
only while every group has as many plotted columns as the page has entries, the stars only while the
drawn slots are the ones they were written for); this module draws what it is given, so screen and
figure cannot disagree and no second rule exists here.

Payload (``page_marks``)::

    {"legend": [(label, colour), ...],            # entry k names colour k
     "legend_loc": "upper left" | "upper right" | "lower left" | "lower right",
     "stars":  [{"x": box-axis, "y": value, "text": str, "anchor": "tc" | "bc"}, ...]}

The box axis is the screen's: box k sits at ``x = k`` and the axis runs ``0.5`` to ``n + 0.5``, so
a star is at the same fraction of the plot width as on screen
(``tests/fixtures/wire/stat_page_marks.json``). A star outside the axis is refused, never drawn
somewhere else; one whose y falls outside the drawn value axis is clipped away by matplotlib, as the
screen skips it. ``tc`` hangs the text below ``(x, y)`` and ``bc`` stands it on it.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_labels import safe_mathtext_label
from quantized.heavy_import import heavy_imports

__all__ = ["LEGEND_LOCS", "MAX_LEGEND", "MAX_STARS", "draw_page_marks", "legend_rows"]

MAX_LEGEND = 12
MAX_STARS = 400
_ANCHORS = {"tc": "top", "bc": "bottom"}
LEGEND_LOCS = ("upper left", "upper right", "lower left", "lower right")


def legend_rows(labels: Sequence[str], palette: Sequence[str] | None) -> list[tuple[str, str]]:
    """``(label, colour)`` per legend entry: entry k in colour k, ``palette[k % len]`` as the boxes
    are coloured (``figure_stat_colors.level_colors``), matplotlib's ``C<k>`` without a palette."""
    return [
        (str(t), str(palette[k % len(palette)]) if palette else f"C{k % 10}")
        for k, t in enumerate(labels)
    ]


def _check(marks: dict[str, Any], n_slots: int) -> None:
    legend = marks.get("legend") or []
    stars = marks.get("stars") or []
    if len(legend) > MAX_LEGEND or len(stars) > MAX_STARS:
        raise ValueError("too many page marks")
    if marks.get("legend_loc", LEGEND_LOCS[0]) not in LEGEND_LOCS:
        raise ValueError(f"legend_loc must be one of {LEGEND_LOCS}")
    for s in stars:
        x, y = float(s["x"]), float(s["y"])
        if not (math.isfinite(x) and math.isfinite(y)):
            raise ValueError("a significance mark must have a finite position")
        if not 0.5 <= x <= n_slots + 0.5:
            raise ValueError(f"a significance mark at x={x} is outside the {n_slots} plotted boxes")
        if s["anchor"] not in _ANCHORS:
            raise ValueError("a significance mark's anchor must be 'tc' or 'bc'")


def draw_page_marks(ax: Any, n_slots: int, marks: dict[str, Any] | None) -> None:
    """Draw the legend (upper left, boxed) and the stars into ``ax``; ``None`` / empty: no-op."""
    if not marks or not (marks.get("legend") or marks.get("stars")):
        return
    _check(marks, n_slots)
    legend = marks.get("legend") or []
    stars = marks.get("stars") or []
    if stars:
        ax.set_xlim(0.5, n_slots + 0.5)  # the box axis the stars' x is measured on
        for s in stars:
            ax.annotate(
                str(s["text"]), (float(s["x"]), float(s["y"])), ha="center",
                va=_ANCHORS[s["anchor"]], fontsize="medium", color="black", zorder=6,
                gid="page-star",
            )
    if legend:
        with heavy_imports("matplotlib.patches"):
            from matplotlib.patches import Patch
        leg = ax.legend(
            handles=[Patch(facecolor=c, edgecolor=c) for _, c in legend],
            labels=[safe_mathtext_label(t) for t, _ in legend],
            loc=marks.get("legend_loc", "upper left"),
            frameon=True,
            fancybox=False, edgecolor="black", framealpha=1.0,
        )
        leg.set_gid("stat-color-legend")
