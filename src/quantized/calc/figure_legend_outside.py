"""A legend beside (or above) the plot is laid out to fit the page before the figure is.

``tight_layout`` gives the axes the room a legend outside them leaves. When the legend alone is
taller than the page it cannot, gives up, and keeps the full-width axes: every name then ran off
the page (nine curves on a plot of 1.6 in, 24 on one of 3.5 in). :func:`fit_outside_legends` runs
first. It tries more columns, then smaller text (to 70 %, then to 5 pt), and stops at the first
layout the page has room for, so a legend that fits is not touched. When nothing fits it says so.

Pure layer: mutates the passed matplotlib figure.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from quantized.calc.figure_legend_hand import _sides, _stacked, seat_by_hand
from quantized.calc.figure_legend_row import reflow
from quantized.calc.figure_legend_seat import seat_before_layout
from quantized.calc.figure_title_fit import MIN_PT
from quantized.calc.figure_warnings import note_figure_warning
from quantized.heavy_import import heavy_imports

__all__ = [
    "clear_tick_labels", "fit_outside_legend", "fit_outside_legends", "fit_placed", "keep_on_page",
]

_CENTER_LEFT = 6  # matplotlib's code: "outside right"
_UPPER_LEFT = 2
_LOWER = (3, 4, 8)  # lower left, right, center: "outside top" and a legend above its frame
_PAD = 1.3  # the layout's own pad on each side (1.08) and a little, in font sizes
# (text size, the share of the page the legend may take beside or above the plot)
_STEPS = ((1.0, 0.42), (0.9, 0.42), (0.8, 0.45), (0.7, 0.5), (0.6, 0.55), (0.5, 0.55), (0.4, 0.55))

_TOO_MANY = (
    "The legend has more names than the page has room for, so some are cut off; "
    "enlarge the figure or hide the legend."
)


def fit_outside_legends(
    fig: Any, *, placed: bool = False, lay: Callable[[], None] | None = None
) -> bool:
    """Fit every legend ``legend_kwargs`` hung outside the right or the top of its axes.
    ``placed``: the axes stand where typed margins put them and no layout follows. ``lay`` runs
    the layout that will follow, for the legends above their frames to be measured against.
    Returns whether it ran: the figure is then laid out, and that layout is not to run again."""
    for ax in fig.axes:
        leg = ax.get_legend()
        if leg is None or not leg.get_visible() or leg._bbox_to_anchor is None:
            continue
        if hasattr(leg, "_qz_hand"):  # dragged: it places itself; only its size is fitted here
            fit_placed(fig, leg)
            continue
        if getattr(leg, "_qz_above", None) is not None:
            continue  # seated below, after the legends beside have their size
        at = leg.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
        # hung from a point INSIDE the frame (dragged there, or an Origin page's) and leaving the
        # page: held on it, and reflowed, as a hand placement is. One that fits is not touched.
        if leg._loc == _UPPER_LEFT and 0.0 <= at.x0 <= 1.0 and 0.0 <= at.y0 <= 1.0:
            if not _on_page(fig, leg):
                seat_by_hand(leg, (float(at.x0), 1.0 - float(at.y0), 0, 0))
                fit_placed(fig, leg)
            continue
        if leg._loc == _CENTER_LEFT and at.x0 >= 1.0:
            fit_outside_legend(fig, leg, placed=placed)
        elif leg._loc in _LOWER and at.y0 >= 1.0:
            fit_outside_legend(fig, leg, above=True, placed=placed)
    if any(getattr(a.get_legend(), "_qz_row", None) for a in fig.axes):  # figure_break's own
        return False
    return seat_before_layout(fig, lay)


def fit_placed(fig: Any, leg: Any, row: list[Any] | None = None) -> None:
    """Fit a legend placed by hand. One standing inside its frame is fitted to the frame (a
    broken axis: its panel, else its whole ``row``), so it covers no tick number; if that cannot
    be done, to the page. A polar legend stands in a corner beside the circle: the page only."""
    if not any(_sides(leg._qz_hand)) and leg.axes.name != "polar":
        rend = fig.canvas.get_renderer()
        box = leg.axes.get_window_extent(rend)
        wides = [box.width]
        if row:
            boxes = [a.get_window_extent(rend) for a in row]
            wides.append(max(b.x1 for b in boxes) - min(b.x0 for b in boxes))
        for wide in wides:
            if fit_outside_legend(fig, leg, placed=True, frame=(wide, box.height)):
                return
    fit_outside_legend(fig, leg, placed=True)


def _on_page(fig: Any, leg: Any) -> bool:
    bb, page = leg.get_window_extent(fig.canvas.get_renderer()), fig.bbox
    return bool(bb.x0 >= 0 and bb.y0 >= 0 and bb.x1 <= page.width and bb.y1 <= page.height)


def fit_outside_legend(
    fig: Any, leg: Any, *, above: bool = False, placed: bool = False, taken: float = 0.0,
    frame: tuple[float, float] | None = None,
) -> bool:
    """Fit ``leg``, which stands right of its axes (``above``: over them), to the page.
    ``taken``: the pixels of the page's height something else has (a figure title).
    ``placed``: it was put where it is; with ``frame`` (pixels), it must also fit that, or it is
    left as it came. True when it fits."""
    n = len(leg.get_texts())
    if n == 0:
        return True
    rend = fig.canvas.get_renderer()
    page = fig.bbox
    pad = 2 * _PAD * rend.points_to_pixels(float(leg.get_texts()[0].get_fontsize())) + taken
    size0, cols = float(leg._fontsize), max(1, int(getattr(leg, "_ncols", 1)))

    hand = getattr(leg, "_qz_hand", None)
    stacked = hand is not None and _stacked(hand)
    beside = hand is not None and any(_sides(hand)[:2])
    above = above or stacked  # more columns make it lower, as for a legend above

    def fits(share: float) -> bool:
        if placed:  # where it takes room from the plot, no more than the automatic one may
            bb = leg.get_window_extent(rend)
            most = min(share, _STEPS[0][1]) if share >= 1.0 else share
            if frame is not None and (bb.width > frame[0] or bb.height > frame[1]):
                return False
            if (stacked and bb.height > most * page.height) or (
                beside and bb.width > most * page.width
            ):
                return False
            return _on_page(fig, leg)
        bb = leg.get_window_extent(rend)
        room = (page.width - pad, share * page.height) if above else (
            share * page.width, page.height - pad)
        return bool(bb.width <= room[0] and bb.height <= room[1])

    if fits(1.0):  # whole on the page as it is: how much room it takes is the layout's business
        return True
    for scale, share in _STEPS:
        size = max(MIN_PT, size0 * scale)
        tries = _columns(leg, n, cols, above=above, page=page, pad=pad, rend=rend, size=size)
        if placed:  # too wide where it stands: fewer columns, before smaller text
            tries = [*tries, *(c for c in range(cols - 1, 0, -1) if c not in tries)]
        for ncol in tries:
            _relay(leg, size, ncol)
            if fits(share):
                return True
        if size <= MIN_PT:
            break
    if frame is not None:
        _relay(leg, size0, cols)  # as it came, for the fit to the page
        return False
    note_figure_warning(_TOO_MANY)
    return False


def clear_tick_labels(fig: Any, leg: Any) -> bool:
    """Move a legend right of a polar circle past the angle label it covers (0 degrees stands just
    where a legend of more than a few rows does), by a distance in points so that it holds when
    the circle changes size. True when it moved: the figure is then to be laid out again."""
    rend, ax = fig.canvas.get_renderer(), leg.axes
    ax.apply_aspect()
    box = leg.get_window_extent(rend)
    labels = [t.get_window_extent(rend) for t in ax.get_xticklabels() if t.get_text().strip()]
    hit = [b for b in labels if b.overlaps(box)]
    if not hit:
        return False
    with heavy_imports("matplotlib.transforms"):
        from matplotlib.transforms import ScaledTranslation
    past = (max(float(b.x1) for b in hit) - float(ax.bbox.x1)) / fig.dpi
    shift = ScaledTranslation(past, 0.0, fig.dpi_scale_trans)
    at = leg.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
    leg.set_bbox_to_anchor((1.0, at.y0), transform=ax.transAxes + shift)
    return True


def keep_on_page(fig: Any, leg: Any) -> None:
    """After the layout of a plot with a fixed shape (a polar circle, a pie): it stands in the
    middle of its slot, so its legend can reach past the right of the page while the left is free,
    and a legend hung from the top of a short frame past the bottom. Both are moved by that much;
    the plot gets smaller only by what its free room does not give."""
    rend, ax = fig.canvas.get_renderer(), leg.axes
    ax.apply_aspect()
    edge = rend.points_to_pixels(float(leg._fontsize) * 0.5)
    past = float(leg.get_window_extent(rend).x1) + edge - fig.bbox.width
    if past > 0:
        own = [a for a in ax.get_default_bbox_extra_artists() if a is not leg]
        room = float(ax.get_tightbbox(rend, bbox_extra_artists=own).x0) - edge
        shift = min(past, max(0.0, room))
        box, slot, wide = ax.get_position(), ax.get_position(True), float(fig.bbox.width)
        ax.set_position((
            box.x0 - shift / wide, slot.y0, box.width - (past - shift) / wide, slot.height,
        ))
        ax.apply_aspect()
    below = edge - float(leg.get_window_extent(rend).y0)
    if below > 0:
        at = leg.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
        leg.set_bbox_to_anchor((at.x0, at.y0 + below / ax.bbox.height), transform=ax.transAxes)


def _relay(leg: Any, size: float, ncol: int) -> None:
    """:func:`reflow`, and the new box stands where the old one did."""
    reflow(leg, size, ncol)
    leg.set_loc(leg._loc)


def _columns(
    leg: Any, n: int, cols: int, *, above: bool, page: Any, pad: float, rend: Any, size: float
) -> list[int]:
    """The column counts worth a try at ``size``: from one measured layout, the count whose rows
    (``above``: whose columns) just fit, and the one next to it."""
    _relay(leg, size, cols)
    bb = leg.get_window_extent(rend)
    if above:
        most = max(1, int((page.width - pad) / (bb.width / cols)))
        return [c for c in (min(n, most), min(n, most) - 1) if c >= 1]
    per_row = bb.height / -(-n // cols)
    rows = max(1, int((page.height - pad) / per_row))
    need = max(cols, -(-n // rows))
    return [c for c in (need, need + 1) if c <= max(n, cols)]
