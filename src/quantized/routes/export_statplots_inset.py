"""The magnifier inset of the statistics figure requests (``calc.statplots_inset``).

Both ``POST /api/export/statplot-figure`` and ``/categorical-figure`` take the same ``inset``
object: the window the screen magnifies (``x``, ``y``), the plot's full ``domain``, and the flat
plot's placement and connector choice (``at``, ``lines``). A request the screen would not draw
(a plot type that takes none, a facet grid, a nested axis, a broken axis) is a 422 with the
screen's own words: one predicate, ``calc.statplots_inset.inset_refusal``.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from quantized.calc.statplots_inset import inset_refusal, validate_stat_inset
from quantized.routes.export_statplots_dist3 import StatXBreakFields

__all__ = ["StatInset", "StatInsetFields"]


class StatInsetDomain(BaseModel):
    x: tuple[float, float]
    y: tuple[float, float]


class StatInset(BaseModel):
    x: tuple[float, float]
    y: tuple[float, float]
    domain: StatInsetDomain
    at: tuple[float, float, float, float]
    lines: bool = True


class StatInsetFields(StatXBreakFields):
    """The inset field both statistics requests carry, and its one 422 check."""

    inset: StatInset | None = None

    def inset_detail(self, kind: str) -> str | None:
        """The 422 detail for a refused or malformed inset, else None."""
        if self.inset is None:
            return None
        nested = bool(getattr(getattr(self, "axis_style", None), "tiered", False))
        broken = bool(getattr(getattr(self, "dist3", None), "breaks", None))
        return inset_refusal(
            kind, faceted=bool(getattr(self, "facets", None)), nested=nested, broken=broken,
            x=self.inset.x, domain_x=self.inset.domain.x,
        ) or validate_stat_inset(self.inset_wire())

    def inset_wire(self) -> dict[str, Any] | None:
        return self.inset.model_dump() if self.inset else None
