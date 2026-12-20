"""The labels of a pie's slices do not print over each other.

Neighbouring thin slices are closer together than their texts are wide. :func:`clear_labels` runs
after the layout and changes nothing when no two labels touch. Otherwise the labels of a full pie
move outwards, where the slices are wider; then the text gets smaller (to 70 %); the labels that
still touch a larger slice's label are left out, and the figure says so. Labels beside the pie take
page width of their own: :func:`room_for_labels` makes the pie smaller by it. Pure layer.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.text import Text

from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["clear_labels", "room_for_labels"]

_OUT = (1.0, 1.2, 1.4)  # of the usual 0.6 of the radius
_SIZES = (1.0, 0.9, 0.8, 0.7)
_NO_ROOM, _TOUCHING, _CLEAR = 0, 1, 2
_LEAST = 0.3  # the smallest pie, of the page's shorter side


def _touch(fig: Any, texts: list[Any]) -> np.ndarray:
    """Which pairs of ``texts`` are less than a point apart (symmetric, the diagonal False): text
    widths differ a little from one resolution to the next."""
    rend = fig.canvas.get_renderer()
    # the text's own box: an annotation's would take in its line to the slice
    b = np.array([Text.get_window_extent(t, rend).extents for t in texts])
    gap = rend.points_to_pixels(1.0)
    over = (b[:, None, 0] < b[None, :, 2] + gap) & (b[:, None, 1] < b[None, :, 3] + gap)
    hit: np.ndarray = over & over.T
    np.fill_diagonal(hit, False)
    return hit


def clear_labels(fig: Any, labels: list[tuple[Any, float]], *, movable: bool) -> None:
    """``labels``: each drawn text and its slice's share. ``movable``: they stand on a full pie
    centred on the origin, so they may move outwards."""
    rows = [(t, share) for t, share in labels if t.get_text() and t.get_visible()]
    texts = [t for t, _ in rows]
    if len(texts) < 2 or not _touch(fig, texts).any():
        return
    at = [t.get_position() for t in texts]
    size = float(texts[0].get_fontsize())
    steps = [(out, 1.0) for out in _OUT[1:]] if movable else []
    steps += [(_OUT[-1] if movable else 1.0, s) for s in _SIZES[1:]]
    for out, scale in steps:
        for t, (x, y) in zip(texts, at, strict=True):
            if movable:
                t.set_position((x * out, y * out))
            t.set_fontsize(size * scale)
        hit = _touch(fig, texts)
        if not hit.any():
            return
    kept: list[int] = []
    for i in sorted(range(len(rows)), key=lambda i: -rows[i][1]):
        if hit[i, kept].any():
            texts[i].set_visible(False)
        else:
            kept.append(i)
    gone = len(rows) - len(kept)
    note_figure_warning(
        f"{gone} slice label{'s are' if gone > 1 else ' is'} left out: no room clear of the rest; "
        "raise the smallest share that is labelled, or show fewer label parts."
    )


def room_for_labels(fig: Any, ax: Any, texts: list[Any], leg: Any, *, named: bool) -> bool:
    """After the layout: the labels beside the pie stand whole on the page and left of the legend,
    which goes to the page's right edge. The pie gets smaller, then the text does. When there is
    no room for both, the legend goes if the labels already name every slice (``named``), else the
    labels do; the figure says which. False: the labels are gone, the pie stands as it did."""
    slot = ax.get_position(True)
    if leg is None:
        if _shrink_to_fit(fig, ax, texts, None) != _NO_ROOM:
            return True
    else:
        at, loc = leg.get_bbox_to_anchor().transformed(ax.transAxes.inverted()), leg._loc
        both = _shrink_to_fit(fig, ax, texts, leg)
        if both == _CLEAR:
            return True
        if named:
            leg.set_visible(False)
            ax.set_position(slot)
            if _shrink_to_fit(fig, ax, texts, None) == _CLEAR:
                leg.remove()
                note_figure_warning(
                    "The legend is left out: there is no room for it beside the labels, "
                    "which name every slice."
                )
                return True
            leg.set_visible(True)
            ax.set_position(slot)
        if both == _TOUCHING:  # the few that touch go (clear_labels); the legend names them
            _shrink_to_fit(fig, ax, texts, leg)
            return True
        leg.set_loc(loc)
        leg.set_bbox_to_anchor((at.x0, at.y0), transform=ax.transAxes)
        ax.set_position(slot)
    for t in texts:
        t.set_visible(False)
    ax.set_position(slot)
    note_figure_warning(
        "The labels beside the pie are left out: they do not fit on the page. "
        "Put them on the slices, or show fewer label parts."
    )
    return False


def _shrink_to_fit(fig: Any, ax: Any, texts: list[Any], leg: Any) -> int:
    found = _NO_ROOM
    rend, page = fig.canvas.get_renderer(), fig.bbox
    edge = rend.points_to_pixels(5.0)
    right = float(page.width) - edge
    if leg is not None:
        leg.set_loc("center right")
        leg.set_bbox_to_anchor((right / page.width, 0.5), transform=fig.transFigure)
        right = float(leg.get_window_extent(rend).x0) - 2 * edge
    size = float(texts[0].__dict__.setdefault("_qz_full_size", texts[0].get_fontsize()))
    slot = ax.get_position(True)
    for scale in _SIZES:
        for t in texts:
            t.set_fontsize(size * scale)
        wide = min(float(slot.width * page.width), float(slot.height * page.height))
        while wide >= _LEAST * min(page.width, page.height):
            frac = (wide / page.width, wide / page.height)
            ax.set_position((0.5 - frac[0] / 2, slot.y0 + (slot.height - frac[1]) / 2, *frac))
            ax.apply_aspect()
            boxes = [Text.get_window_extent(t, rend) for t in texts]
            x0 = min(ax.bbox.x0, *(b.x0 for b in boxes))
            x1 = max(ax.bbox.x1, *(b.x1 for b in boxes))
            tall = min(b.y0 for b in boxes) >= 0 and max(b.y1 for b in boxes) <= page.height
            if x1 - x0 <= right - edge and tall:
                now = ax.get_position()
                shift = ((edge + right) - (x0 + x1)) / 2 / page.width
                ax.set_position((now.x0 + shift, now.y0, now.width, now.height))
                if not _touch(fig, texts).any():
                    return _CLEAR
                found = _TOUCHING
                break
            wide *= 0.95
        else:
            found = _NO_ROOM
    return found
