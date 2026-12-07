"""A legend outside the right of a figure with a second Y axis stands clear of that axis.

``legend_kwargs`` hangs an "outside right" legend 2 % of the axes' width past the right frame edge
(``bbox_to_anchor=(1.02, 0.5)``). With a second (or third) Y axis on the right, its tick numbers
and its title are drawn exactly there: the legend sat against them, over the title (2026-12-06).
:func:`clear_right_axes` measures how far the twin axes reach past the frame and moves the legend's
anchor to just beyond that, by a distance in points so it holds when the axes resize at save time.
A figure whose legend is anywhere else, or has no second axis, is not touched.

Pure layer: mutates the passed matplotlib axes.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = ["GAP_PT", "clear_right_axes"]

GAP_PT = 6.0  # clear space between the right axis' numbers (or title) and the legend
_OUTSIDE_RIGHT_X = 1.02  # figure_overrides.legend_kwargs: the "outside right" anchor, axes fraction
_TOL = 1e-6


def clear_right_axes(fig: Any, ax: Any, twins: Sequence[Any]) -> None:
    """Move the "outside right" legend of ``ax`` past the numbers and titles of ``twins``."""
    legend = ax.get_legend()
    if legend is None or not twins:
        return
    anchor = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
    if abs(anchor.x0 - _OUTSIDE_RIGHT_X) > _TOL or abs(anchor.width) > _TOL:
        return  # not the "outside right" anchor: a typed position stays where it was put
    with heavy_imports("matplotlib.transforms"):
        from matplotlib.transforms import ScaledTranslation
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    frame_right = float(ax.bbox.x1)
    reach = max(float(t.get_tightbbox(renderer).x1) for t in twins) - frame_right
    wanted_pt = reach / fig.dpi * 72.0 + GAP_PT
    own_pt = (_OUTSIDE_RIGHT_X - 1.0) * float(ax.bbox.width) / fig.dpi * 72.0
    if wanted_pt <= own_pt:
        return  # the right axis draws nothing past its frame: the legend's own gap suffices
    shift = ScaledTranslation(wanted_pt / 72.0, 0.0, fig.dpi_scale_trans)
    legend.set_bbox_to_anchor((1.0, anchor.y0), transform=ax.transAxes + shift)
