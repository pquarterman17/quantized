"""The 2-D map's contours as its look draws them.

Lines (a width and dash of their own, tiers, one colour, the ink or the palette), filled bands and
labels, over a heat map, over filled bands, or alone.

The canvas (``frontend/src/components/Stage/mapContourPaint.ts``) draws the same resolved list of
levels (``lib/mapLookContour.ts`` resolves them; this module never recomputes a level), so the
isolines and the band edges are the same numbers on screen and in the figure.
``tests/fixtures/wire/map_look.json`` pins both ends.

``spec`` is ``{"kind", "levels", "tiers", "colour", "palette", "width", "dash", "label_text",
"label_size_pt", "label_colour"}`` in the grid's z units (log10 under a log colour scale). A fill
takes the colour of the middle of its band (matplotlib's ``contourf``); a line is ``width`` points
(half for a minor level, double for a thick one) and its dash is absolute points.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np
from matplotlib import colormaps
from matplotlib.cm import ScalarMappable
from matplotlib.colors import Colormap, Normalize, TwoSlopeNorm
from numpy.typing import NDArray

__all__ = ["draw_look_contours", "look_contour"]

_TIER_SCALE = {0: 0.5, 1: 1.0, 2: 2.0}


def look_contour(look: Mapping[str, Any] | None) -> Mapping[str, Any] | None:
    """The look's contour spec, or ``None`` (the map is drawn as its kind and toggle always did)."""
    spec = (look or {}).get("contour")
    return spec if spec else None


def draw_look_contours(
    ax: Any,
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    z: NDArray[np.float64],
    spec: Mapping[str, Any],
    colors: Colormap | str,
    span: tuple[float, float],
    look: Mapping[str, Any] | None,
    heat: Any,
) -> Any:
    """Draw the fills and lines of ``spec`` on ``ax`` and return what the colour bar reads: ``heat``
    (the pcolormesh) when there is one, else a plain colour mapper over the same ramp and range."""
    colors = colormaps[colors] if isinstance(colors, str) else colors
    levels = np.asarray(spec["levels"], dtype=float)
    tiers = [int(t) for t in spec["tiers"]]
    if levels.size != len(tiers):
        raise ValueError("contour levels and tiers must have the same length")
    if levels.size > 1 and not np.all(np.diff(levels) > 0):
        raise ValueError("contour levels must be strictly increasing")
    centre = (look or {}).get("centre")
    norm: Normalize = (
        TwoSlopeNorm(vcenter=float(centre), vmin=span[0], vmax=span[1])
        if centre is not None and span[0] < float(centre) < span[1]
        else Normalize(vmin=span[0], vmax=span[1])
    )
    kind = spec["kind"]
    xlim, ylim = ax.get_xlim(), ax.get_ylim()
    if kind in ("filled", "filledLines"):
        ax.contourf(x, y, z, levels=levels, cmap=colors, norm=norm)
    if kind in ("heatLines", "filledLines", "lines"):
        width = float(spec.get("width", 1.0))
        widths = [width * _TIER_SCALE.get(t, 1.0) for t in tiers]
        pattern = spec.get("dash")
        styles: Any = (
            [(0.0, tuple(d / w for d in pattern)) for w in widths] if pattern else "solid"
        )
        colour = spec.get("colour")
        kw: dict[str, Any] = (
            {"colors": colour} if colour else {"cmap": colors, "norm": norm}
            if spec.get("palette")
            else {"colors": "black"}
        )
        cs = ax.contour(x, y, z, levels=levels, linewidths=widths, linestyles=styles, **kw)
        texts = spec.get("label_text")
        if texts:
            keep = [i for i, t in enumerate(texts) if t]
            if keep:
                ax.clabel(
                    cs,
                    levels=[float(levels[i]) for i in keep],
                    fmt={float(levels[i]): str(texts[i]) for i in keep},
                    inline=True,
                    fontsize=spec.get("label_size_pt") or 7.5,
                    colors=spec.get("label_colour"),
                )
    if heat is not None:
        ax.set_xlim(xlim)
        ax.set_ylim(ylim)
        return heat
    mapper = ScalarMappable(norm=norm, cmap=colors)
    mapper.set_array([])
    return mapper
