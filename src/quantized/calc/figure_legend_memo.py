"""Score a ``loc="best"`` legend once per layout, not once per placement.

matplotlib's ``Legend._find_best_position`` scores each of its 9 candidate
boxes against every plotted vertex (O(n) per series per box), and it runs
EVERY time the legend is placed: one export placed it 5 times (``tight_layout``
once, then ``savefig``'s layout and draw passes four more at an unchanged
layout). Perf audit 2026-10-01: at 1M rows x 5 series that was 9.5 s of a
10.2 s SVG render.

``memoize_best_legends`` wraps that method for the duration of a render scope
and caches its answer on the legend, keyed by a digest of EVERYTHING the
scoring reads: the legend box size, its anchor box and pad, and the display
coordinates of every line, patch, collection offset and text box it scores
against (``Legend._auto_legend_data``, the method's own input). A changed
layout, dpi, axis limit or data value changes the digest and is rescored, so
the result is exactly what matplotlib computes; only an identical repeat is
skipped. The digest costs one transform plus one hash pass per series, against
the 18 O(n) passes per series a scoring costs.

With labels on the plot (a reference line's, an annotation) the scoring is
``figure_legend_labels.best_clear_of_labels``: each label it would cover costs
more than any data, and their boxes join the key.

Pure layer: no fastapi/pydantic.
"""

from __future__ import annotations

import hashlib
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import numpy as np
from matplotlib.collections import Collection, PolyCollection
from matplotlib.legend import Legend
from matplotlib.lines import Line2D
from matplotlib.patches import Patch, Rectangle

from quantized.calc.figure_legend_labels import best_clear_of_labels, label_boxes
from quantized.calc.figure_note_hits import PEAK_LABEL_MARK

__all__ = ["memoize_best_legends"]

_CACHE_ATTR = "_qz_best_position_cache"
_MARK = "_qz_best_position_memo"
# Private matplotlib names (3.11), read by string so a release that renames
# them disables the memo instead of breaking every render.
_METHOD = "_find_best_position"
_INPUTS = "_auto_legend_data"


def _digest(legend: Legend, width: float, height: float, renderer: Any) -> bytes:
    bboxes, lines, offsets = getattr(legend, _INPUTS)(renderer)
    h = hashlib.blake2b(digest_size=16)
    pad = legend.borderaxespad * renderer.points_to_pixels(legend.prop.get_size_in_points())
    head = [width, height, pad, *legend.get_bbox_to_anchor().bounds]
    h.update(np.asarray(head, dtype=np.float64).tobytes())
    for box in bboxes:
        h.update(b"b" + np.asarray(box.bounds, dtype=np.float64).tobytes())
    for path in lines:
        verts = np.ascontiguousarray(path.vertices, dtype=np.float64)
        h.update(b"l" + np.asarray(verts.shape, dtype=np.int64).tobytes() + verts.tobytes())
        if path.codes is not None:
            h.update(b"c" + np.ascontiguousarray(path.codes).tobytes())
    if len(offsets):
        h.update(b"o" + np.ascontiguousarray(np.asarray(offsets, dtype=np.float64)).tobytes())
    return h.digest()


def _memoized(original: Callable[..., tuple[float, float]]) -> Callable[..., tuple[float, float]]:
    def find_best_position(
        self: Legend, width: float, height: float, renderer: Any
    ) -> tuple[float, float]:
        boxes = label_boxes(self, renderer)  # labels cost more than data (figure_legend_labels)
        key = _digest(self, width, height, renderer)
        if boxes:
            key += np.asarray([b.bounds for b in boxes], dtype=np.float64).tobytes()
        cache: dict[bytes, tuple[float, float]] = self.__dict__.setdefault(_CACHE_ATTR, {})
        hit = cache.get(key)
        if hit is None:
            hit = cache[key] = (
                best_clear_of_labels(self, width, height, renderer, boxes)
                if boxes
                else original(self, width, height, renderer)
            )
        return hit

    setattr(find_best_position, _MARK, True)
    return find_best_position


def _same_frame(a: Any, b: Any) -> bool:
    return bool(np.allclose(a.get_position().bounds, b.get_position().bounds, atol=1e-6))


def _waiting(art: Any) -> bool:
    """A peak label still to be laid out, or its leader line: it is placed after the legend and
    clear of it, so where it stands now (an old offset, an earlier draw's path) says nothing."""
    return getattr(getattr(art, "_note", art), PEAK_LABEL_MARK, None) is not None


def _scored(original: Callable[..., Any], legend: Legend, renderer: Any) -> Any:
    host = getattr(legend, "axes", None)
    if host is None or not any(_waiting(a) for a in host._children):
        return original(legend, renderer)
    every = host._children
    host._children = [a for a in every if not _waiting(a)]
    try:
        return original(legend, renderer)
    finally:
        host._children = every


def _with_twins(original: Callable[..., Any]) -> Callable[..., Any]:
    """``_auto_legend_data`` that also lists the curves of the axes sharing this legend's frame.

    matplotlib scores a ``"best"`` legend against the curves of ITS OWN axes only, so a legend on
    the left axis of a plot with a second Y axis was put over the second axis' curves. The twins'
    lines, patches and points are added, the same way matplotlib adds its own."""

    def auto_legend_data(self: Legend, renderer: Any) -> Any:
        bboxes, lines, offsets = _scored(original, self, renderer)
        host = getattr(self, "axes", None)
        if host is None or host.figure is None:
            return bboxes, lines, offsets
        for other in host.figure.axes:
            if other is host or not other.get_visible() or not _same_frame(host, other):
                continue
            for art in other._children:
                if isinstance(art, Line2D):
                    lines.append(art.get_transform().transform_path(art.get_path()))
                elif isinstance(art, Rectangle):
                    bboxes.append(art.get_bbox().transformed(art.get_data_transform()))
                elif isinstance(art, Patch):
                    lines.append(art.get_transform().transform_path(art.get_path()))
                elif isinstance(art, PolyCollection):
                    lines.extend(art.get_transform().transform_path(p) for p in art.get_paths())
                elif isinstance(art, Collection):
                    transform, trans_offset, hoffsets, _ = art._prepare_points()  # type: ignore[attr-defined]
                    if len(hoffsets):
                        offsets.extend(trans_offset.transform(hoffsets))
        return bboxes, lines, offsets

    setattr(auto_legend_data, _MARK, True)
    return auto_legend_data


@contextmanager
def memoize_best_legends() -> Iterator[None]:
    """Install the memo on ``Legend`` for the duration of the block.

    Called from ``figure_render.render_scope`` with ``RENDER_LOCK`` held, so
    no other render can observe the swap. A nested scope finds the memo
    already installed and leaves it alone; only the scope that installed it
    restores the original.
    """
    current = getattr(Legend, _METHOD, None)
    if current is None or not hasattr(Legend, _INPUTS) or getattr(current, _MARK, False):
        yield
        return
    inputs = getattr(Legend, _INPUTS)
    setattr(Legend, _INPUTS, _with_twins(inputs))
    setattr(Legend, _METHOD, _memoized(current))
    try:
        yield
    finally:
        setattr(Legend, _METHOD, current)
        setattr(Legend, _INPUTS, inputs)
