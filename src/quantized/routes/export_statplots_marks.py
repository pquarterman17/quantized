"""The significance marks of a statplot request: brackets / letters (laid out by the client) and
an Origin page's colour legend and stars (split out of ``export_statplots``, a ceiling)."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from quantized.heavy_import import heavy_imports

__all__ = [
    "BoxRuleFields",
    "ComparisonBracket",
    "ComparisonLetter",
    "ComparisonMarks",
    "LegendAt",
    "LegendFill",
    "LegendLoc",
    "PageBracket",
    "PageStar",
    "SigLookFields",
    "page_marks_of",
]

# one entry's own swatch: a box page's fill of the boxes at that level (``#rrggbb[aa]``)
LegendFill = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$")]
# where the client put the colour legend: a corner, Origin's own place (``legend_at``) or outside
# the plot, above the ``n=`` captions (``legend_rows`` rows): ``lib`` ``statLegendFit.legendPlace``
LegendLoc = Literal["upper left", "upper right", "lower left", "lower right", "at", "outside"]


class BoxRuleFields(BaseModel):
    """A box's quantile and whisker rule (``calc.box_rule``); unset fields are the default:
    linear quartiles, 1.5 x IQR whiskers. A wrong name is a 422 here, never a silent default."""

    quantile: Literal["linear", "avg", "nearest", "edf", "weibull", "np"] | None = None
    whisker: Literal["iqr", "range", "pct", "sd", "se", "none"] | None = None
    k: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    lo: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    hi: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    # the box edges as percentiles (``calc.box_rule``); the wire names are ``boxLo`` / ``boxHi``
    box_lo: float | None = Field(default=None, ge=0.0, lt=50.0, allow_inf_nan=False, alias="boxLo")
    box_hi: float | None = Field(
        default=None, gt=50.0, le=100.0, allow_inf_nan=False, alias="boxHi"
    )
    model_config = ConfigDict(populate_by_name=True)

    def rule(self) -> dict[str, Any] | None:
        out = {k: v for k, v in self.model_dump().items() if v is not None}
        return out or None


class SigLookFields(BaseModel):
    """The text and line look of the significance marks (``lib/sigLook`` ``SigLookWire``);
    null fields are the plain look (the plot's font, black, 1 pt)."""

    family: str | None = Field(default=None, max_length=80)
    size: float | None = Field(default=None, ge=1.0, le=200.0, allow_inf_nan=False)
    bold: bool = False
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    line_width: float | None = Field(default=None, ge=0.1, le=10.0, allow_inf_nan=False)


class ComparisonBracket(BaseModel):
    a: int = Field(ge=0)
    b: int = Field(ge=0)
    y: float = Field(allow_inf_nan=False)
    label: str = Field(max_length=40)
    # a bracket placed by hand (``lib/sigHand``): its own tip length and its own resolved look
    tick: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    look: SigLookFields | None = None
    hand: str | None = Field(default=None, max_length=40)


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
    look: SigLookFields | None = None


class PageStar(BaseModel):
    """One of an Origin page's significance marks, on the box axis (box k at ``x = k``; the client
    has already checked it still belongs to the drawn boxes, ``calc.figure_stat_page_marks``)."""

    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)
    text: str = Field(max_length=8)
    anchor: Literal["tc", "bc"]


class PageBracket(BaseModel):
    """One of an Origin page's significance brackets (two arms from ``(x1, y1)`` and ``(x2, y2)`` to
    the level ``bar``, and the bar between them), data units on the box axis."""

    x1: float = Field(allow_inf_nan=False)
    y1: float = Field(allow_inf_nan=False)
    x2: float = Field(allow_inf_nan=False)
    y2: float = Field(allow_inf_nan=False)
    bar: float = Field(allow_inf_nan=False)


class LegendAt(BaseModel):
    """Origin's place for the legend: the box's top-left, data units on the box axis."""

    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)


def page_marks_of(
    legend: list[str] | None,
    stars: list[PageStar] | None,
    palette: list[str] | None,
    legend_loc: str | None = None,
    brackets: list[PageBracket] | None = None,
    legend_at: LegendAt | None = None,
    legend_rows: int | None = None,
    legend_fills: list[str | None] | None = None,
) -> dict[str, Any] | None:
    """The request's legend (coloured from its palette) and stars as ``render_statplot_figure``'s
    ``page_marks``, or None."""
    if not (legend or stars or brackets):
        return None
    with heavy_imports("quantized.calc.figure_stat_page_marks"):
        from quantized.calc.figure_stat_page_marks import legend_rows as entries  # lazy
    return {
        "legend": entries(legend or [], palette, legend_fills),
        **({"legend_loc": legend_loc} if legend_loc else {}),
        **({"legend_at": legend_at.model_dump()} if legend_at else {}),
        **({"legend_rows": legend_rows} if legend_rows else {}),
        "stars": [s.model_dump() for s in stars or []],
        "brackets": [x.model_dump() for x in brackets or []],
    }
