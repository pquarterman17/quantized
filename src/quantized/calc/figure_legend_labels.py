"""An automatic legend keeps off the labels drawn on the plot (export half).

matplotlib scores each place a ``loc="best"`` legend may take by the data it covers, and counts a
text it covers as ONE point: a place over a reference line's label, an annotation or a laid-out
peak label won over any place a curve passes through, and the legend was written over the label
(text over text, a blocking defect). Here every such label costs :data:`OBSTACLE`, more than any
plot has points, so the legend sits on one only where every place does. The labels of the axes
that share the legend's frame (a second Y axis) count too, and so does a panel painted over this
one (panels a user has placed on each other): it would hide the legend. The screen does the same
with ``OBSTACLE`` (``frontend/src/lib/legendObstacles.ts``). Pure layer.
"""

from __future__ import annotations

from typing import Any

from matplotlib.legend import Legend
from matplotlib.text import Annotation
from matplotlib.transforms import Bbox

from quantized.calc.figure_note_hits import PEAK_LABEL_MARK

__all__ = ["OBSTACLE", "best_clear_of_labels", "label_boxes"]

#: What a place over one label costs: more than any plot has points.
OBSTACLE = 1_000_000


def _same_frame(a: Any, b: Any) -> bool:
    pa, pb = a.get_position().bounds, b.get_position().bounds
    return all(abs(x - y) <= 1e-6 for x, y in zip(pa, pb, strict=True))


def _covering(host: Any, renderer: Any) -> list[Bbox]:
    """The frames of the panels that are painted over the one of ``host``, on a page whose panels
    a user has placed (``figure_page_compose.hand_placed``)."""
    fig = host.figure
    held = getattr(fig, "qz_page_axes", None) if getattr(fig, "qz_by_hand", False) else None
    return [
        ax.get_window_extent(renderer)
        for ax in (held[0] if held else ())
        if ax.get_zorder() > host.get_zorder()
        and ax.get_visible()
        and ax.patch.get_visible()
        and not _same_frame(ax, host)
    ]


def label_boxes(legend: Legend, renderer: Any) -> list[Bbox]:
    """The boxes (display px) of the labels on the legend's axes and the axes sharing its frame:
    every visible annotation with text, except a peak label not laid out yet (it is placed after
    the legend, clear of it). Then the frames that hide a part of this one."""
    host = getattr(legend, "axes", None)
    if host is None or host.figure is None:
        return []
    own = host.get_window_extent(renderer)
    out: list[Bbox] = [b for b in _covering(host, renderer) if own.overlaps(b)]
    for ax in host.figure.axes:
        if ax is not host and not (ax.get_visible() and _same_frame(host, ax)):
            continue
        for t in ax.texts:
            if not isinstance(t, Annotation) or not t.get_visible() or not t.get_text().strip():
                continue
            if getattr(t, PEAK_LABEL_MARK, None) is not None:
                continue
            box = t.get_window_extent(renderer)
            if box.width > 0 and box.height > 0:
                out.append(box)
    return out


def best_clear_of_labels(
    legend: Legend, width: float, height: float, renderer: Any, boxes: list[Bbox]
) -> tuple[float, float]:
    """``Legend._find_best_position`` with each label in ``boxes`` costing :data:`OBSTACLE`: the
    same candidates, in the same order, the same data count and the same tie rule."""
    bboxes, lines, offsets = legend._auto_legend_data(renderer)  # type: ignore[attr-defined]
    bbox = Bbox.from_bounds(0, 0, width, height)
    candidates = []
    for idx in range(1, len(legend.codes)):
        left, bottom = legend._get_anchored_bbox(  # type: ignore[attr-defined]
            idx, bbox, legend.get_bbox_to_anchor(), renderer
        )
        box = Bbox.from_bounds(left, bottom, width, height)
        badness = (
            sum(box.count_contains(line.vertices) for line in lines)
            + box.count_contains(offsets)
            + box.count_overlaps(bboxes)
            + sum(line.intersects_bbox(box, filled=False) for line in lines)
            + OBSTACLE * box.count_overlaps(boxes)
        )
        candidates.append((badness, idx, (left, bottom)))
        if badness == 0:
            break
    _, _, spot = min(candidates)
    return spot
