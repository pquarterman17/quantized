"""An imported Origin heat-map page in the map export (F-377).

The canvas (``frontend/src/components/Stage/mapPageDraw.ts``, ``lib/mapPageView.ts``)
draws the page's own colour scale, axis ends and direction, tick increments and
text objects; this module gives the matplotlib figure the same, so the export
equals the screen (``tests/fixtures/wire/map_page_view.json`` pins both).

``page`` is ``{"frame": [left, right, bottom, top] | None, "x_step", "y_step",
"palette": ["#RRGGBB", ...] | None, "band_levels": [...] | None, "notes": [{"x", "y", "text"}]}``.
With ``band_levels`` (``len(palette) + 1`` rising values in the grid's units) colour k fills
[level k, level k+1), the last one including the top level; over another colour range the levels
keep their relative places (``lib/mapPageView.ts``). A frame with
``bottom > top`` is a reversed axis. Ticks land on the multiples of the step, not
on ``from + k * step``. A note is drawn with its box's top-left corner at its
data position, in the ink that reads on the cell under it.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

import numpy as np
from matplotlib import colormaps
from matplotlib.colors import (
    BoundaryNorm,
    Colormap,
    LinearSegmentedColormap,
    ListedColormap,
)

from quantized.calc.cell_labels import contrast_text_color

__all__ = ["apply_page", "band_mesh", "page_cmap", "page_ticks"]

_MAX_TICKS = 60


def page_cmap(page: Mapping[str, Any] | None) -> Colormap | None:
    """The page's colour scale as a colormap interpolating its stops linearly
    (as the canvas' ``sampleColormap`` does), or ``None`` for the caller's own."""
    palette = (page or {}).get("palette")
    if not palette or len(palette) < 2:
        return None
    levels = _band_levels(page)
    if levels is not None:  # sampled, for the notes' ink; the mesh itself takes the exact norm
        samples = np.linspace(levels[0], levels[-1], 4097)
        at = np.clip(np.searchsorted(levels, samples, side="right") - 1, 0, len(palette) - 1)
        return ListedColormap([palette[int(k)] for k in at])
    return LinearSegmentedColormap.from_list("origin_page", list(palette), N=256)


def _band_levels(page: Mapping[str, Any] | None) -> list[float] | None:
    levels = (page or {}).get("band_levels")
    if levels is None:
        return None
    out = [float(v) for v in levels]
    n = len((page or {}).get("palette") or [])
    if len(out) != n + 1 or not np.all(np.isfinite(out)) or not np.all(np.diff(out) > 0):
        raise ValueError("band_levels must rise, one more than the palette's colours")
    return out


def band_mesh(mappable: Any, page: Mapping[str, Any] | None, span: tuple[float, float]) -> None:
    """Give a banded page's heatmap its bands: the stored levels themselves while ``span`` is the
    scale's own (a cell is compared with them, not with a rebuilt copy), else at their relative
    places over ``span``. Nothing for any other page."""
    levels = _band_levels(page)
    if levels is None or mappable is None or not span[1] > span[0]:
        return
    palette = list((page or {})["palette"])
    lo, hi = levels[0], levels[-1]
    bounds = levels
    if (span[0], span[1]) != (lo, hi):
        bounds = [span[0] + (v - lo) / (hi - lo) * (span[1] - span[0]) for v in levels]
        bounds[-1] = span[1]
    mappable.set_cmap(ListedColormap(palette).with_extremes(under=palette[0], over=palette[-1]))
    mappable.set_norm(BoundaryNorm(bounds, len(palette)))
    mappable.qz_band = True  # the colour bar's bands are as wide as their values
    mappable.qz_page_band = True  # and it is ticked at round values (``style_band_bar``)


def page_ticks(lo: float, hi: float, step: float | None) -> list[float] | None:
    """Major ticks at the multiples of ``step`` inside ``[lo, hi]`` (either order),
    ascending; ``None`` for an unusable step or more than 60 ticks
    (``lib/mapPageView.ts::pageTicks``)."""
    if step is None or not step > 0 or not (math.isfinite(lo) and math.isfinite(hi)):
        return None
    first = math.ceil(min(lo, hi) / step - 1e-9)
    last = math.floor(max(lo, hi) / step + 1e-9)
    if last < first or last - first > _MAX_TICKS:
        return None
    return [float(f"{k * step:.12g}") for k in range(first, last + 1)]


def _ink(cmap: Colormap, clim: tuple[float, float], z: float) -> str:
    t = (z - clim[0]) / (clim[1] - clim[0]) if clim[1] > clim[0] else 0.0
    r, g, b, _ = cmap(min(1.0, max(0.0, t)))
    return contrast_text_color(r * 255.0, g * 255.0, b * 255.0)


def _nearest(axis: np.ndarray, v: float) -> int:
    n = axis.size
    span = float(axis[-1] - axis[0])
    if n < 2 or span == 0.0:
        return 0
    return int(min(n - 1, max(0, round((v - float(axis[0])) / span * (n - 1)))))


def apply_page(
    ax: Any,
    page: Mapping[str, Any] | None,
    *,
    x: np.ndarray,
    y: np.ndarray,
    z: np.ndarray,
    cmap: Colormap | str,
    clim: tuple[float, float],
    font_size: float,
) -> None:
    """Frame, ticks and notes of ``page`` on a heatmap ``ax`` over the grid
    ``(x, y, z)``, whose colours span ``clim`` through ``cmap``."""
    if not page:
        return
    frame = page.get("frame")
    if frame:
        ax.set_xlim(frame[0], frame[1])
        ax.set_ylim(frame[2], frame[3])  # bottom > top mirrors the axis, as on the canvas
        for axis, step, lo, hi in (
            ("x", page.get("x_step"), frame[0], frame[1]),
            ("y", page.get("y_step"), frame[2], frame[3]),
        ):
            ticks = page_ticks(lo, hi, step)
            if ticks is not None:
                (ax.set_xticks if axis == "x" else ax.set_yticks)(ticks)
    levels = page.get("contour_levels")
    if levels:
        xlim, ylim = ax.get_xlim(), ax.get_ylim()
        ax.contour(
            x,
            y,
            z,
            levels=sorted(float(v) for v in levels),
            colors="black",
            linewidths=1.0,
            alpha=0.8,
        )
        ax.set_xlim(xlim)
        ax.set_ylim(ylim)
    notes = page.get("notes") or []
    if not notes:
        return
    cm = colormaps[cmap] if isinstance(cmap, str) else cmap
    xlim, ylim = ax.get_xlim(), ax.get_ylim()
    dx = abs(float(x[1] - x[0])) if x.size > 1 else 1.0
    dy = abs(float(y[1] - y[0])) if y.size > 1 else 1.0
    # the note is sized to its cell, as on the canvas: 0.3 of the cell's smaller side in points-ish
    cell_w = dx / abs(xlim[1] - xlim[0]) * ax.bbox.width
    cell_h = dy / abs(ylim[1] - ylim[0]) * ax.bbox.height
    cell_pt = min(cell_w, cell_h)
    size = max(font_size * 0.6, min(font_size * 1.6, cell_pt * 0.3 * 72.0 / ax.figure.dpi))
    for n in notes:
        v = float(z[_nearest(y, float(n["y"])), _nearest(x, float(n["x"]))])
        ax.text(
            float(n["x"]), float(n["y"]), str(n["text"]), ha="left", va="top", fontsize=size,
            color=_ink(cm, clim, v) if np.isfinite(v) else "black", clip_on=True,
        )  # fmt: skip
    ax.set_xlim(xlim)
    ax.set_ylim(ylim)
