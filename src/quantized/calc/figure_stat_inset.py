"""The magnifier inset of a statistics plot in the publication renderer.

The screen draws the plot's own painter again over a sub-domain
(``frontend/src/components/Stage/StatInsetBox.tsx``); this is its twin: the SAME draw function
that drew the plot is called on a second axes pinned over it, then both axes are set to the
request's ranges (``calc.statplots_inset`` documents the wire and the coordinates). The source
region is outlined on the main axes and joined to the inset by the connectors the flat plot
draws (``calc.figure_inset.indicate_region``, the shared ``inset_connectors.json`` rule).

Pure layer: matplotlib only.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from typing import Any

from quantized.calc.figure_category_axis import refit_visible_labels
from quantized.calc.figure_inset import indicate_region
from quantized.calc.figure_label_step import panel_hint

__all__ = ["draw_stat_inset"]


def draw_stat_inset(ax: Any, spec: Mapping[str, Any], draw_on: Callable[[Any], Any]) -> Any:
    """Pin ``spec``'s inset over ``ax``, drawn by ``draw_on(inset_axes)``; returns the inset axes.

    ``ax`` must already hold the finished plot. Its limits are set to ``spec["domain"]`` first,
    so the frame the screen mapped the source region on is the one the outline lands on."""
    dom = spec["domain"]
    ax.set_xlim(*dom["x"])
    ax.set_ylim(*dom["y"])
    left, top, width, height = (float(v) for v in spec["at"])
    ins = ax.inset_axes((left, 1.0 - top - height, width, height))
    draw_on(ins)
    x0, x1 = float(spec["x"][0]), float(spec["x"][1])
    y0, y1 = float(spec["y"][0]), float(spec["y"][1])
    ins.set_xlim(x0, x1)
    ins.set_ylim(y0, y1)
    refit_visible_labels(ins)  # thin by the slots the zoom leaves visible, not by all of them
    panel_hint(ins)
    ins.tick_params(labelsize="small")
    indicate_region(ax, ax, (x0, x1, y0, y1), spec["at"], spec.get("lines", True) is not False)
    return ins
