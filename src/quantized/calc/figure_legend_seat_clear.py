"""The one test of a legend that stands above its frame, and what it does when it fails it.

:func:`clear` judges the legend AND the axes titles it raised, as one: whole on the page, on no
other legend, on no other panel (its numbers, titles and notes), on no page letter or other text
of the figure, each taken where it will be drawn. :func:`inside` is where a legend that fails goes:
a place at the top of its frame, on its own side, that keeps off the notes and letters, by the rule
of every placed legend (:mod:`figure_legend_placed`).

Pure layer: mutates the passed matplotlib legend.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_legend_placed import fit_placed, seat_by_place
from quantized.calc.figure_legend_spot import Box
from quantized.calc.figure_legend_texts import held_texts, page_texts, titles_of

__all__ = ["clear", "frame_of", "inside", "twins"]

_EDGE = 0.5  # pixels past the page's edge that still count as on it
_TOP = 0.02  # of the frame's height, between its top line and a legend that goes inside


def twins(fig: Any, ax: Any) -> list[Any]:
    """``ax`` and the axes that share its frame (a second Y or X axis); for the legend of a
    broken axis, the whole row."""
    row = getattr(ax.get_legend(), "_qz_row", None)
    if row is not None:
        return [a for a in fig.axes if a in row]
    here = ax.get_position(original=True).bounds
    return [
        a for a in fig.axes
        if max(abs(p - q) for p, q in zip(a.get_position(original=True).bounds, here,
                                          strict=True)) < 1e-6
    ]


def frame_of(legend: Any, rend: Any) -> Box:
    """The frame the legend belongs to, in pixels (a broken axis: the row; a circle or an equal
    aspect: the drawn box, not its slot)."""
    row = getattr(legend, "_qz_row", None) or [legend.axes]
    for ax in row:
        ax.apply_aspect()
    boxes = [ax.get_window_extent(rend) for ax in row]
    return (
        float(min(b.x0 for b in boxes)), float(boxes[-1].y0),
        float(max(b.x1 for b in boxes)), float(boxes[-1].y1),
    )


def _settled(legend: Any) -> bool:
    """A legend that will not move again: one of another feature, or one already seated."""
    return getattr(legend, "_qz_above", None) is None or getattr(legend, "_qz_seated", False)


def clear(fig: Any, legend: Any, rend: Any, seen: dict[Any, Any] | None = None) -> bool:
    """Whether the legend and the titles it raised are whole on the page and on no other legend,
    panel, note or page letter. ``seen`` holds the other panels' boxes for the legends judged in
    one pass: nothing moves between them, and a panel is measured once."""
    ax, page = legend.axes, fig.bbox
    # what it raised is judged as it is
    boxes = [t.get_window_extent(rend) for t in (legend, *titles_of(ax))]
    if any(
        b.x0 < -_EDGE or b.y0 < -_EDGE or b.x1 > page.width + _EDGE or b.y1 > page.height + _EDGE
        for b in boxes
    ):
        return False

    def hit(x0: float, y0: float, x1: float, y1: float) -> bool:
        return any(x0 < b.x1 and b.x0 < x1 and y0 < b.y1 and b.y0 < y1 for b in boxes)

    rivals = [a.get_legend() for a in fig.axes if a.get_visible()] + list(fig.legends)
    if any(
        g is not None and g is not legend and g.get_visible() and _settled(g)
        and hit(*g.get_window_extent(rend).extents)
        for g in rivals
    ):
        return False
    own = twins(fig, ax)
    seen = {} if seen is None else seen
    for other in fig.axes:
        if other in own or not other.get_visible():
            continue
        if other not in seen:
            extras = [a for a in other.get_default_bbox_extra_artists()
                      if a is not other.get_legend()]
            seen[other] = other.get_tightbbox(rend, bbox_extra_artists=extras)
        if seen[other] is not None and hit(*seen[other].extents):
            return False
    return not any(hit(*b) for b in (*held_texts(own, rend), *page_texts(fig, rend)))


def inside(legend: Any) -> None:
    """No room above: inside the frame and out of the layout, at its top on the side the legend
    was aligned to."""
    loc, cols, size = legend._qz_above
    align = {3: 0.0, 8: 0.5, 4: 1.0}.get(loc, 0.0)  # lower left, center, right: over the frame
    legend._qz_inside = True
    pad = legend.__dict__.get("_qz_title_pad")
    if pad is not None:
        legend.axes._set_title_offset_trans(pad)
    legend._qz_full = (size, cols)
    seat_by_place(legend, (align, _TOP, align, 0.0), notes=True)
    fit_placed(legend)
