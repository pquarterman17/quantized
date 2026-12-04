"""``PolarFigureSpec.radar``: the wire half of the radar-chart export.

A radar chart rides the polar request (like ``polar_map``): ``/api/export/figure`` and every caller
of
``export_figures.render_figure_request`` render it through ``calc.figure_radar``. Every field the
canvas derived is carried
explicitly (``frontend/src/lib/radarOptions.radarWire``, ``radarFigureSpec``); the dataset's rows
are the spokes, ``y_keys`` the
curves. XY-only request fields are refused by ``export_figures_polar`` before this runs.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import numpy as np
from pydantic import BaseModel, Field

from quantized.calc.plotting import PlotState, build_series
from quantized.heavy_import import heavy_imports
from quantized.routes.export_figures_facets import _request_dataset

if TYPE_CHECKING:
    from quantized.routes.export_figures import FigureRequest


class RadarSpec(BaseModel):
    """The radar canvas' geometry and texts, all explicit."""

    direction: str = Field(
        default="cw",
        pattern="^(cw|ccw)$",
        description="Informative: the spoke angles are screen angles already.",
    )
    spoke_deg: list[float] = Field(
        min_length=3,
        max_length=60,
        description="Each spoke's screen angle, degrees counter-clockwise from 3 o'clock.",
    )
    scales: list[tuple[float, float]] = Field(description="Each spoke's [from, to].")
    rings: int = Field(
        default=5, ge=1, le=20, description="Ring intervals; ring j stands at j / rings."
    )
    label_spokes: list[int] = Field(
        default_factory=list, description="The spokes that carry tick labels."
    )
    ring_labels: list[list[str]] = Field(
        default_factory=list, description="Per labelled spoke, the texts of ring 0..rings."
    )
    names: list[str] = Field(description="One name per spoke.")
    curve_names: list[str] = Field(description="One legend text per curve.")
    fills: list[bool] = Field(default_factory=list, description="Per curve: fill the polygon.")
    note: str | None = Field(default=None, description="The sentence under the plot.")


def render_radar_request(req: FigureRequest, *, fmt: str, dpi: int) -> bytes:
    """``render_polar_request``'s radar body: rows are spokes, ``y_keys`` the curves."""
    assert req.polar is not None and req.polar.radar is not None
    r = req.polar.radar
    ds = _request_dataset(req)
    plot = build_series(
        ds, PlotState(x_key=req.x_key, y_keys=tuple(req.y_keys) if req.y_keys is not None else None)
    )
    values = (
        np.column_stack([s.values for s in plot.series])
        if plot.series
        else np.empty((len(plot.x), 0))
    )
    with heavy_imports("quantized.calc.figure_radar"):
        from quantized.calc.figure_radar import render_radar_figure
    styles: list[dict[str, Any] | None] | None = req.series_styles
    return render_radar_figure(
        values,
        names=r.names,
        curve_names=r.curve_names,
        spoke_deg=r.spoke_deg,
        scales=r.scales,
        rings=r.rings,
        label_spokes=r.label_spokes,
        ring_labels=r.ring_labels,
        fills=r.fills,
        note=r.note,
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
