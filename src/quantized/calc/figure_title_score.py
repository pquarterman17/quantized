"""How badly a title collides: the measure ``figure_title_fit`` minimises (pixels).

A title collides with the page edge (or its margin), the text of any axes (tick numbers, other
titles) and the frame of an axes that is not its own. Pure layer.
"""

from __future__ import annotations

from typing import Any

from matplotlib.axes import Axes
from matplotlib.figure import Figure
from matplotlib.layout_engine import PlaceHolderLayoutEngine
from matplotlib.text import Text

from quantized.calc.figure_tick_fit import drawn_ticks

__all__ = ["PAGE_MARGIN_PT", "Box4", "managed", "score", "title_artists"]

PAGE_MARGIN_PT = 2.5  # a title this close to the page edge counts as cut
_SLACK_PX = 1.0
Box4 = tuple[float, float, float, float]


def managed(fig: Figure) -> bool:
    """A layout engine (constrained, tight) places the axes at every draw, so they are not moved."""
    eng = fig.get_layout_engine()
    return eng is not None and not isinstance(eng, PlaceHolderLayoutEngine)


def title_artists(ax: Axes) -> list[Text]:
    """The title texts of one axes: both axis titles, the plot title (centre, left, right)."""
    texts: list[Text] = [ax.xaxis.label, ax.yaxis.label, ax.title]
    for name in ("_left_title", "_right_title"):
        extra = getattr(ax, name, None)
        if isinstance(extra, Text):
            texts.append(extra)
    return texts


def _boxes(fig: Figure, rend: Any, skip: Text) -> list[Box4]:
    out: list[Box4] = []
    for ax in fig.axes:
        if not ax.get_visible():
            continue
        texts = title_artists(ax)
        if ax.name != "3d":
            texts += [*drawn_ticks(ax.xaxis), *drawn_ticks(ax.yaxis)]
        for t in texts:
            if t is skip or not t.get_visible() or not t.get_text().strip():
                continue
            bb = t.get_window_extent(rend)
            if bb.width > 0 and bb.height > 0:
                out.append((bb.x0, bb.y0, bb.x1, bb.y1))
    return out


def _frames_other(fig: Figure, rend: Any, own: Axes) -> list[Box4]:
    mine = own.get_window_extent(rend)
    out = []
    for ax in fig.axes:
        if ax is own or not ax.get_visible() or not ax.axison:
            continue
        bb = ax.get_window_extent(rend)
        nested = (
            bb.x0 >= mine.x0 - 1
            and bb.x1 <= mine.x1 + 1
            and bb.y0 >= mine.y0 - 1
            and bb.y1 <= mine.y1 + 1
        ) or (
            mine.x0 >= bb.x0 - 1
            and mine.x1 <= bb.x1 + 1
            and mine.y0 >= bb.y0 - 1
            and mine.y1 <= bb.y1 + 1
        )
        if not nested:
            out.append((bb.x0, bb.y0, bb.x1, bb.y1))
    return out


def _over(
    box: Box4,
    others: list[Box4],
    frames: list[Box4],
    page: tuple[float, float],
    margin: float = 0.0,
) -> float:
    x0, y0, x1, y1 = box
    total = max(0.0, margin - x0, margin - y0, x1 - page[0] + margin, y1 - page[1] + margin)
    total = total if total > _SLACK_PX else 0.0
    for o in [*others, *frames]:
        w = min(x1, o[2]) - max(x0, o[0])
        h = min(y1, o[3]) - max(y0, o[1])
        if w > _SLACK_PX and h > _SLACK_PX:
            total += min(w, h)
    return total


def score(fig: Figure, rend: Any, ax: Axes, lab: Text, page: tuple[float, float]) -> float:
    """Pixels ``lab`` is out of the page (or its margin) plus how deep it sits in other text and
    frames; 0 = it collides with nothing."""
    bb = lab.get_window_extent(rend)
    return _over(
        (bb.x0, bb.y0, bb.x1, bb.y1),
        _boxes(fig, rend, lab),
        _frames_other(fig, rend, ax),
        page,
        PAGE_MARGIN_PT * fig.dpi / 72.0,
    )
