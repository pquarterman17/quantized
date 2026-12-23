"""``FigureRequest``'s per-series offset fields, a wire-group mixin: the waterfall steps,
the SIMS decade offsets and the per-curve offset and factor (``calc.plot_curve_offsets``)."""

from __future__ import annotations

from pydantic import BaseModel, Field

from quantized.routes.export_figures_schema import (
    LOG_OFFSETS_DOC,
    WATERFALL_OFFSETS_DOC,
    WATERFALL_X_OFFSETS_DOC,
)

__all__ = ["CurveOffset", "CurveOffsetFields"]

CURVE_OFFSETS_DOC = (
    "Per-plotted-series offset and factor, aligned to `y_keys` (Origin's Offset tab): curve i is "
    "drawn at x * x_factor + x_offset and y * y_factor + y_offset. RESOLVED client-side "
    "(`frontend/src/lib/curveOffsets.ts`): on a log axis the user's decades are already folded "
    "into the factor and the offset is 0. `dataset` keeps the true values; error spans scale with "
    "the factor. Never sent with a group split, facets or an encoding; with a waterfall only as "
    "its decade lift of the curves on a LOG axis (a factor per curve, `waterfall_slots` naming "
    "the measurements). A missing or non-finite entry is the identity. See "
    "`calc.plot_curve_offsets`."
)

WATERFALL_SLOTS_DOC = (
    "Per-plotted-series waterfall slot, aligned to `y_keys`, sent only when a waterfall lifts "
    "curves on a log axis by decades (a factor per curve in `curve_offsets`, which cannot say who "
    "is above whom): the cross sections of one measurement share a slot, a higher slot is a higher "
    "trace. It orders the legend (top trace first) and the fill under the curves; it moves "
    "nothing. See `frontend/src/lib/waterfallPlan.ts`."
)


class CurveOffset(BaseModel):
    x_offset: float | None = None
    x_factor: float | None = None
    y_offset: float | None = None
    y_factor: float | None = None


class CurveOffsetFields(BaseModel):
    waterfall_offsets: list[float] | None = Field(default=None, description=WATERFALL_OFFSETS_DOC)
    waterfall_x_offsets: list[float] | None = Field(
        default=None, description=WATERFALL_X_OFFSETS_DOC
    )
    waterfall_slots: list[int] | None = Field(default=None, description=WATERFALL_SLOTS_DOC)
    log_offsets: list[float] | None = Field(default=None, description=LOG_OFFSETS_DOC)
    curve_offsets: list[CurveOffset | None] | None = Field(
        default=None, description=CURVE_OFFSETS_DOC
    )
