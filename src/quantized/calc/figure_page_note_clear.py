"""An imported note on a panel's numbers: moved clear a little, else left for the numbers to give.

The page guard (``figure_page_label_guard``) keeps numbers and titles off neighbouring frames;
numbers it keeps can then stand under a note typed on the page. :func:`move_notes_clear` shifts
such a note the shortest way that clears everything (at most a few lines), never nearer to another
panel than to its own: a value under the wrong panel says something false. It returns the boxes of
the notes that could not move. Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = ["move_notes_clear"]

_OVER_PX = 1.5  # less overlap than this is two boxes standing side by side
_REACH_LINES = 3.0  # how far a note may move, in lines of its own size
# the page's layout settles again as it is saved and can carry a note a few px nearer a number
_NEAR_PX = 3.0

Box = Any  # a matplotlib Bbox


def _over(a: Box, b: Box) -> bool:
    return bool(
        min(a.x1, b.x1) - max(a.x0, b.x0) > _OVER_PX
        and min(a.y1, b.y1) - max(a.y0, b.y0) > _OVER_PX
    )


def _ways(box: Box, hits: Sequence[Box]) -> list[tuple[float, float]]:
    """The four shifts (px) that take ``box`` off every box it hits, shortest first."""
    return sorted(
        [
            (0.0, min(h.y0 for h in hits) - box.y1),
            (0.0, max(h.y1 for h in hits) - box.y0),
            (min(h.x0 for h in hits) - box.x1, 0.0),
            (max(h.x1 for h in hits) - box.x0, 0.0),
        ],
        key=lambda d: abs(d[0]) + abs(d[1]),
    )


def _shift(fig: Any, note: Any, dx: float, dy: float) -> None:
    """Move ``note`` by ``dx``, ``dy`` points."""
    if hasattr(note, "xyann"):
        note.xyann = (note.xyann[0] + dx, note.xyann[1] + dy)
        return
    with heavy_imports("matplotlib.transforms"):
        from matplotlib.transforms import offset_copy

    note.set_transform(offset_copy(note.get_transform(), fig, x=dx, y=dy, units="points"))


def _apart(a: Box, b: Box) -> float:
    """The distance (px) between two boxes, 0 where they touch or overlap."""
    dx = max(a.x0 - b.x1, b.x0 - a.x1, 0.0)
    dy = max(a.y0 - b.y1, b.y0 - a.y1, 0.0)
    return float((dx * dx + dy * dy) ** 0.5)


def _middle(a: Box, b: Box) -> float:
    """The distance (px) between the middles of two boxes."""
    dx, dy = a.x0 + a.x1 - b.x0 - b.x1, a.y0 + a.y1 - b.y0 - b.y1
    return float((dx * dx + dy * dy) ** 0.5) / 2.0


def _home(box: Box, frames: Sequence[Box]) -> int | None:
    """The panel a note reads as belonging to: the nearest frame, of several it touches the one
    whose middle is nearest."""
    order = sorted((_apart(box, f), _middle(box, f), k) for k, f in enumerate(frames))
    return order[0][2] if order else None


def move_notes_clear(
    fig: Any, texts: Sequence[Box], frames: Sequence[Box], renderer: Any
) -> list[Box]:
    """Move every note of ``fig`` that stands on one of ``texts`` (axis numbers and titles)."""
    notes = [*fig.texts, *(t for ax in fig.axes if ax.get_visible() for t in ax.texts)]
    notes = [t for t in notes if t.get_visible() and t.get_text().strip()]
    stuck: list[Box] = []
    for note in notes:
        tight = note.get_window_extent(renderer)
        box = tight.padded(_NEAR_PX)
        hits = [t for t in texts if _over(box, t)]
        if not hits:
            continue
        others = [o.get_window_extent(renderer) for o in notes if o is not note]
        home = _home(tight, frames)
        crossed = sum(_over(box, f) for f in frames)
        reach = _REACH_LINES * float(note.get_fontsize()) * fig.dpi / 72.0
        # an annotation is moved by its offset; one tied to something else is left alone
        pinned = hasattr(note, "xyann") and note.anncoords != "offset points"
        for dx, dy in [] if pinned else _ways(box, hits):
            moved = box.translated(dx, dy)
            if (
                abs(dx) + abs(dy) <= reach
                and not any(_over(moved, t) for t in texts)
                and not any(_over(moved, o) and not _over(tight, o) for o in others)
                and sum(_over(moved, f) for f in frames) <= crossed
                and _home(tight.translated(dx, dy), frames) == home
                and moved.x0 >= -_NEAR_PX  # the padding may reach past the page, not the note
                and moved.y0 >= -_NEAR_PX
                and moved.x1 <= fig.bbox.x1 + _NEAR_PX
                and moved.y1 <= fig.bbox.y1 + _NEAR_PX
            ):
                _shift(fig, note, dx * 72.0 / fig.dpi, dy * 72.0 / fig.dpi)
                break
        else:
            stuck.append(box)
    return stuck
