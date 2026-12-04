"""A colour-by series' own colour scale in the export (wave 53, Origin's Symbol > Color Map).

``lib/colorScale.ts`` resolves the user's choices (a palette, own stops, a fixed range, levels,
colours above, below and for missing values, the key's title and visibility) and sends them as
``series_styles[].color_scale``: ``stops`` (33 evenly spaced ``#rrggbb`` colours of the ramp),
``min``, ``max``, ``levels``, ``under``, ``over``, ``bad``, ``show``, ``title``.

:func:`scale_spec` validates the record against the column and turns it into the keys the P1.4
gradient path already draws (``color_stops``, ``color_lim``) plus ``color_levels`` /
``color_under`` / ``color_over`` / ``color_bad``; :func:`scale_colors` ports
``colorScale.scaleRgb``; :func:`scale_mappable` builds the colour bar's mappable.
``tests/fixtures/wire/color_scale.json`` pins the canvas and this module to the same colours. A
series with no ``color_scale`` takes none of this and is drawn as before.

Pure layer: no fastapi/pydantic imports.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_colorscatter import _sample, gradient_colors
from quantized.heavy_import import heavy_imports

__all__ = ["scale_colors", "scale_mappable", "scale_spec"]

_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_EXTRAS = ("color_levels", "color_under", "color_over", "color_bad", "color_centre")


def _num(v: Any) -> float | None:
    return (
        float(v)
        if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
        else None
    )


def _hex(v: Any) -> str | None:
    return v.lower() if isinstance(v, str) and _HEX.match(v) else None


def scale_spec(scale: Any, z: NDArray[np.float64]) -> dict[str, Any] | None:
    """The gradient keys of a valid ``color_scale`` over the column ``z``.

    ``None`` (the older colormap rule) when the record is not valid, or the column has no finite
    value and no fixed range."""
    if not isinstance(scale, Mapping):
        return None
    stops = scale.get("stops")
    if not isinstance(stops, (list, tuple)) or len(stops) < 2 or not all(_hex(s) for s in stops):
        return None
    fin = z[np.isfinite(z)]
    lo, hi = _num(scale.get("min")), _num(scale.get("max"))
    if lo is not None and hi is not None and lo >= hi:
        lo = hi = None
    if lo is None and fin.size:
        lo = float(fin.min())
    if hi is None and fin.size:
        hi = float(fin.max())
    if lo is None or hi is None:
        return None
    out: dict[str, Any] = {
        "color_stops": [s.lower() for s in stops],
        "color_lim": [lo, hi],
        "colorbar": scale.get("show") is not False,
    }
    if (centre := _num(scale.get("centre"))) is not None and lo < centre < hi:
        out["color_centre"] = centre
    levels = scale.get("levels")
    if isinstance(levels, int) and not isinstance(levels, bool) and 2 <= levels <= 64:
        out["color_levels"] = levels
    for src, dst in (("under", "color_under"), ("over", "color_over"), ("bad", "color_bad")):
        if (c := _hex(scale.get(src))) is not None:
            out[dst] = c
    if isinstance(scale.get("title"), str) and scale["title"].strip():
        out["colorbar_label"] = scale["title"][:200]
    return out


def _position(v: float, lo: float, hi: float, centre: float | None) -> float:
    """The value's place 0..1 on the ramp: linear, or two linear halves around ``centre``
    (``mapLook.rampPosition``); a degenerate range reads 0."""
    if hi <= lo:
        return 0.0
    if centre is None or not lo < centre < hi:
        t = (v - lo) / (hi - lo)
    elif v <= centre:
        t = 0.5 * (v - lo) / (centre - lo)
    else:
        t = 0.5 + 0.5 * (v - centre) / (hi - centre)
    return min(1.0, max(0.0, t))


def with_scale(spec: Mapping[str, Any], z: NDArray[np.float64]) -> Mapping[str, Any]:
    """``spec`` with its valid ``color_scale`` turned into the gradient keys.

    The column's name becomes the key's title. Every draw of a colour-by series starts here, so
    the flat plot and the axis-break panels read one rule."""
    own = scale_spec(spec.get("color_scale"), z)
    if own is None:
        return spec
    out = {**spec, **own}
    if not out.get("colorbar_label") and out.get("color_label"):
        out["colorbar_label"] = str(out["color_label"])
    return out


def scale_colors(
    z: NDArray[np.float64], lo: float, hi: float, stops_hex: Sequence[str], spec: Mapping[str, Any]
) -> list[str | None]:
    """Each value's hex fill under the spec's scale (``colorScale.scaleRgb``).

    ``None`` for a missing value with no missing colour (the point is not drawn); the colour
    under / over beyond an end; a level's colour when there are levels; else the ramp at the
    value's place. A spec with none of the extras reads exactly as :func:`gradient_colors`."""
    if not any(k in spec for k in _EXTRAS):
        return gradient_colors(z, lo, hi, stops_hex)
    stops = [(int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16)) for s in stops_hex]
    levels = spec.get("color_levels")
    under, over, bad = spec.get("color_under"), spec.get("color_over"), spec.get("color_bad")
    out: list[str | None] = []
    for v in z:
        fv = float(v)
        if not math.isfinite(fv):
            out.append(bad)
        elif fv < lo and under:
            out.append(under)
        elif fv > hi and over:
            out.append(over)
        else:
            t = _position(fv, lo, hi, spec.get("color_centre"))
            if levels:
                k = min(levels - 1, math.floor(t * levels))
                t = 0.5 if levels == 1 else k / (levels - 1)
            out.append("#{:02x}{:02x}{:02x}".format(*_sample(stops, t)))
    return out


def scale_mappable(
    spec: Mapping[str, Any], lo: float, hi: float, stops_hex: Sequence[str]
) -> tuple[Any, str]:
    """The colour bar's mappable (bands, colours under / over) and ``extend``."""
    with heavy_imports("matplotlib.cm", "matplotlib.colors"):
        from matplotlib.cm import ScalarMappable
        from matplotlib.colors import (
            LinearSegmentedColormap,
            ListedColormap,
            Normalize,
            TwoSlopeNorm,
        )
    levels = spec.get("color_levels")
    if levels:
        bands = []
        for k in range(levels):
            t = 0.5 if levels == 1 else k / (levels - 1)
            bands.append(
                "#{:02x}{:02x}{:02x}".format(
                    *_sample(
                        [(int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16)) for s in stops_hex], t
                    )
                )
            )
        cmap: Any = ListedColormap(bands, name="qz_levels")
    else:
        cmap = LinearSegmentedColormap.from_list("qz_gradient", list(stops_hex))
    under, over = spec.get("color_under"), spec.get("color_over")
    if under or over:
        cmap = cmap.with_extremes(
            **({"under": under} if under else {}), **({"over": over} if over else {})
        )
    extend = "both" if under and over else "min" if under else "max" if over else "neither"
    centre = spec.get("color_centre")
    if centre is not None and lo < centre < hi:
        norm: Any = TwoSlopeNorm(vcenter=centre, vmin=lo, vmax=hi)
    else:
        norm = Normalize(vmin=lo, vmax=hi if hi > lo else lo + 1.0)
    mappable = ScalarMappable(norm=norm, cmap=cmap)
    return mappable, extend
