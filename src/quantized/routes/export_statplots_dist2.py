"""Request models for the marginal / ridgeline options of
``POST /api/export/statplot-figure`` (split from ``export_statplots.py``, which
sits near its 500-line ceiling)."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from quantized.calc.statplots_ridge_style import ridge_palette
from quantized.calc.statplots_ridgeline import RIDGE_CUT_MAX
from quantized.routes.export_statplots_marks import BoxRuleFields

__all__ = ["BinWidth", "MarginalOptions", "RidgeLook", "RidgelineOptions"]


RidgeColor = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]


class BinWidth(BaseModel):
    """One marginal strip's explicit bins (``calc.statplots_binwidth``): bins of ``width``
    from ``start`` (absent: the axis's smallest value)."""

    width: float = Field(gt=0, allow_inf_nan=False)
    start: float | None = Field(default=None, allow_inf_nan=False)


class MarginalOptions(BaseModel):
    """``kind="marginal"``: what is drawn on the top and right strips
    (``calc.statplots_marginal``). The bin rule rides the request's ``bins``.

    The opt-in encodings are parallel to ``data[0]`` / ``data[1]`` (one value per
    complete row, as ``/api/statplots/marginal`` returned them): ``group`` ids (colour
    ``g`` = palette entry ``g``) with ``group_labels``, a ``color`` column, a ``size``
    column; ``color_label`` / ``size_label`` title their keys. A group split and a colour
    column are mutually exclusive (refused by the calc)."""

    kind: Literal["histogram", "box", "rug", "density", "violin"] = "histogram"
    # Opt-in: the right strip's own kind (``kind`` is the top strip's); absent = both follow it.
    kind_right: Literal["histogram", "box", "rug", "density", "violin"] | None = None
    group: list[int] | None = Field(default=None, max_length=1_000_000)
    group_labels: list[str] | None = Field(default=None, max_length=64)
    color: list[float] | None = Field(default=None, max_length=1_000_000)
    color_label: str = Field(default="", max_length=200)
    size: list[float] | None = Field(default=None, max_length=1_000_000)
    size_label: str = Field(default="", max_length=200)
    # A text-coded colour / size column: ``color`` / ``size`` are then level ids into these names
    # (level ``i`` = palette entry ``i``; see ``calc.statplots_marginal``).
    color_levels: list[str] | None = Field(default=None, max_length=64)
    size_levels: list[str] | None = Field(default=None, max_length=64)
    # Opt-in explicit bin width per axis (histogram strips); absent = the named rule ``bins``.
    bin_x: BinWidth | None = None
    bin_y: BinWidth | None = None
    # Opt-in quartile / whisker rule of a box strip (``calc.box_rule``); absent = linear quartiles.
    box_rule: BoxRuleFields | None = None

    def n_groups(self) -> int:
        """How many palette colours the group split needs (0: no split)."""
        if self.color_levels:
            return len(self.color_levels)
        if self.group is None:
            return 0
        return len(self.group_labels) if self.group_labels else max(self.group, default=-1) + 1


class RidgeLook(BaseModel):
    """The opt-in look and value window of a ridgeline (flat or a facet panel's), all absent by
    default (``calc.statplots_ridgeline``, ``calc.statplots_ridge_style``): the value axis limits
    (either may be blank), bandwidths a density extends past its data, the fill opacity and an
    outline over the fill. Ranges are enforced where they are used."""

    x_min: float | None = Field(default=None, allow_inf_nan=False)
    x_max: float | None = Field(default=None, allow_inf_nan=False)
    cut: float | None = Field(default=None, ge=0.0, le=RIDGE_CUT_MAX, allow_inf_nan=False)
    alpha: float | None = Field(default=None, gt=0.0, le=1.0, allow_inf_nan=False)
    outline: bool = False

    @model_validator(mode="after")
    def _window_has_width(self) -> RidgeLook:
        if self.x_min is not None and self.x_max is not None and not self.x_min < self.x_max:
            raise ValueError("the value axis minimum must be below its maximum")
        return self


class RidgelineOptions(RidgeLook):
    """``kind="ridgeline"``: row overlap (the tallest peak, in row spacings) and
    the KDE bandwidth (``calc.statplots_ridgeline``); ranges are enforced there."""

    overlap: float = Field(default=1.0, allow_inf_nan=False)
    bw: Literal["scott", "silverman"] | float = "scott"
    each: bool = False  # scale every ridge to its own peak (default: one shared scale)
    # Opt-in (``calc.statplots_ridge_style``): palette entries replaced by index, and a legend of
    # the ridges (off unless asked; the plot's own legend setting then switches it off again).
    colors: list[RidgeColor | None] | None = Field(default=None, max_length=8)
    legend: bool = False

    def palette(self, base: list[str] | None) -> list[str] | None:
        """``base`` (the request's palette) with this ridgeline's per-ridge colours put in."""
        return ridge_palette(base, self.colors)

