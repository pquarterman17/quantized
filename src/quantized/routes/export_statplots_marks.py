"""The significance marks of a statplot request: brackets / letters (laid out by the client) and
an Origin page's colour legend and stars (split out of ``export_statplots``, a ceiling)."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from quantized.heavy_import import heavy_imports

__all__ = ["ComparisonBracket", "ComparisonLetter", "ComparisonMarks", "PageStar", "page_marks_of"]


class ComparisonBracket(BaseModel):
    a: int = Field(ge=0)
    b: int = Field(ge=0)
    y: float = Field(allow_inf_nan=False)
    label: str = Field(max_length=40)


class ComparisonLetter(BaseModel):
    slot: int = Field(ge=0)
    y: float = Field(allow_inf_nan=False)
    text: str = Field(max_length=40)


class ComparisonMarks(BaseModel):
    """Significance brackets / compact letters, ALREADY laid out by the client
    (``lib/statComparisons.ComparisonMarks``): the figure draws them and names
    the test in ``note`` (``calc.figure_stat_comparisons``). Slots are axis
    category slots; ``y`` / ``tick`` / ``top`` are value-axis units."""

    note: str = Field(max_length=300)
    brackets: list[ComparisonBracket] = Field(default=[], max_length=400)
    letters: list[ComparisonLetter] = Field(default=[], max_length=400)
    tick: float = Field(default=0.0, allow_inf_nan=False)
    top: float | None = Field(default=None, allow_inf_nan=False)


class PageStar(BaseModel):
    """One of an Origin page's significance marks, on the box axis (box k at ``x = k``; the client
    has already checked it still belongs to the drawn boxes, ``calc.figure_stat_page_marks``)."""

    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)
    text: str = Field(max_length=8)
    anchor: Literal["tc", "bc"]


def page_marks_of(
    legend: list[str] | None, stars: list[PageStar] | None, palette: list[str] | None,
    legend_loc: str | None = None,
) -> dict[str, Any] | None:
    """The request's legend (coloured from its palette) and stars as ``render_statplot_figure``'s
    ``page_marks``, or None."""
    if not (legend or stars):
        return None
    with heavy_imports("quantized.calc.figure_stat_page_marks"):
        from quantized.calc.figure_stat_page_marks import legend_rows  # lazy
    return {
        "legend": legend_rows(legend or [], palette),
        **({"legend_loc": legend_loc} if legend_loc else {}),
        "stars": [s.model_dump() for s in stars or []],
    }
