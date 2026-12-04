"""``PolarFigureSpec.smith``: the wire half of the Smith-chart export.

A Smith chart rides the polar request (like ``radar`` and ``polar_map``): ``/api/export/figure``
and every caller of ``export_figures.render_figure_request`` render it through
``calc.figure_smith``. Everything the canvas derived is carried explicitly
(``frontend/src/lib/smithModel.ts``, ``smithOptions.smithWire``, ``smithFigureSpec``): the
reflection coefficient of every point (``None`` for a missing cell or a point outside the unit
circle, which is never drawn), the grid's circles, arcs and labels, the caption that says what the
two columns were read as, the legend text and the note. XY-only request fields are refused by
``export_figures_polar`` before this runs.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Literal

from pydantic import BaseModel, Field

from quantized.heavy_import import heavy_imports

if TYPE_CHECKING:
    from quantized.routes.export_figures import FigureRequest

# A Gamma over this is outside the unit circle (the canvas' own slack, so R = 0 stays on the rim).
OUTSIDE = 1 + 1e-9


class SmithCircle(BaseModel):
    cx: float
    cy: float
    r: float = Field(gt=0)


class SmithArc(SmithCircle):
    a0: float = Field(description="Start angle, degrees, counter-clockwise.")
    a1: float = Field(description="End angle, degrees, counter-clockwise (after a0).")


class SmithLabel(BaseModel):
    x: float
    y: float
    text: str
    ha: Literal["left", "center", "right"] = "center"
    va: Literal["top", "center", "bottom"] = "center"
    dx: float = 0.0
    dy: float = 0.0


class SmithPointLabel(BaseModel):
    x: float
    y: float
    text: str


class SmithSpec(BaseModel):
    """The Smith canvas' geometry and texts, all explicit (Gamma coordinates: x right, y UP)."""

    gamma: list[tuple[float, float] | None] = Field(
        min_length=1, description="Gamma of each row; None where nothing is drawn."
    )
    circles: list[SmithCircle] = Field(default_factory=list)
    arcs: list[SmithArc] = Field(default_factory=list)
    labels: list[SmithLabel] = Field(default_factory=list)
    point_labels: list[SmithPointLabel] = Field(default_factory=list)
    name: str = Field(default="", description="The legend text of the trace.")
    caption: str = Field(default="", description="What the two columns were read as.")
    note: str | None = Field(default=None, description="The sentence under the chart.")


def render_smith_request(req: FigureRequest, *, fmt: str, dpi: int) -> bytes:
    """``render_polar_request``'s Smith body."""
    assert req.polar is not None and req.polar.smith is not None
    s = req.polar.smith
    if any(g is not None and (g[0] ** 2 + g[1] ** 2) ** 0.5 > OUTSIDE for g in s.gamma):
        raise ValueError("a point outside the unit circle is never drawn: send it as null")
    with heavy_imports("quantized.calc.figure_smith"):
        from quantized.calc.figure_smith import render_smith_figure
    styles: list[dict[str, Any] | None] | None = req.series_styles
    return render_smith_figure(
        s.gamma,
        circles=[c.model_dump() for c in s.circles],
        arcs=[a.model_dump() for a in s.arcs],
        labels=[x.model_dump() for x in s.labels],
        point_labels=[p.model_dump() for p in s.point_labels],
        name=s.name,
        caption=s.caption,
        note=s.note,
        grid=req.polar.grid,
        title=req.title,
        fmt=fmt,
        style=req.style,
        series_styles=styles,
        width_in=req.width_in,
        height_in=req.height_in,
        dpi=dpi,
        transparent=req.transparent,
        greyscale=req.greyscale,
        svg_text_as_paths=req.svg_text_as_paths,
    )
