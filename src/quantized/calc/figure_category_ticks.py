"""matplotlib half of the Origin category X axis (``calc.axis_categories``).

``lib/categoricalTicks.ts`` is the screen twin: integer positions only, the
cell text at each, and thinning so neighbouring labels never overlap.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

from matplotlib.ticker import Formatter, Locator

__all__ = [
    "CategoryFormatter",
    "CategoryLocator",
    "apply_category_axis",
    "category_step",
    "pad_category_limits",
]

#: Average glyph width as a fraction of the font size (matches the screen's
#: ``categoricalXAxis`` estimate), plus the gap kept between labels, in points.
_GLYPH_EM = 0.6
_GAP_PT = 8.0
#: A name on an axis it lies across takes this many font sizes of its slot; the type shrinks to
#: ``_MIN_FONT_PT`` before a name is dropped (the screen's ``categoricalXAxis`` with ``lying``).
_LINE = 1.2
_MIN_FONT_PT = 5.0
_SIN45 = math.sqrt(0.5)


class CategoryFormatter(Formatter):
    """Tick ``x`` -> ``labels[x - base]`` when ``x`` is an in-range integer
    position, else blank (a fractional or out-of-range tick is never labelled)."""

    def __init__(self, labels: Sequence[str], base: int = 1) -> None:
        self.labels = [str(s) for s in labels]
        self.base = int(base)

    def __call__(self, x: float, pos: int | None = None) -> str:
        i = round(x)
        if abs(x - i) > 1e-6 or not 0 <= i - self.base < len(self.labels):
            return ""
        return self.labels[i - self.base]


def category_step(
    labels: Sequence[str],
    axis_pt: float,
    font_pt: float,
    span: float | None = None,
    vertical: bool = False,
    lines: float = 2.0,
) -> int:
    """Smallest integer step (in categories) at which labels of the longest
    text's width fit side by side across ``axis_pt`` points showing ``span``
    X units (default: one unit per label). The screen computes the same
    ``ceil(slot / pitch)`` from uPlot's px per unit (``categoricalXAxis``)."""
    longest = max((len(s) for s in labels), default=1)
    # a Y label lies across its axis: two font sizes a level (the screen's `categoricalXAxis`)
    slot = lines * font_pt if vertical else longest * font_pt * _GLYPH_EM + _GAP_PT
    pitch = axis_pt / (span if span and span > 0 else max(len(labels), 1))
    return max(1, math.ceil(slot / pitch - 1e-9)) if pitch > 0 else 1


