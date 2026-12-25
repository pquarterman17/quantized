"""The one test of a legend that stands above its frame, and its place inside the frame.

:func:`clear` judges the legend AND the axes titles it raised, as one: whole on the page, on no
other legend, on no other panel (its numbers, titles and notes), on no page letter or other text
of the figure, each taken where it will be drawn. :func:`inside` is where a legend that fails goes:
the top of its frame on its own side, in the columns and size that fit the frame, on the first
place that covers no note or letter.

Nothing here draws the figure: :func:`settle` brings every text to where a draw would put it.

Pure layer: mutates the passed matplotlib legend.
"""

from __future__ import annotations

from typing import Any

from matplotlib.transforms import Bbox

from quantized.calc.figure_legend_polar import off_polar_labels
from quantized.calc.figure_legend_row import reflow

__all__ = ["SCALES", "clear", "frame_of", "inside", "on_page", "settle", "titles", "twins"]

SCALES = (1.0, 0.9, 0.8, 0.7)  # of its text size: what a legend tries before it gives a place up
_EDGE = 0.5  # pixels past the page's edge that still count as on it
# (matplotlib's loc code, the place along the frame, its height): the top, then the bottom
_PLACES = (
    (2, 0.0, 0.98), (9, 0.5, 0.98), (1, 1.0, 0.98), (3, 0.0, 0.02), (8, 0.5, 0.02), (4, 1.0, 0.02),
)


def titles(ax: Any) -> list[Any]:
    """The centre, left and right titles that hold a text (an "outside" page letter is one)."""
    return [t for t in (ax.title, ax._left_title, ax._right_title) if t.get_text()]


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


def frame_of(legend: Any, rend: Any) -> Any:
    """The frame the legend belongs to, in pixels (a broken axis: the row; a circle or an equal
    aspect: the drawn box, not its slot)."""
    row = getattr(legend, "_qz_row", None) or [legend.axes]
    for ax in row:
        ax.apply_aspect()
    boxes = [ax.get_window_extent(rend) for ax in row]
    return Bbox.from_extents(
        min(b.x0 for b in boxes), boxes[-1].y0, max(b.x1 for b in boxes), boxes[-1].y1
    )


def settle(fig: Any) -> Any:
    """Every axes' numbers, titles and factor where a draw would put them, without drawing the
    figure (a draw of a page costs seconds). Returns the renderer to measure with."""
    rend = fig.canvas.get_renderer()
    for ax in fig.axes:
        if ax.get_visible():
            ax.get_tightbbox(rend)
    return rend


def on_page(box: Any, page: Any) -> Any:
    """``box`` where it is drawn: a page label past the page's edge is brought back onto it
    (``figure_page_labels.clear_labels_of_titles``), so it is judged there."""
    dx = max(0.0, -box.x0) - max(0.0, box.x1 - page.width)
    dy = max(0.0, -box.y0) - max(0.0, box.y1 - page.height)
    return box.translated(dx, dy) if dx or dy else box


def _settled(legend: Any) -> bool:
    """A legend that will not move again: one of another feature, or one already seated."""
    return getattr(legend, "_qz_above", None) is None or getattr(legend, "_qz_seated", False)


def _texts(fig: Any, axes: list[Any], rend: Any) -> list[Any]:
    """The boxes of the page's loose texts (page letters, labels) and of ``axes``' own notes and
    letters, each where it is drawn."""
    page = fig.bbox
    out = [
        on_page(t.get_window_extent(rend), page)
        for t in fig.texts if t.get_visible() and t.get_text().strip()
    ]
    for ax in axes:
        out += [
            t.get_window_extent(rend) for t in ax.texts if t.get_visible() and t.get_text().strip()
        ]
    return [b for b in out if b.width > 0 and b.height > 0]


