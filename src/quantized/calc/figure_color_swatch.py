"""The legend swatch of a coloured curve (wave 53).

One rule for the canvas (``components/Stage/LegendSample`` through ``lib/colorSwatch.ts``) and the
export: no line, the curve's glyph (its shape and size, open when its inside is open) in the TOP
colour of the curve's colour scale. Why: a coloured curve has no single colour; its row has to name
the symbol, and the colour at the top of the key is the one end a reader can tie to the colour bar
(Origin shows the symbol in the curve's colour-map look the same way). A curve with no size and no
shape chosen gets a plain disc.

``own_swatch`` turns the scatter's collection into a ``ColourPoints``, whose legend handler draws
the glyph; the class is registered once with matplotlib's default handler map, so every way the
legend is built (one axes, a figure with twins, an explicit handle list) reaches it.

Pure layer: mutates the passed matplotlib artist.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from quantized.calc.figure_colorscatter import MARKER_CODES
from quantized.heavy_import import heavy_imports

__all__ = ["own_swatch", "top_colour"]

_SWATCH_ATTR = "_qz_colour_swatch"
_cls: type | None = None


def top_colour(spec: Mapping[str, Any]) -> str:
    """The colour at the top of the curve's scale (its last stop, or the named colormap's end)."""
    stops = spec.get("color_stops")
    if isinstance(stops, (list, tuple)) and stops:
        return str(stops[-1])
    with heavy_imports("matplotlib", "matplotlib.colors"):
        import matplotlib
        from matplotlib.colors import to_hex

    try:
        return str(to_hex(matplotlib.colormaps[str(spec.get("colormap") or "viridis")](1.0)))
    except KeyError:
        return str(to_hex(matplotlib.colormaps["viridis"](1.0)))


def _class() -> type:
    global _cls
    if _cls is None:
        with heavy_imports(
            "matplotlib.collections",
            "matplotlib.legend",
            "matplotlib.legend_handler",
            "matplotlib.lines",
        ):
            from matplotlib.collections import PathCollection
            from matplotlib.legend import Legend
            from matplotlib.legend_handler import HandlerBase
            from matplotlib.lines import Line2D

        class ColourPoints(PathCollection):
            pass

        class _Handler(HandlerBase):
            def create_artists(
                self,
                legend: Any,
                orig_handle: Any,
                xdescent: float,
                ydescent: float,
                width: float,
                height: float,
                fontsize: float,
                trans: Any,
            ) -> list[Any]:
                code, colour, size, hollow = getattr(orig_handle, _SWATCH_ATTR)
                glyph = Line2D(
                    [xdescent + width / 2],
                    [ydescent + height / 2],
                    linestyle="none",
                    marker=code,
                    markersize=size,
                    markeredgecolor=colour,
                    markeredgewidth=1.5,
                    markerfacecolor="none" if hollow else colour,
                )
                glyph.set_transform(trans)
                return [glyph]

        ColourPoints.__name__ = "PathCollection"  # the group name the SVG writer gives the points
        Legend.update_default_handler_map({ColourPoints: _Handler()})
        _cls = ColourPoints
    return _cls


def own_swatch(out: Any, spec: Mapping[str, Any], top: str | None = None) -> None:
    """Give the coloured curve's legend row the rule above."""
    if not hasattr(out, "get_offsets"):
        return
    on = bool(spec.get("marker"))  # a size and a shape count only with markers on, as on the canvas
    shape = spec.get("marker_shape") if on else None
    code = MARKER_CODES.get(shape, "o") if isinstance(shape, str) else "o"
    size = min(9.0, max(4.0, float(spec.get("marker_size") or 5.0))) if on else 5.0
    out.__class__ = _class()
    hollow = spec.get("marker_fill") == "hollow"
    setattr(out, _SWATCH_ATTR, (code, top or top_colour(spec), size, hollow))
