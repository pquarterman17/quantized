"""Ticks where the screen drew them, on the axes whose tick choice depends on the plot's size.

A date / clock axis and a probability axis pick their ticks from the axis length, so an export
page smaller than the window chose others. The live export sends the positions the canvas drew
(``x_ticks_at`` ...); they are taken while they still span the exported view (a range typed in
the preview, or another page's data, falls back to the export's own locator) and, on a
probability axis, while neighbouring labels keep clear of each other. On a date axis whose
drawn ticks would have to be thinned, they must still keep at least two labels and no fewer
than the locator's own ticks would.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from matplotlib import rcParams
from matplotlib.font_manager import FontProperties
from matplotlib.ticker import Locator

__all__ = ["TOUCHING_ONLY", "DrawnLocator", "apply_drawn_ticks"]

#: Marks an axis whose labels are thinned only where they overlap (``figure_tick_crowd``).
TOUCHING_ONLY = "_qz_touching_only"


class DrawnLocator(Locator):
    """The screen's tick positions ``at``, else ``fallback``'s."""

    def __init__(self, at: Sequence[float], fallback: Locator, labelled_px: float) -> None:
        self.at = sorted(float(v) for v in at)
        self.fallback = fallback
        #: The least spacing between two ticks, in label font sizes (0: any).
        self.labelled_px = labelled_px

    def set_axis(self, axis: Any) -> None:
        super().set_axis(axis)
        self.fallback.set_axis(axis)

    def __call__(self) -> Any:
        if self.axis is None:
            return self.fallback()
        lo, hi = self.axis.get_view_interval()
        return self.tick_values(lo, hi)

    def tick_values(self, vmin: float, vmax: float) -> Any:
        lo, hi = sorted((float(vmin), float(vmax)))
        tol = (hi - lo) * 1e-9
        shown = [v for v in self.at if lo - tol <= v <= hi + tol]
        if self.axis is not None and self._fits(lo, hi, shown):
            own = self._labelled(shown)
            if own is None or own == len(shown):  # not a date axis, or nothing thinned
                return shown
            other = self.fallback.tick_values(vmin, vmax)
            left = self._labelled([v for v in other if lo - tol <= float(v) <= hi + tol])
            return shown if own >= max(2, left or 0) else other
        return self.fallback.tick_values(vmin, vmax)

    def _labelled(self, ticks: list[float]) -> int | None:
        """The labels a date axis' thinning would leave on ``ticks``; None on any other axis."""
        formatter: Any = self.axis.get_major_formatter()  # type: ignore[union-attr]
        while formatter is not None and not hasattr(formatter, "labelled_count"):
            formatter = getattr(formatter, "inner", None)  # under an affix or divide-by wrapper
        return None if formatter is None else formatter.labelled_count(ticks)

    def _fits(self, lo: float, hi: float, shown: list[float]) -> bool:
        if len(shown) < max(2, len(self.at) - 1):
            return False  # a narrower range than the canvas': its own, finer ticks
        # positions along the axis: linear in the axis' own transform
        transform = self.axis.get_transform()  # type: ignore[union-attr]
        z = [float(v) for v in transform.transform([lo, *shown, hi])]
        span = abs(z[-1] - z[0])
        if not span > 0:
            return False
        gaps = [abs(b - a) for a, b in zip(z[1:-2], z[2:-1], strict=True)]
        axes = self.axis.axes  # type: ignore[union-attr]
        box, vertical = axes.bbox, self.axis is axes.yaxis
        # bare axis at an end past one interval (on Y, also the export's padding, which the
        # canvas' date Y has none of): not the screen's view
        widest = max(max(gaps) * 1.05, 0.15 * span if vertical else 0.0)
        if abs(z[1] - z[0]) > widest or abs(z[-1] - z[-2]) > widest:
            return False
        px = (box.height if vertical else box.width) / span
        font = FontProperties(size=rcParams["ytick.labelsize" if vertical else "xtick.labelsize"])
        need = self.labelled_px * font.get_size_in_points() * axes.figure.dpi / 72.0
        return bool(min(gaps) * px >= need)


def apply_drawn_ticks(axis: Any, fmt: Any) -> None:
    """Install :class:`DrawnLocator` when ``fmt`` carries the screen's positions (``at``). A
    probability axis labels every tick, so two need a font size between them (three on X, where
    the labels lie along the axis); a date axis thins its own labels."""
    if not fmt or not fmt.get("at"):
        return
    if fmt.get("custom") or fmt.get("anchor") is not None or fmt.get("breaks"):
        return
    vertical = axis is axis.axes.yaxis
    room = (1.0 if vertical else 3.0) if fmt.get("prob") else 0.25
    axis.set_major_locator(DrawnLocator(fmt["at"], axis.get_major_locator(), room))
    if fmt.get("prob"):
        # the canvas labelled every one of them: only labels that really meet are thinned
        setattr(axis, TOUCHING_ONLY, True)
