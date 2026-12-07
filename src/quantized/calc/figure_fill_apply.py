"""Fill under or between plotted series (MAIN #13), split out of ``calc.figure`` for its ceiling."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.figure_bar_kinds import FILL_ATTR, read_fill_base
from quantized.calc.figure_bar_look import AREA_SWATCH_ATTR, apply_look, read_look
from quantized.calc.figure_step import fill_kwargs

__all__ = ["apply_fill"]

# Fill translucency: the screen's `uplotFill.ts` FILL_ALPHA_PCT (25%).
_FILL_ALPHA = 0.25


def apply_fill(
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    series: Sequence[tuple[str, ArrayLike]],
    idx: int,
    spec: Mapping[str, Any] | None,
    color: Any,
) -> None:
    """Fill under (to a zero baseline) or between this series and another
    plotted one (MAIN #13), via ``fill_between``: the export counterpart of the
    screen's uPlot fill/band. ``color`` is the series' OWN drawn line colour
    (a fill is always derived from it). ``spec["fill"]["vs"]`` is already a
    DISPLAY POSITION within ``series`` (``calc.plotting.resolve_style_channels``)."""
    if not spec:
        return
    fill = spec.get("fill")
    if fill == "under":
        base = spec.get("stack_base", 0.0)
        area = ax.fill_between(xv, yv, base, color=color, alpha=_FILL_ALPHA, **fill_kwargs(spec))
        _look(ax, area, spec, color, series[idx][0])
        floor = read_fill_base(spec)
        if floor is not None and "stack_base" not in spec:  # a stacked area keeps its two totals
            path = (np.asarray(xv, dtype=float), np.asarray(yv, dtype=float))
            setattr(area, FILL_ATTR, (floor, *path))
    elif isinstance(fill, Mapping):
        vs = fill.get("vs")
        if isinstance(vs, int) and 0 <= vs < len(series) and vs != idx:
            other = np.asarray(series[vs][1], dtype=float)
            n = min(len(xv), len(yv), len(other))
            if n > 0:
                area = ax.fill_between(xv[:n], yv[:n], other[:n], color=color, alpha=_FILL_ALPHA)
                _look(ax, area, spec, color, series[idx][0])


def _look(ax: Any, area: Any, spec: Mapping[str, Any], color: Any, label: str) -> None:
    """Wave 50: the fill colour, opacity and pattern of an area (it has no border). Its line, the
    artist with the legend entry, remembers the area, so the legend can show a box as the screen
    does (``figure_bar_look.area_swatch``)."""
    look = read_look(spec)
    if look:
        apply_look([area], color, look, alpha=_FILL_ALPHA, line_pt=0.0, area=True)
        for line in reversed(list(getattr(ax, "real", ax).lines)):
            if line.get_label() == label:
                setattr(line, AREA_SWATCH_ATTR, area)
                break
