"""The pie chart's own options: what ``render_pie_figure`` is told besides the values.

Pure layer. Every field has the value the pie drew with before the options
existed, so ``PieOptions()`` renders exactly what the bare call rendered:
first wedge at 12 o'clock, clockwise, the percent printed on a one-ring pie's
slices from 3 percent up, names in the legend, the full radius, no pulled
slice, white 0.8 pt borders.

``pull`` is a slice's pull-out as a fraction of the pie's outer radius
(Origin's "explosion" in percent / 100); ``edge_colors`` / ``edge_widths`` are a
slice's own border, ``None`` for the pie's. All three are per CATEGORY (one
entry per label), applied to the category in every ring.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

__all__ = ["LABEL_PARTS", "LABEL_PLACES", "MAX_PULL", "PieOptions", "check_pie_options"]

LABEL_PLACES = ("auto", "off", "slice", "beside")
LABEL_PARTS = ("name", "value", "percent")
MAX_PULL = 0.5  # a slice leaves the pie by at most half the radius
LabelPlace = Literal["auto", "off", "slice", "beside"]


@dataclass(frozen=True)
class PieOptions:
    """See the module doc. ``label_place`` ``"auto"`` is the old behaviour: the
    percent on the slices of a one-ring pie, no labels on a multi-ring doughnut."""

    start_angle: float = 90.0  # degrees, counter-clockwise from 3 o'clock (matplotlib's, Origin's)
    clockwise: bool = True
    label_place: LabelPlace = "auto"
    label_parts: tuple[str, ...] = ("percent",)
    value_decimals: int | None = None  # None: the shortest form of the number ("%g")
    percent_decimals: int = 1
    min_percent: float = 3.0  # a slice narrower than this prints no label
    legend: bool = True
    size: float = 1.0  # the pie's radius as a share of the room it has
    pull: tuple[float, ...] | None = None
    edge_colors: tuple[str | None, ...] | None = None
    edge_widths: tuple[float | None, ...] | None = None


def check_pie_options(opts: PieOptions, categories: int) -> None:
    """Raise ``ValueError`` for an option the renderer cannot draw."""
    if opts.label_place not in LABEL_PLACES:
        raise ValueError(f"label_place must be one of {LABEL_PLACES}")
    if not opts.label_parts or any(p not in LABEL_PARTS for p in opts.label_parts):
        raise ValueError(f"label_parts must be a non-empty subset of {LABEL_PARTS}")
    if not 0.0 <= opts.start_angle <= 360.0:
        raise ValueError("start_angle must be in [0, 360]")
    if not 0.2 <= opts.size <= 1.0:
        raise ValueError("size must be in [0.2, 1]")
    if not 0.0 <= opts.min_percent <= 100.0:
        raise ValueError("min_percent must be in [0, 100]")
    if not 0 <= opts.percent_decimals <= 6:
        raise ValueError("percent_decimals must be in [0, 6]")
    if opts.value_decimals is not None and not 0 <= opts.value_decimals <= 8:
        raise ValueError("value_decimals must be in [0, 8]")
    per_category = (
        ("pull", opts.pull), ("edge_colors", opts.edge_colors), ("edge_widths", opts.edge_widths),
    )
    for name, seq in per_category:
        if seq is not None and len(seq) != categories:
            raise ValueError(f"{name} needs one entry per category")
    if opts.pull is not None and any(not 0.0 <= p <= MAX_PULL for p in opts.pull):
        raise ValueError(f"pull must be in [0, {MAX_PULL}]")
    widths = [w for w in (opts.edge_widths or ()) if w is not None]
    if any(not 0.0 <= w <= 20.0 for w in widths):
        raise ValueError("edge_widths must be in [0, 20]")
