"""The bar width and gap of a statistics bar chart, and its legend's corner, on the export request
(plan item 53, S58).

``bar_width`` is the percent of a category's slot its bars take together, ``bar_gap`` the percent of
each bar's own share left empty between bars; absent = the figure before them
(``calc/figure_bar_geometry``: 80 and 15). The canvas reads the same two numbers
(``frontend/src/lib/barGeometry.ts``). ``legend_loc`` is the corner the canvas chose for the series
legend when a note or a significance mark stands where it would be (``statBarLegendPlace.ts``);
absent = the preset's own place, the figure before it.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class BarGeometryFields(BaseModel):
    bar_width: float | None = Field(default=None, ge=10.0, le=100.0)
    bar_gap: float | None = Field(default=None, ge=0.0, le=90.0)
    legend_loc: (
        Literal["upper left", "upper right", "lower left", "lower right", "outside"] | None
    ) = None

    def bar_rule(self) -> tuple[float, float] | None:
        """``(cluster, fill)`` for ``bar_geometry``, or ``None`` when neither is set."""
        if self.bar_width is None and self.bar_gap is None:
            return None
        width = 80.0 if self.bar_width is None else self.bar_width
        gap = 15.0 if self.bar_gap is None else self.bar_gap
        return width / 100.0, 1.0 - gap / 100.0
