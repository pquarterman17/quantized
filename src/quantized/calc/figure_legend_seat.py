"""Where a legend that stands above its axes ends up, and a row of columns inside them.

From the frame up: the layer's own top-axis texts and factor (and its twins', on the same frame),
then the legend, then the axes titles. Nothing of another panel lifts it. A legend stands above
only if it takes at most 30 % of its slot's height and leaves the plot 60 % of the height it has
with the legend inside, and if it and the raised titles stay on the page and on no text. Else it
takes fewer columns, then smaller text (to 70 %), and then stands inside the frame. That is decided
before the layout, so that the layout leaves it room, and checked again on the finished figure
(before page letters are placed, and at save time).

Only the legends this feature draws are moved (``_qz_above``, :func:`mark_above`): "outside top"
and a legend the user placed keep their place. Pure layer: mutates the passed matplotlib figure.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_legend_row import reflow
from quantized.heavy_import import heavy_imports

__all__ = ["fit_columns", "mark_above", "seat_above_legend", "seat_above_legends"]

_SCALES = (1.0, 0.9, 0.8, 0.7)
_GAP = 2.0  # pixels kept between the legend and what it stands over or under
_SHARE = 0.3  # of its slot's height, the most a legend above the frame takes (the screen's share)
_KEEP = 0.65  # of the plot's height with the legend inside, what it keeps above (estimate: 60 %)


def mark_above(legend: Any) -> None:
    """Remember ``legend`` as drawn, to be seated above its frame."""
    legend._qz_above = (legend._loc, int(legend._ncols), float(legend._fontsize))
    legend._qz_at = float(legend.get_bbox_to_anchor().transformed(
        legend.axes.transAxes.inverted()).x0)


def fit_columns(ax: Any, legend: Any) -> None:
    """A row of columns inside its axes that runs past their right edge takes fewer columns, then
    smaller text (to 70 %), and is moved left, so it never stands on the numbers beside the plot
    or makes the layout squeeze the plot."""
    size = float(legend._fontsize)

    def wide() -> bool:
        return bool(legend.get_window_extent().width > ax.get_window_extent().width)

    for ncol in range(int(legend._ncols) - 1, 0, -1):
        if not wide():
            break
        reflow(legend, size, ncol)
        legend.set_loc(legend._loc)  # the new box stands where the old one did
    for scale in _SCALES[1:]:
        if not wide():
            break
        reflow(legend, size * scale, legend._ncols)
        legend.set_loc(legend._loc)
    box, frame = legend.get_window_extent(), ax.get_window_extent()
    past = box.x1 - frame.x1
    if past > 0 and legend._bbox_to_anchor is not None:
        at = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
        shift = min(past, max(0.0, box.x0 - frame.x0)) / frame.width
        legend.set_bbox_to_anchor((at.x0 - shift, at.y0), transform=ax.transAxes)


def _twins(fig: Any, ax: Any) -> list[Any]:
    """``ax`` and the axes that share its frame (a second Y or X axis)."""
    here = ax.get_position(original=True).bounds
    return [
        a for a in fig.axes
        if max(abs(p - q) for p, q in zip(a.get_position(original=True).bounds, here,
                                          strict=True)) < 1e-6
    ]


def _own_top(fig: Any, ax: Any, rend: Any, under: Any) -> float:
    """Pixels from the frame's top to the top of what its own axes drew above it, where
    ``under`` (the legend's box) stands: a Y axis' end number only counts when it is under it."""
    top = float(ax.get_window_extent(rend).y1)
    most = top
    for other in _twins(fig, ax):
        ends = other.yaxis.get_ticklabels(which="both")
        for text in (
            *ends,
            *other.xaxis.get_ticklabels(which="both"),
            other.xaxis.label,
            other.xaxis.get_offset_text(),
            other.yaxis.get_offset_text(),
        ):
            if text.get_visible() and text.get_text():
                box = text.get_window_extent(rend)
                if text in ends and (box.x1 <= under.x0 or box.x0 >= under.x1):
                    continue
                if box.y1 > top + _GAP and box.y0 > top - box.height:  # above the frame
                    most = max(most, float(box.y1))
    return most - top


def _anchor(ax: Any, legend: Any, rise: float) -> None:
    """Stand the legend ``rise`` pixels above its own anchor height."""
    with heavy_imports("matplotlib.transforms"):
        from matplotlib.transforms import ScaledTranslation
    dpi = ax.figure.dpi
    shift = ScaledTranslation(0.0, rise / dpi, ax.figure.dpi_scale_trans)
    legend.set_bbox_to_anchor((legend._qz_at, 1.02), transform=ax.transAxes + shift)


def _titles(ax: Any) -> list[Any]:
    """The centre, left and right titles that hold a text (an "outside" page letter is one)."""
    return [t for t in (ax.title, ax._left_title, ax._right_title) if t.get_text()]


def _room(fig: Any, ax: Any, legend: Any, rend: Any, placed: bool) -> float:
    """The most pixels of height a legend above ``ax`` may have."""
    spec = ax.get_subplotspec()
    slot = len(spec.rowspan) / spec.get_gridspec().nrows if spec is not None else 1.0
    room = _SHARE * slot * fig.bbox.height
    if spec is None or placed:  # the frame stands where it was put: the legend takes none of it
        return float(room)
    pad = legend.__dict__.get("_qz_title_pad")
    if pad is not None:
        ax._set_title_offset_trans(pad)
    fig.draw_without_rendering()
    others = [a for a in ax.get_default_bbox_extra_artists() if a is not legend]
    outer = ax.get_tightbbox(rend, bbox_extra_artists=others)
    around = outer.height - ax.get_window_extent(rend).height + 2 * 1.08 * rend.points_to_pixels(
        float(legend._qz_above[2]))  # the ticks and titles, and the layout's pad
    return float(min(room, (1 - _KEEP) * max(0.0, slot * fig.bbox.height - around)))


def _title_over(ax: Any, legend: Any, rend: Any) -> None:
    """The axes titles stand over the legend."""
    if not _titles(ax):
        return
    pad = legend.__dict__.setdefault("_qz_title_pad", float(ax.titleOffsetTrans._t[1]) * 72.0)
    over = legend.get_window_extent(rend).y1 + _GAP - ax.get_window_extent(rend).y1
    ax._set_title_offset_trans(pad + max(0.0, over) * 72.0 / ax.figure.dpi)
    ax._update_title_position(rend)  # matplotlib's own lift over a twin's labels, at this pad


def _clear(fig: Any, ax: Any, legend: Any, rend: Any) -> bool:
    """Whether the legend is whole on the page and on no other panel or figure text."""
    box, page = legend.get_window_extent(rend), fig.bbox
    if box.x0 < -0.5 or box.y0 < -0.5 or box.x1 > page.width + 0.5 or box.y1 > page.height + 0.5:
        return False
    if any(t.get_window_extent(rend).y1 > page.height + 0.5 for t in _titles(ax)):
        return False
    own = _twins(fig, ax)
    for other in fig.axes:
        if other in own or not other.get_visible():
            continue
        extras = [a for a in other.get_default_bbox_extra_artists() if a is not other.get_legend()]
        near = other.get_tightbbox(rend, bbox_extra_artists=extras)
        if near is not None and near.overlaps(box):
            return False
    return not any(
        t.get_visible() and t.get_text() and t.get_window_extent(rend).overlaps(box)
        for t in fig.texts
    )


def _inside(ax: Any, legend: Any, rend: Any) -> None:
    """No room above: inside the frame, on the side it was aligned to, in as many columns and as
    small (to 70 %) as it takes to fit the frame."""
    loc, cols, size = legend._qz_above
    loc = {3: 2, 4: 1, 8: 9}.get(loc, 2)  # lower left/right/center -> upper ones
    legend.set_loc(loc)
    legend.set_bbox_to_anchor((legend._qz_at, 0.98), transform=ax.transAxes)
    pad = legend.__dict__.get("_qz_title_pad")
    if pad is not None:
        ax._set_title_offset_trans(pad)
    n, frame = len(legend.get_texts()), ax.get_window_extent(rend)
    cols = max(1, min(cols, n))
    tries = [*range(cols, 0, -1), *range(cols + 1, n + 1)]
    for scale, ncol in ((k, c) for k in _SCALES for c in tries):
        reflow(legend, size * scale, ncol)
        legend.set_loc(loc)
        box = legend.get_window_extent(rend)
        if box.width <= frame.width and box.height <= 0.96 * frame.height:
            return
    reflow(legend, size * _SCALES[-1], cols)
    legend.set_loc(loc)


def seat_above_legend(
    fig: Any, legend: Any, *, final: bool = False, placed: bool = False
) -> None:
    """Seat one marked legend. Before the layout (``final`` False) its width and height limit it,
    and the layout then makes the room. On the finished figure it must also be clear of the page
    edge and of texts. ``placed``: no layout follows, the frame is where it will be."""
    ax = legend.axes
    fig.draw_without_rendering()
    rend = fig.canvas.get_renderer()
    loc, cols, size = legend._qz_above
    n = len(legend.get_texts())
    cols = max(1, min(cols, n))
    room = _room(fig, ax, legend, rend, placed)
    for scale in _SCALES:
        for ncol in range(cols, 0, -1):
            if float(legend._fontsize) != size * scale or legend._ncols != ncol:
                reflow(legend, size * scale, ncol)
            legend.set_loc(loc)  # every candidate: an earlier pass may have left it inside
            _anchor(ax, legend, 0.0)
            rise = _own_top(fig, ax, rend, legend.get_window_extent(rend))
            _anchor(ax, legend, rise + _GAP if rise else 0.0)
            _title_over(ax, legend, rend)
            box = legend.get_window_extent(rend)
            if box.width > fig.bbox.width or box.height > room:
                continue
            if not final or _clear(fig, ax, legend, rend):
                return
    _inside(ax, legend, rend)
    past = legend.get_window_extent(rend).width - ax.get_window_extent(rend).width
    if past > 0:
        fit_columns(ax, legend)


def _keep_on_page(fig: Any, legend: Any) -> None:
    """A row-by-row legend the user dragged keeps its columns; where they would leave the page it
    takes fewer, and is moved back onto it."""
    fig.draw_without_rendering()
    rend, page = fig.canvas.get_renderer(), fig.bbox
    for ncol in range(int(legend._ncols) - 1, 0, -1):
        if legend.get_window_extent(rend).width <= page.width:
            break
        reflow(legend, float(legend._fontsize), ncol)
        legend.set_loc(legend._loc)
    box = legend.get_window_extent(rend)
    dx = max(0.0, -box.x0) - max(0.0, box.x1 - page.width)
    dy = max(0.0, -box.y0) - max(0.0, box.y1 - page.height)
    if dx or dy:
        at = legend.get_bbox_to_anchor().transformed(fig.transFigure.inverted())
        legend.set_bbox_to_anchor(
            (at.x0 + dx / page.width, at.y0 + dy / page.height), transform=fig.transFigure
        )


def seat_above_legends(fig: Any) -> None:
    """The look at the finished figure: before page letters are placed, and as it is saved."""
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is None:
            continue
        if getattr(legend, "_qz_above", None) is not None:
            seat_above_legend(fig, legend, final=True)
        elif getattr(legend, "_qz_dragged", False):
            _keep_on_page(fig, legend)
