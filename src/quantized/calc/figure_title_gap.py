"""The room between an axis' tick numbers and its title, the same on screen and in the export.

A small panel (a page of an Origin project drawn at 140 px of plot height) shrinks its texts and its
distances by the panel's scale. The canvas keeps its title 3 px clear of the tick numbers however
small the panel is (``lib/panelBandScale.scaledAxis``); the export scaled the title's ``labelpad``
down with the panel, and the title fit (``figure_page_fit``) took it away altogether, so a small
export sat its title against the numbers. Both now floor the gap measured from the tick numbers'
own extent (matplotlib's ``labelpad`` runs from the tick labels' box; the canvas adds the band to
the numbers' font): ``max(MIN_GAP_PX, GAP_EM * title size)``, in px on screen and in points (x 0.75)
in the export. ``tests/fixtures/wire/title_gap.json`` pins both constants for both sides.
"""

from __future__ import annotations

from typing import Any

__all__ = ["GAP_EM", "MIN_GAP_PX", "min_labelpad_pt", "shrink_y_axis"]

GAP_EM = 0.25  # of the title's size
MIN_GAP_PX = 3.0  # the canvas' floor
_PT_PER_PX = 0.75


def min_labelpad_pt(axis: Any) -> float:
    """The least ``labelpad`` (points) ``axis``' title may be given, at its present size."""
    size = float(axis.label.get_fontsize())
    return max(MIN_GAP_PX * _PT_PER_PX, GAP_EM * size)


def shrink_y_axis(ax: Any, s: float) -> None:
    """The tick numbers, tick marks and title of ``ax``'s Y axis at ``s`` times their size, as
    :func:`figure_page_bands.scale_axes` shrinks the first Y axis:
    both take the panel's text size."""
    axis = ax.yaxis
    ticks = axis.get_ticklabels()
    size = float(ticks[0].get_fontsize()) if ticks else 8.0
    lines = axis.get_majorticklines()
    ax.tick_params(
        axis="y",
        labelsize=size * s,
        length=lines[0].get_markersize() * s if lines else 3.0,
        pad=3.5 * s,
    )
    axis.label.set_fontsize(float(axis.label.get_fontsize()) * s)
    axis.offsetText.set_fontsize(size * s)  # the x10^4 multiplier is a tick number too
    axis.labelpad = max(float(axis.labelpad) * s, min_labelpad_pt(axis))
