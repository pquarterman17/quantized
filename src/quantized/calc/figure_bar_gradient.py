"""A bar filled with a colour map, on the export (the twin of ``frontend/src/lib/barGradient.ts``).

Wire key ``fill_gradient``: ``{"dir": 0..7, "stops": "<256 x rrggbb>"}`` (an imported Origin plot
whose Pattern > Fill is a colour map, ledger F-1360). The ramp lies over each bar's OWN box, entry
0 at the screen top for direction 0 whatever the sign of the bar; ``tests/fixtures/wire/
bar_gradient.json`` pins this table and the canvas against each other::

    dir 0  t = v          1  1 - v          2  u          3  1 - u
        4  (u + v) / 2    5  (1 - u + v) / 2
        6  |1 - 2v|       7  1 - |1 - 2v|        (u, v: 0 at the bar's left / top)

A bad value is dropped, never a 422: the key reads as absent.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = [
    "DIRECTIONS",
    "GRADIENT_ATTR",
    "Gradient",
    "draw_gradient",
    "gradient_handler_map",
    "ramp_t",
    "read_gradient",
]

DIRECTIONS = 8
_STOPS = re.compile(r"^(?:[0-9a-fA-F]{6}){2,256}$")
# on a shaded bar patch: its legend swatch draws the same ramp (:func:`gradient_handler_map`)
GRADIENT_ATTR = "_qz_gradient"
_SIZE = 96  # the ramp picture's side, in pixels (resampled to the bar)

Gradient = tuple[int, tuple[tuple[int, int, int], ...]]  # (direction, the map's colours)


def read_gradient(spec: Mapping[str, Any] | None) -> Gradient | None:
    """The validated ``fill_gradient`` of a series style, or ``None``."""
    raw = (spec or {}).get("fill_gradient")
    if not isinstance(raw, Mapping):
        return None
    d, stops = raw.get("dir"), raw.get("stops")
    if isinstance(d, bool) or not isinstance(d, int) or not 0 <= d < DIRECTIONS:
        return None
    if not isinstance(stops, str) or not _STOPS.match(stops):
        return None
    colours = tuple(
        (int(stops[i : i + 2], 16), int(stops[i + 2 : i + 4], 16), int(stops[i + 4 : i + 6], 16))
        for i in range(0, len(stops), 6)
    )
    return d, colours


def ramp_t(direction: int, u: float, v: float) -> float:
    """The map position (0..1) at ``(u, v)`` of the bar's box, 0 at its left and top."""
    table = (
        v,
        1 - v,
        u,
        1 - u,
        (u + v) / 2,
        (1 - u + v) / 2,
        abs(1 - 2 * v),
        1 - abs(1 - 2 * v),
    )
    return float(table[direction])


def _picture(gradient: Gradient) -> Any:
    with heavy_imports("numpy"):
        import numpy as np
    d, colours = gradient
    table = np.asarray(colours, dtype=float) / 255.0
    pos = (np.arange(_SIZE) + 0.5) / _SIZE
    u, v = np.meshgrid(pos, pos)  # row 0 is the top
    t = np.vectorize(lambda a, b: ramp_t(d, a, b))(u, v)
    return table[np.rint(t * (len(colours) - 1)).astype(int)]


def draw_gradient(ax: Any, bar: Any, gradient: Gradient) -> Any:
    """Paint ``bar`` (a rectangle patch of ``ax``) with ``gradient`` under its edge: an image that
    follows the bar's box through the axes' transform (a log axis and a swapped axis included).
    The bar's own face is left to the caller (``none``). Returns the image artist."""
    with heavy_imports("matplotlib.image", "matplotlib.transforms"):
        from matplotlib.image import BboxImage
        from matplotlib.transforms import Bbox

    def box(_renderer: Any = None) -> Any:
        x0, y0 = bar.get_x(), bar.get_y()
        x1, y1 = x0 + bar.get_width(), y0 + bar.get_height()
        (a, b), (c, d) = ax.transData.transform([(x0, y0), (x1, y1)])
        return Bbox.from_extents(min(a, c), min(b, d), max(a, c), max(b, d))

    image = BboxImage(box, origin="upper", interpolation="bilinear", zorder=bar.get_zorder() - 0.01)
    image.set_data(_picture(gradient))
    ax.add_artist(image)
    setattr(bar, GRADIENT_ATTR, gradient)
    return image


def _shaded(handle: Any) -> Gradient | None:
    patches = getattr(handle, "patches", None)
    return getattr(patches[0], GRADIENT_ATTR, None) if patches else None


def gradient_handler_map(handles: Any) -> dict[Any, Any]:
    """``{BarContainer: handler}`` when a bar of ``handles`` is shaded, else ``{}``. Origin's legend
    swatch holds the bar's own ramp over the swatch's box, same direction and stops (F-1440:
    fitted on 40 of its specimens, rms 0.6 to 8 of 255), the pattern lines and the border over
    it: the handler draws the plain bar swatch (face ``none``, hatch, edge) with the ramp image
    under it."""
    if not any(_shaded(h) is not None for h in handles):
        return {}
    with heavy_imports(
        "matplotlib.container",
        "matplotlib.image",
        "matplotlib.legend_handler",
        "matplotlib.transforms",
    ):
        from matplotlib.container import BarContainer
        from matplotlib.image import BboxImage
        from matplotlib.legend_handler import HandlerPatch, update_from_first_child
        from matplotlib.transforms import Bbox, TransformedBbox

    class _Handler(HandlerPatch):
        def create_artists(self, *args: Any, **kwargs: Any) -> list[Any]:
            legend, orig_handle, xdescent, ydescent, width, height, fontsize, trans = args
            arts = list(super().create_artists(*args, **kwargs))
            gradient = _shaded(orig_handle)
            if gradient is None:
                return arts
            box = TransformedBbox(Bbox.from_bounds(-xdescent, -ydescent, width, height), trans)
            image = BboxImage(box, origin="upper", interpolation="bilinear")
            image.set_data(_picture(gradient))
            return [image, *arts]

    return {BarContainer: _Handler(update_func=update_from_first_child)}