class CategoryLocator(Locator):
    """Integer category positions every ``category_step`` from ``base``, the
    step computed at DRAW time from the axis's own view interval and width
    (an axis range set after the format, e.g. Origin's 0.5..12.5, counts)."""

    def __init__(
        self, labels: Sequence[str], base: int, font_pt: float, vertical: bool = False
    ) -> None:
        self.vertical = vertical
        self.labels = [str(s) for s in labels]
        self.base = int(base)
        self.font_pt = font_pt

    _busy = False  # set while the turned names are aligned: reading them asks this locator again
    _last: list[float] = []

    @staticmethod
    def _turn_font(ax: Any, font_pt: float, longest: int) -> float:
        """The size the turned names take, or 0 when they cannot turn. A figure that lays itself out
        keeps their size; on a page of fixed frames the margin below the axes holds them (names, a
        gap, a two-line title): the type shrinks, to 5 pt at most, or they stay flat."""
        fig = getattr(ax, "figure", None)
        if fig is None or fig.get_layout_engine() is not None:
            return font_pt
        room = ax.get_position().y0 * fig.get_figheight() * 72.0
        for size in (font_pt, font_pt * 0.8, font_pt * 0.65, _MIN_FONT_PT):
            size = max(_MIN_FONT_PT, size)
            if (longest * _GLYPH_EM * size + size) * _SIN45 + 3.2 * size <= room:
                return size
        return 0.0

    def __call__(self) -> list[float]:
        if self._busy:
            return self._last
        axis: Any = self.axis  # a real matplotlib Axis once the locator is set on one
        lo, hi = sorted(axis.get_view_interval()) if axis else (self.base, self.base)
        ax: Any = getattr(axis, "axes", None)
        box = ax.get_position() if ax else None
        axis_pt = 0.0
        if box is not None:
            axis_pt = float(
                box.height * ax.figure.get_figheight() * 72.0
                if self.vertical or getattr(axis, "axis_name", "x") == "y"
                else box.width * ax.figure.get_figwidth() * 72.0
            )
        # a turned plot's names lie across their (left) axis
        lying = not self.vertical and getattr(axis, "axis_name", "x") == "y"
        vertical = self.vertical or lying
        font_pt = self.font_pt
        if lying and axis_pt > 0 and len(self.labels) > 1:
            fit = axis_pt / max(hi - lo, 1.0) / _LINE
            font_pt = max(_MIN_FONT_PT, min(self.font_pt, fit))
            if font_pt < self.font_pt - 1e-6:
                axis.set_tick_params(which="major", labelsize=font_pt)
        lines = _LINE if lying else 2.0
        step = category_step(self.labels, axis_pt, font_pt, hi - lo, vertical, lines)
        longest = max(map(len, self.labels), default=1)
        if step > 1 and not vertical and longest > 1 and self._turn_font(ax, font_pt, longest):
            # overlapping names turn 45 degrees before any is dropped (the screen twin)
            font_pt = self._turn_font(ax, font_pt, longest)
            axis.set_tick_params(which="major", labelsize=font_pt)
            step = category_step(self.labels, axis_pt, font_pt, hi - lo, True, _LINE / _SIN45)
            axis.set_tick_params(which="major", labelrotation=45)
            self._busy = True
            try:
                for lab in axis.get_ticklabels():
                    lab.set_horizontalalignment("right")
                    lab.set_rotation_mode("anchor")
            finally:
                self._busy = False
        first = self.base + max(0, math.ceil((lo - self.base - 1e-9) / step)) * step
        last = min(hi + 1e-9, self.base + len(self.labels) - 1)
        out: list[float] = []
        v = first
        while v <= last and len(out) < 10_000:
            out.append(float(v))
            v += step
        self._last = out
        return out


def apply_category_axis(ax: Any, fmt: Mapping[str, Any], which: str = "x") -> None:
    """Label ``ax``'s X (or Y) at integer positions with ``fmt["labels"]``, thinned
    to what the axis length holds."""
    labels = [str(s) for s in fmt.get("labels", [])]
    base = int(fmt.get("base", 1))
    axis = ax.xaxis if which == "x" else ax.yaxis
    font_pt = float(axis.get_ticklabels()[0].get_fontsize()) if axis.get_ticklabels() else 10.0
    axis.set_major_formatter(CategoryFormatter(labels, base))
    axis.set_major_locator(CategoryLocator(labels, base, font_pt, which == "y"))
    axis.get_majorticklocs()  # decide now whether the names turn: bands measure what is drawn


CATEGORY_PAD = 0.5


def pad_category_limits(ax: Any) -> None:
    """Half a category step of room at both ends of a category X axis, so no marker
    sits on or is clipped by the frame (the screen's twin is
    ``frontend/src/lib/categoryXRange.ts``). Skipped where bars or boxes (patches)
    already set their own margins. A typed X range is applied later and wins."""
    if ax.patches:
        return
    lo, hi = (float(v) for v in ax.dataLim.intervalx)
    if not (lo <= hi) or lo in (float("inf"), float("-inf")) or hi in (float("inf"), float("-inf")):
        return
    pair = (lo - CATEGORY_PAD, hi + CATEGORY_PAD)
    ax.set_xlim(*(pair[::-1] if ax.xaxis_inverted() else pair))
