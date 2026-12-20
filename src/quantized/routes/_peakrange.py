"""Response schema for the peak-range note (calc.fit_peak_range): a note, never a failure."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel

__all__ = ["PeakRangeNoteOut", "attach_notes"]


class PeakRangeNoteOut(BaseModel):
    """A peak that is not where the fitted data are (outside the range, or wider than it)."""

    code: str
    peak: str | None
    param: str
    value: float
    lo: float
    hi: float
    text: str


def attach_notes(out: dict[str, Any], notes: list[dict[str, Any]]) -> None:
    """``peakRangeNotes`` on a response (only when there is something to say)."""
    if notes:
        out["peakRangeNotes"] = notes
