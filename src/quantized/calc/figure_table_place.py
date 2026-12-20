"""Where an APP-PLACED results table goes in a file (pure layer: numpy and matplotlib only).

A table the app put on the graph (its layer says ``auto``) must not hide the data: the points,
the fit curve, the error bars, the confidence / prediction band polygons, the legend, a note
or another table. ``figure_table_fit.table_box`` keeps the requested place when it is clear
(so the screen and the file agree); otherwise :func:`auto_spot` takes the emptiest place on a
grid over the axes. When no place is clear at the current size the caller shrinks the text
toward its floor and asks again; the least-covered place of all is the last resort.

A table the user moved or resized (no ``auto``) never comes here: it stays where it was put.
Boxes are axes fractions (left, bottom, width, height, y up); costs are display pixels (y up).
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.collections import PolyCollection
from matplotlib.transforms import Bbox

from quantized.calc.figure_note_hits import note_boxes, note_hits
from quantized.calc.figure_point_hits import ink_samples

__all__ = ["BoxCost", "auto_spot", "box_cost", "inside_spot"]

TEXT = 100000  # text on text is never allowed: one hit outweighs any amount of data
_PAD_PX = 5.0  # clearance: a symbol's edge and an error bar's cap are wider than their centre
TIGHT_PX = 2.5  # the least clearance to data: a table close to a curve beats one on top of it
_BAND = 40  # per grid sample of a band polygon the box covers (a band is shading, not a mark)
_GRID = 6  # samples per side inside a box, for the band polygons

BoxCost = tuple[int, int]


def _bar_ink(lines: Any) -> Any:
    """``(x, y, weight)`` pixels of a collection's segments (error bars): each end weighs 3, a
    sample every 4 px between them 1. A row with no bar is an EMPTY segment, and is skipped."""
    segs = [np.asarray(s, dtype=float).reshape(-1, 2) for s in lines.get_segments()]
    two = [s[[0, -1]] for s in segs if len(s) >= 2]
    if not two:
        return np.zeros((0, 3))
    ends = np.asarray(lines.get_transform().transform(np.vstack(two)), dtype=float)
    ends = ends.reshape(-1, 2, 2)
    ends = ends[np.isfinite(ends).all(axis=(1, 2))]
    a, b = ends[:, 0], ends[:, 1]
    inner = np.minimum(np.hypot(*(b - a).T) / 4.0, 500).astype(int)
    which = np.repeat(np.arange(len(a)), inner)
    step = np.arange(len(which)) - np.repeat(np.cumsum(inner) - inner, inner) + 1
    t = (step / (inner[which] + 1.0))[:, None]
    tips = np.vstack([a, b])
    between = a[which] + (b - a)[which] * t
    return np.vstack([
        np.column_stack([tips, np.full(len(tips), 3.0)]),
        np.column_stack([between, np.ones(len(between))]),
    ])


class _Scene:
    """The things a table must keep off, read once per figure."""

    def __init__(self, host: Any) -> None:
        fig = host.figure
        self.host, self.fig = host, fig
        self.pad = _PAD_PX  # clearance to the data (text always keeps _PAD_PX)
        self.axes = host.get_window_extent(fig.canvas.get_renderer())
        # A table is drawn on the LAST twin of a Y2 / Y3 figure but covers the curves of every
        # axes sharing the plot: the scene reads them all.
        axes = list(host._twinned_axes.get_siblings(host))
        rows = [r for r in (ink_samples(fig, a) for a in axes) if r.shape[0]]
        self.ink: Any = np.vstack(rows) if rows else np.zeros((0, 3))
        # each band polygon already in display pixels
        self.bands: list[Any] = []
        for a in axes:
            for c in a.collections:
                if isinstance(c, PolyCollection) and c.get_visible():
                    tf: Any = c.get_transform()
                    self.bands += [tf.transform_path(p) for p in c.get_paths() if len(p) > 2]
        legend = next((lg for lg in (a.get_legend() for a in axes) if lg is not None), None)
        self.legend = legend.get_window_extent(fig.canvas.get_renderer()) if legend else None
        bars = [
            b for a in axes for c in a.collections
            if type(c).__name__ == "LineCollection" and len(b := _bar_ink(c))
        ]
        self.ink = np.vstack([self.ink, *bars])

    def bbox(self, box: tuple[float, float, float, float]) -> Bbox:
        ax = self.axes
        left, bottom, w, h = box
        return Bbox.from_extents(
            ax.x0 + left * ax.width, ax.y0 + bottom * ax.height,
            ax.x0 + (left + w) * ax.width, ax.y0 + (bottom + h) * ax.height,
        )

    def gaps(self, bottom: float, size: tuple[float, float], want: float) -> list[float]:
        """The left edges that put a box of ``size`` in each gap of the data wide enough for it,
        at height ``bottom``; in a wider gap, the place nearest ``want``. A grid steps over a gap
        only a little wider than the box."""
        w, h = size
        bb, p = self.bbox((0.01, bottom, 0.98, h)), self.pad
        row = (self.ink[:, 1] > bb.y0 - p) & (self.ink[:, 1] < bb.y1 + p)
        x = (np.sort(self.ink[row, 0]) - self.axes.x0) / self.axes.width
        pad = (p + 0.01) / self.axes.width
        edges = np.concatenate([[0.01 - pad], x[(x > 0.01) & (x < 0.99)], [0.99 + pad]])
        lo, hi = edges[:-1] + pad, edges[1:] - pad - w
        ok = hi >= lo
        return [float(v) for v in np.clip(want, lo[ok], hi[ok])]

    def cost(
        self, box: tuple[float, float, float, float], notes: list[Any] | None = None,
    ) -> BoxCost:
        """(blocking cost, data cost) of a table at ``box``. ``notes``: the note and layer boxes a
        search has read already; without them they are read now (the layout may have moved)."""
        bb = self.bbox(box)
        text = note_hits(self.fig, bb, notes)
        if self.legend is not None and bb.padded(_PAD_PX).overlaps(self.legend):
            text += 1
        blocked = TEXT * text
        p = self.pad
        data = 0.0
        if self.ink.shape[0]:
            ok = (
                (self.ink[:, 0] > bb.x0 - p) & (self.ink[:, 0] < bb.x1 + p)
                & (self.ink[:, 1] > bb.y0 - p) & (self.ink[:, 1] < bb.y1 + p)
            )
            data += float(self.ink[ok, 2].sum())
        if self.bands:
            gx, gy = np.meshgrid(np.linspace(bb.x0, bb.x1, _GRID), np.linspace(bb.y0, bb.y1, _GRID))
            grid = np.column_stack([gx.ravel(), gy.ravel()])
            for shown in self.bands:
                data += _BAND * float(shown.contains_points(grid).sum()) / len(grid)
        return blocked, int(round(data))


def box_cost(host: Any, box: tuple[float, float, float, float]) -> BoxCost:
    """The cost of a table at the axes-fraction ``box`` (see :class:`_Scene`)."""
    return _Scene(host).cost(box)


def auto_spot(
    host: Any, size: tuple[float, float], want: tuple[float, float], *, scene: Any = None,
    n: int = 20,
) -> tuple[float, float, BoxCost]:
    """(left, bottom, cost) of the cheapest place for a box of ``size`` (w, h): the wanted place
    when it costs nothing, else the cheapest on a grid over the axes and, when that finds no clear
    place, in the gaps of the data (nearest to ``want`` among equals)."""
    sc = scene or _Scene(host)
    w, h = size
    notes = note_boxes(sc.fig)  # once: nothing moves during the search
    first = sc.cost((want[0], want[1], w, h), notes)
    if first == (0, 0):
        return want[0], want[1], first
    best = (first, 0.0, want[0], want[1])
    for i in range(n + 1):
        for j in range(n + 1):
            cl = 0.01 + max(1.0 - w - 0.02, 0.0) * i / n
            cb = 0.01 + max(1.0 - h - 0.02, 0.0) * j / n
            c = sc.cost((cl, cb, w, h), notes)
            near = (cl - want[0]) ** 2 + (cb - want[1]) ** 2
            if (c, near) < (best[0], best[1]):
                best = (c, near, cl, cb)
    if best[0] != (0, 0):
        for j in range(n + 1):
            cb = 0.01 + max(1.0 - h - 0.02, 0.0) * j / n
            for cl in sc.gaps(cb, (w, h), want[0]):
                c = sc.cost((cl, cb, w, h), notes)
                near = (cl - want[0]) ** 2 + (cb - want[1]) ** 2
                if (c, near) < (best[0], best[1]):
                    best = (c, near, cl, cb)
    return best[2], best[3], best[0]


def inside_spot(
    host: Any, size: tuple[float, float], want: tuple[float, float],
) -> tuple[float, float, BoxCost]:
    """:func:`auto_spot` for a table that has to stay inside the axes: when no place is clear, one
    that is clear with less air around it (:data:`TIGHT_PX`) before one that covers data."""
    scene = _Scene(host)
    spot = auto_spot(host, size, want, scene=scene)
    if spot[2] == (0, 0):
        return spot
    scene.pad = TIGHT_PX
    near = auto_spot(host, size, want, scene=scene)
    return near if near[2] == (0, 0) else spot


def scene_of(host: Any) -> Any:
    return _Scene(host)
