"""The room a reference line's label keeps in the export: clear of the tick marks and the
frame, with a halo in the plot's own colour, and a few points away from its own line.

The canvas twin is ``frontend/src/lib/refLabelBox.ts``; ``tests/fixtures/wire/refline_look.json``
pins the shared numbers (the spec's px clearances) and both read ``PAD_EM``. Pure layer.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from matplotlib.colors import to_rgba
from matplotlib.patheffects import withStroke
from matplotlib.text import Text

__all__ = [
    "PAD_EM", "ROW_GAP_PT", "halo", "inward_reach_pt", "label_boxes", "offset_pt", "refresh_halo",
]

#: The halo's reach round the text, in font heights (the canvas draws the same share).
PAD_EM = 0.15
#: The clear space between two rows of top labels, points.
ROW_GAP_PT = 1.5
_PX_TO_PT = 0.75
_EDGE = {"top": ("x", 1), "bottom": ("x", 0), "left": ("y", 0), "right": ("y", 1)}


def inward_reach_pt(ax: Any, edge: str) -> float:
    """How far the major tick marks on frame ``edge`` (``top``, ``bottom``, ``left``, ``right``)
    reach into the plot, points: the tick's whole length when it points in, half when it crosses
    the frame, nothing when it points out or the side has no ticks."""
    name, index = _EDGE[edge]
    axis = ax.xaxis if name == "x" else ax.yaxis
    ticks = axis.get_major_ticks()
    if not ticks:
        return 0.0
    tick = ticks[0]
    line = tick.tick2line if index else tick.tick1line
    if not line.get_visible():
        return 0.0
    size = float(getattr(tick, "_size", line.get_markersize()))
    direction = getattr(tick, "_tickdir", "out")
    if direction == "in":
        return size
    return size / 2 if direction == "inout" else 0.0


def _plot_colour(ax: Any) -> tuple[float, float, float, float]:
    """The colour the plot stands on, as it is now: the axes' own, else the page's, else none (a
    transparent export has neither while it is saved)."""
    for colour in (ax.get_facecolor(), ax.figure.get_facecolor()):
        rgba = to_rgba(colour)
        if rgba[3] > 0:
            return (*rgba[:3], 1.0)
    return (0.0, 0.0, 0.0, 0.0)


def _halo(ax: Any, fontsize: float) -> list[Any]:
    """A stroke in the plot colour round the glyphs, ``PAD_EM`` of the font on every side."""
    return [withStroke(linewidth=2 * PAD_EM * fontsize, foreground=_plot_colour(ax))]


def halo(ax: Any, fontsize: float) -> list[Any]:
    """The ``path_effects`` of a label: a halo in the plot's own colour (gridlines and ticks do not
    show through the letters, a curve is hidden no more than the letters themselves hide it).
    Kept current by :func:`refresh_halo`."""
    return _halo(ax, fontsize)


def refresh_halo(note: Any) -> None:
    """Give the label's halo the plot's colour as it is while the figure is drawn: a transparent
    export clears the plot's own colour only for the save, and the halo goes with it."""
    note.set_path_effects(_halo(note.axes, note.get_fontsize()))


def label_boxes(notes: Sequence[Any], renderer: Any) -> list[Any]:
    """The boxes of labels placed before this one (text and halo, window px), each put in its place
    first: the figure may not have drawn them yet."""
    k = renderer.points_to_pixels(1.0)
    out = []
    for note in notes:
        note.update_positions(renderer)
        out.append(Text.get_window_extent(note, renderer).padded(PAD_EM * note.get_fontsize() * k))
    return out


def offset_pt(sp: Mapping[str, Any], fontsize: float, reach: float) -> tuple[float, float]:
    """The label's offset from its anchor, points (y up): the spec's clearance, then the halo's
    pad and the tick marks' reach, both pushed away from the frame or the line on the side the
    text is anchored to."""
    pad = PAD_EM * fontsize
    side_x = {"left": 1, "right": -1}.get(sp["ha"], 0)
    side_y = {"bottom": 1, "top": -1}.get(sp["va"], 0)
    across = reach if sp["tick"] in ("left", "right") else 0.0
    along = reach if sp["tick"] in ("top", "bottom") else 0.0
    return (
        sp["dx"] * _PX_TO_PT + side_x * (pad + across),
        -sp["dy"] * _PX_TO_PT + side_y * (pad + along),
    )