def clear(fig: Any, legend: Any, rend: Any, seen: dict[Any, Any] | None = None) -> bool:
    """Whether the legend and the titles it raised are whole on the page and on no other legend,
    panel, note or page letter. ``seen`` holds the other panels' boxes for the legends judged in
    one pass: nothing moves between them, and a panel is measured once."""
    ax = legend.axes
    page = fig.bbox
    boxes = [legend.get_window_extent(rend)]
    if not getattr(legend, "_qz_inside", False):  # what it raised is judged as it is
        boxes += [t.get_window_extent(rend) for t in titles(ax)]
    if any(
        b.x0 < -_EDGE or b.y0 < -_EDGE or b.x1 > page.width + _EDGE or b.y1 > page.height + _EDGE
        for b in boxes
    ):
        return False

    def hit(other: Any) -> bool:
        return other is not None and any(other.overlaps(b) for b in boxes)

    own = twins(fig, ax)
    rivals = [a.get_legend() for a in fig.axes if a.get_visible()] + list(fig.legends)
    if any(
        g is not None and g is not legend and g.get_visible() and _settled(g)
        and hit(g.get_window_extent(rend))
        for g in rivals
    ):
        return False
    seen = {} if seen is None else seen
    for other in fig.axes:
        if other in own or not other.get_visible():
            continue
        if other not in seen:
            extras = [a for a in other.get_default_bbox_extra_artists()
                      if a is not other.get_legend()]
            seen[other] = other.get_tightbbox(rend, bbox_extra_artists=extras)
        if hit(seen[other]):
            return False
    return not any(hit(b) for b in _texts(fig, own, rend))


def _fit(legend: Any, rend: Any, loc: int, frame: Any) -> None:
    """As many columns and as small (to 70 %) as fits the frame."""
    _, cols, size = legend._qz_above
    n = len(legend.get_texts())
    cols = max(1, min(cols, n))
    tries = [*range(cols, 0, -1), *range(cols + 1, n + 1)]
    for scale, ncol in ((k, c) for k in SCALES for c in tries):
        reflow(legend, size * scale, ncol)
        legend.set_loc(loc)
        box = legend.get_window_extent(rend)
        if box.width <= frame.width and box.height <= 0.96 * frame.height:
            return
    reflow(legend, size * SCALES[-1], cols)
    legend.set_loc(loc)


def _off_texts(fig: Any, legend: Any, rend: Any, frame: Any, first: tuple[int, float]) -> None:
    """Inside, the legend stands on no note or page letter where a place of the frame is free of
    them: its own side first, then the others along the top, then along the bottom; else where
    it covers the fewest."""
    ax = legend.axes
    own = ax.get_window_extent(rend)
    boxes = _texts(fig, twins(fig, ax), rend)

    def stand(loc: int, x: float, y: float) -> int:
        legend.set_loc(loc)
        at = (frame.x0 + x * frame.width - own.x0) / own.width  # a row: across all of it
        legend.set_bbox_to_anchor((at, y), transform=ax.transAxes)
        box = legend.get_window_extent(rend)
        return sum(1 for b in boxes if b.overlaps(box))

    mine = (first[0], first[1], 0.98)
    best, least = mine, stand(*mine)
    for place in _PLACES:
        if not least:
            break
        if place != mine and (n := stand(*place)) < least:
            best, least = place, n
    stand(*best)


def inside(legend: Any, rend: Any) -> None:
    """No room above: inside the frame and out of the layout, on the side it was aligned to, in
    as many columns and as small (to 70 %) as it takes to fit the frame, off its notes and the
    page's letters."""
    ax = legend.axes
    fig = ax.figure
    loc = {3: 2, 4: 1, 8: 9}.get(legend._qz_above[0], 2)  # lower left/right/center -> upper ones
    align = {2: 0.0, 9: 0.5, 1: 1.0}[loc]
    legend._qz_inside = True
    legend.set_in_layout(False)  # it takes no room from the frame
    legend.set_loc(loc)
    legend.set_bbox_to_anchor((legend._qz_at, 0.98), transform=ax.transAxes)
    pad = legend.__dict__.get("_qz_title_pad")
    if pad is not None:
        ax._set_title_offset_trans(pad)
    frame = frame_of(legend, rend)
    _fit(legend, rend, loc, frame)
    legend._qz_fitted = (round(float(frame.width), 1), round(float(frame.height), 1))
    if ax.name == "polar":
        off_polar_labels(legend, rend)
    else:
        _off_texts(fig, legend, rend, frame, (loc, align))
