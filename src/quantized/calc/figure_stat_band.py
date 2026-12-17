"""The header band of an Origin box page whose top labels show the Comments row (F-1480).

Twin of ``frontend/src/components/Stage/statHeaderBand.ts``: a filled row ABOVE the axes frame, one
cell per run of equal comments, the text centred in it. The request carries it as
``stat_axes["band"]``::

    {"cells": [{"text": "6 to 10", "x0": 0.0, "x1": 0.5}, ...], "fill": "#C5DBED", "em": 1.53}

``x0`` / ``x1`` are fractions of the axes' width; the height is ``em`` times the tick-label font.
The band is an artist that measures the axes at DRAW time, so a later layout (``tight_layout``,
``bbox_inches="tight"``) moves it with the frame and counts it in the figure's extent.
Pure layer: mutates the given axes.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from matplotlib.artist import Artist
from matplotlib.patches import Rectangle
from matplotlib.transforms import Bbox, IdentityTransform

__all__ = ["apply_header_band"]

_INK = "#000000"


def _cells(spec: Mapping[str, Any]) -> list[tuple[str, float, float]]:
    out: list[tuple[str, float, float]] = []
    raw = spec.get("cells")
    for c in raw if isinstance(raw, list) else []:
        if not isinstance(c, Mapping) or not isinstance(c.get("text"), str):
            return []
        x0, x1 = c.get("x0"), c.get("x1")
        ok = all(isinstance(v, (int, float)) and math.isfinite(v) for v in (x0, x1))
        if not ok or not 0.0 <= x0 < x1 <= 1.0:  # type: ignore[operator]
            return []
        out.append((c["text"], float(x0), float(x1)))  # type: ignore[arg-type]
    return out


class _Band(Artist):
    """The band over ``ax``'s top edge, in display units measured when drawn."""

    def __init__(
        self, ax: Any, cells: list[tuple[str, float, float]], fill: str, em: float
    ) -> None:
        super().__init__()
        self._ax, self._cells, self._fill, self._em = ax, cells, fill, em
        self.set_zorder(5)
        self.set_clip_on(False)  # over the frame: never cut to the axes (and counted by tight layouts)

    def _font_pt(self) -> float:
        ticks = self._ax.yaxis.get_major_ticks()
        return float(ticks[0].label1.get_fontsize()) if ticks else 10.0

    def _box(self) -> Bbox:
        frame = self._ax.get_window_extent()
        h = self._em * self._font_pt() * self._ax.figure.dpi / 72.0
        return Bbox.from_extents(frame.x0, frame.y1, frame.x1, frame.y1 + h)

    def get_window_extent(self, renderer: Any = None) -> Bbox:
        return self._box()

    def get_tightbbox(self, renderer: Any = None) -> Bbox:
        return self._box()

    def draw(self, renderer: Any) -> None:
        if not self.get_visible():
            return
        box = self._box()
        edge = self._ax.spines["left"].get_edgecolor()
        lw = self._ax.spines["left"].get_linewidth()
        parts: list[Any] = [
            Rectangle((box.x0, box.y0), box.width, box.height, facecolor=self._fill,
                      edgecolor=edge, linewidth=lw, transform=IdentityTransform())
        ]
        for _text, x0, _x1 in self._cells[1:]:
            x = box.x0 + x0 * box.width
            parts.append(Rectangle((x, box.y0), 0, box.height, edgecolor=edge, linewidth=lw,
                                   facecolor="none", transform=IdentityTransform()))
        for p in parts:
            p.set_figure(self._ax.figure)
            p.draw(renderer)
        size = self._font_pt()
        for text, x0, x1 in self._cells:
            cx = box.x0 + (x0 + x1) / 2 * box.width
            width = (x1 - x0) * box.width - 8
            shown = _fit(renderer, text, size, width)
            self._text(renderer, cx, box.y0 + box.height / 2, shown, size)

    def _text(self, renderer: Any, x: float, y: float, s: str, size: float) -> None:
        from matplotlib.text import Text
        t = Text(x, y, s, color=_INK, fontsize=size, ha="center", va="center",
                 transform=IdentityTransform())
        t.set_figure(self._ax.figure)
        t.draw(renderer)


def _fit(renderer: Any, text: str, size: float, width: float) -> str:
    """``text`` cut with an ellipsis until it fits ``width`` display px."""
    from matplotlib.font_manager import FontProperties

    def wid(s: str) -> float:
        return float(renderer.get_text_width_height_descent(s, FontProperties(size=size), False)[0])

    if wid(text) <= max(width, 8.0):
        return text
    t = text
    while len(t) > 1 and wid(t + "…") > max(width, 8.0):
        t = t[:-1]
    return t + "…"


def apply_header_band(ax: Any, spec: Any) -> None:
    """Add the band of ``spec`` over ``ax`` (a malformed or empty spec adds nothing)."""
    if not isinstance(spec, Mapping):
        return
    cells = _cells(spec)
    fill, em = spec.get("fill"), spec.get("em")
    if not cells or not isinstance(fill, str) or not isinstance(em, (int, float)):
        return
    if not 0.5 <= em <= 4.0:
        return
    ax.add_artist(_Band(ax, cells, fill, float(em)))
    for sec in ax.child_axes:  # the n= captions of a top axis stand over the band
        sec.xaxis.set_tick_params(pad=3.5 + em * _tick_pt(ax))
    title = ax.get_title()
    if title:  # the title stands over the band, not under it
        ax.set_title(title, pad=rc_pad(ax) + em * _tick_pt(ax))


def _tick_pt(ax: Any) -> float:
    ticks = ax.yaxis.get_major_ticks()
    return float(ticks[0].label1.get_fontsize()) if ticks else 10.0


def rc_pad(_ax: Any) -> float:
    import matplotlib as mpl
    return float(mpl.rcParams["axes.titlepad"])
