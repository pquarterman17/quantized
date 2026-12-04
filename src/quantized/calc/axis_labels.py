"""Tick labels and special ticks for matplotlib export (plan item 54: P21-P24, P30).

The export half of ``frontend/src/lib/axisLabelsDraw.ts``; the fields are ``lines["labels"]``
and ``lines["special"]`` of the axis format (``calc.axis_lines`` validates them), plus the older
``rotate``:

* ``labels.show`` False hides the tick labels (both sides of the axis); ``color`` colours them;
  ``family`` is a font family resolved as the figure's own font choice is (an absent family
  falls back to an installed twin or DejaVu); ``bold`` makes them bold.
* ``rotate`` (degrees, counter-clockwise) turns the labels of an X *and* a Y axis.
* ``special`` -- a typed tick (``custom.at``), found by its position, with a colour for its tick
  and its label, a tick length in points and a grid line of its own.

Pure: matplotlib objects in, nothing returned. A position that is not a typed tick is ignored.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.axis_style_dash import grid_linestyle
from quantized.calc.figure_fonts import resolve_font

__all__ = ["apply_special_ticks", "apply_tick_labels"]

_LABEL_SIDE = {"bottom": "labelbottom", "left": "labelleft", "right": "labelright"}


def apply_tick_labels(
    ax: Any, which: str, axis: Any, labels: Mapping[str, Any], *, side: str
) -> None:
    """``labels`` (``lines["labels"]``) on ``ax``'s ``which`` axis drawn on ``side``."""
    flag = _LABEL_SIDE.get(side)
    if labels.get("show") is not None and flag:
        ax.tick_params(axis=which, **{flag: bool(labels["show"])})
    if labels.get("color") is not None:
        ax.tick_params(axis=which, labelcolor=labels["color"])
    family = labels.get("family")
    if family:
        res = resolve_font(str(family), "sans-serif")
        chain = [res.family] if res.family == "DejaVu Sans" else [res.family, "DejaVu Sans"]
        ax.tick_params(axis=which, labelfontfamily=chain)
    if labels.get("bold"):
        # Tick objects made later copy the first one's label properties, so bold the existing ones.
        for tick in axis.get_major_ticks():
            tick.label1.set_fontweight("bold")
            tick.label2.set_fontweight("bold")


def apply_special_ticks(axis: Any, special: Sequence[Mapping[str, Any]]) -> None:
    """The look of each ``special`` tick, found by its position among the major ticks."""
    locs = [float(v) for v in axis.get_majorticklocs()]
    ticks = axis.get_major_ticks(len(locs))
    for sp in special:
        at = sp["at"]
        close = [i for i, v in enumerate(locs) if math.isclose(v, at, rel_tol=1e-9, abs_tol=1e-12)]
        idx = close[0] if close else None
        if idx is None:
            continue
        tick = ticks[idx]
        color = sp.get("color")
        if color is not None:
            for line in (tick.tick1line, tick.tick2line):
                line.set_color(color)
            for label in (tick.label1, tick.label2):
                label.set_color(color)
        if sp.get("length") is not None:
            for line in (tick.tick1line, tick.tick2line):
                line.set_markersize(sp["length"])
        grid = sp.get("grid")
        if grid is not None:
            width = grid.get("width")
            tick.gridline.set_visible(True)
            if grid.get("color") is not None:
                tick.gridline.set_color(grid["color"])
            lw = float(width) if width is not None else 0.8
            tick.gridline.set_linewidth(lw)
            tick.gridline.set_alpha(1.0)
            tick.gridline.set_linestyle(grid_linestyle(grid.get("dash"), lw))
