"""Request fields of the Stat histogram's opt-in options (``calc.statplots_hist_opts``), shared by
the screen's two histogram routes and the export's ``StackOptions``."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, model_validator

from quantized.calc.statplots_hist_opts import MAX_BINS

__all__ = ["HistFixed", "HistOptionFields"]


class HistFixed(BaseModel):
    """Fixed bins: a ``width`` or a number of bins (``count``), an optional ``begin`` and ``end``
    (absent: the smallest and largest value of all the columns) and the ``closed`` side."""

    width: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    count: Annotated[int, Field(ge=1, le=MAX_BINS)] | None = None
    begin: float | None = Field(default=None, allow_inf_nan=False)
    end: float | None = Field(default=None, allow_inf_nan=False)
    closed: Literal["left", "right"] = "left"

    @model_validator(mode="after")
    def _one_size(self) -> HistFixed:
        if (self.width is None) == (self.count is None):
            raise ValueError("give a bin width or a number of bins, not both and not neither")
        if self.begin is not None and self.end is not None and self.end <= self.begin:
            raise ValueError("the end must be above the begin")
        return self


class HistOptionFields(BaseModel):
    """The opt-ins; every one absent is today's histogram, byte for byte."""

    fixed: HistFixed | None = None
    height: Literal["count", "percent", "probability", "density"] | None = None
    cumulative: bool = False

    def hist_kwargs(self) -> dict[str, Any]:
        return {
            "fixed": self.fixed.model_dump() if self.fixed else None,
            "height": self.height, "cumulative": self.cumulative,
        }
