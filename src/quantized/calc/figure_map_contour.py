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
from matplotlib.colors import BoundaryNorm, Colormap, ListedColormap, Normalize, TwoSlopeNorm
from matplotlib.ticker import MaxNLocator
from numpy.typing import NDArray

from quantized.calc.figure_clabel import label_contours

__all__ = ["band_bar_kwargs", "draw_look_contours", "look_contour", "style_band_bar"]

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
    bands = None
    if kind in ("filled", "filledLines"):
        edges = np.asarray(spec.get("fill_levels") or [], dtype=float)
        if edges.size < 2 or not np.all(np.diff(edges) > 0):
            raise ValueError("a filled contour needs increasing band edges")
        bands = ax.contourf(x, y, z, levels=edges, cmap=colors, norm=norm)
    if kind in ("heatLines", "filledLines", "lines"):
        width = float(spec.get("width", 1.0))
        widths = [width * _TIER_SCALE.get(t, 1.0) for t in tiers]
        dashes = spec.get("dashes")
        styles: Any = (
            [
                (0.0, tuple(d / w for d in dash)) if dash else "solid"
                for dash, w in zip(dashes, widths, strict=True)
            ]
            if dashes
            else "solid"
        )
        colour = spec.get("colour")
        kw: dict[str, Any] = (
            {"colors": colour} if colour else {"cmap": colors, "norm": norm}
            if spec.get("palette")
            else {"colors": "black"}
        )
        cs = ax.contour(
            x, y, z, levels=levels, linewidths=widths, linestyles=styles,
            alpha=float(spec.get("alpha", 1.0)), **kw,
        )
        texts = spec.get("label_text")
        if texts:
            keep = [i for i, t in enumerate(texts) if t]
            if keep:
                label_contours(
                    ax,
                    cs,
                    levels=[float(levels[i]) for i in keep],
                    fmt={float(levels[i]): str(texts[i]) for i in keep},
                    inline=True,
                    fontsize=spec.get("label_size_pt") or 7.5,
                    colors=spec.get("label_colour"),
                )
    ax.set_xlim(xlim)
    ax.set_ylim(ylim)
    if bands is not None:
        return band_mappable(spec, colors, norm, span)  # the colour bar shows the bands
    if heat is not None:
        return heat
    mapper = ScalarMappable(norm=norm, cmap=colors)
    mapper.set_array([])
    return mapper


def band_mappable(
    spec: Mapping[str, Any], colors: Colormap, norm: Normalize, span: tuple[float, float]
) -> ScalarMappable:
    """What a filled kind's colour bar reads.

    Its bands, cut to the colour range ``span`` (a typed range may be narrower than the data the
    bands fill), each in the colour the map's band has."""
    edges = [float(e) for e in spec["fill_levels"]]
    cuts = [span[0], *[e for e in edges if span[0] < e < span[1]], span[1]]
    shades = []
    for a, b in zip(cuts[:-1], cuts[1:], strict=True):
        mid = (a + b) / 2
        if not edges[0] <= mid <= edges[-1]:  # beyond the data: no band, as on the canvas
            shades.append((1.0, 1.0, 1.0, 0.0))
            continue
        k = max(0, min(len(edges) - 2, int(np.searchsorted(edges, mid) - 1)))
        shades.append(colors(norm(0.5 * (edges[k] + edges[k + 1]))))
    mapper = ScalarMappable(norm=BoundaryNorm(cuts, len(shades)), cmap=ListedColormap(shades))
    mapper.set_array([])
    mapper.qz_band = True  # type: ignore[attr-defined]  # a banded bar: not re-normed, spaced by value
    return mapper


def band_bar_kwargs(mappable: Any) -> dict[str, Any]:
    """The extra ``colorbar`` arguments of a banded bar (bands as wide as their values)."""
    return {"spacing": "proportional"} if getattr(mappable, "qz_band", False) else {}


def _round_ticks(cb: Any) -> None:
    """A banded page scale's bar is read at round values, as on screen: its band edges, which
    matplotlib ticks by default, may number hundreds."""
    lo, hi = cb.mappable.norm.boundaries[0], cb.mappable.norm.boundaries[-1]
    ticks = [float(t) for t in MaxNLocator(5).tick_values(lo, hi) if lo <= t <= hi]
    cb.set_ticks(ticks, labels=[f"{t:g}".replace("-", "\u2212") for t in ticks])
    cb.ax.minorticks_off()


def style_band_bar(cb: Any, spec: Mapping[str, Any] | None) -> None:
    """Tick a filled kind's colour bar at the major levels the canvas ticks, with its texts."""
    if getattr(cb.mappable, "qz_page_band", False):
        _round_ticks(cb)
        return
    if not spec or not spec.get("fill_levels") or not getattr(cb.mappable, "qz_band", False):
        return
    bounds = cb.mappable.norm.boundaries
    keep = [
        (float(t), str(text))
        for t, text in zip(
            spec.get("bar_ticks") or [], spec.get("bar_tick_text") or [], strict=False
        )
        if bounds[0] <= t <= bounds[-1]  # a tick past the colour range would stretch the bar
    ]
    if keep:
        cb.set_ticks([t for t, _ in keep], labels=[text for _, text in keep])
