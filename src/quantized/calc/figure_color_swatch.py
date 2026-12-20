"""The legend swatch of a coloured curve (wave 53).

One rule for the canvas (``components/Stage/LegendSample`` through ``lib/colorSwatch.ts``) and the
export: no line, the curve's glyph (its shape and size, open when its inside is open) in the
legend's own TEXT colour. Why: a coloured curve has no single colour, so its row names the glyph and
the colour key or bar explains the colours; a colour taken from the scale (its top end is pale
yellow for viridis) can vanish on the paper. The text colour follows a chosen legend text colour and
a dark style on both sides. A curve with no size and no shape chosen gets a plain disc.

``own_swatch`` turns the scatter's collection into a ``ColourPoints``, whose legend handler draws
the glyph; the class is registered once with matplotlib's default handler map, so every way the
legend is built (one axes, a figure with twins, an explicit handle list) reaches it. The glyph
reads the text colour when it is drawn, after the legend look has coloured the texts.

Pure layer: mutates the passed matplotlib artist.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from quantized.calc.figure_colorscatter import MARKER_CODES
from quantized.calc.figure_legend_name import legend_name
from quantized.heavy_import import heavy_imports

__all__ = ["own_swatch"]

_SWATCH_ATTR = "_qz_colour_swatch"
_cls: type | None = None


def _class() -> type:
    global _cls
    if _cls is None:
        with heavy_imports(
            "matplotlib",
            "matplotlib.collections",
            "matplotlib.legend",
            "matplotlib.legend_handler",
            "matplotlib.lines",
        ):
            import matplotlib
            from matplotlib.collections import PathCollection
            from matplotlib.legend import Legend
            from matplotlib.legend_handler import HandlerBase
            from matplotlib.lines import Line2D

        class ColourPoints(PathCollection):
            pass

        class _Glyph(Line2D):
            """A legend glyph that takes its row's text colour when it is drawn."""

            qz_row: tuple[Any, str, bool]

            def draw(self, renderer: Any) -> None:
                legend, label, hollow = self.qz_row
                colour = matplotlib.rcParams["text.color"]
                for text in legend.get_texts():
                    if text.get_text() == label:
                        colour = text.get_color()
                        break
                self.set_markeredgecolor(colour)
                self.set_markerfacecolor("none" if hollow else colour)
                super().draw(renderer)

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
                code, size, hollow = getattr(orig_handle, _SWATCH_ATTR)
                glyph = _Glyph(
                    [xdescent + width / 2],
                    [ydescent + height / 2],
                    linestyle="none",
                    marker=code,
                    markersize=size,
                    markeredgewidth=1.5,
                )
                glyph.qz_row = (legend, legend_name(orig_handle), hollow)
                glyph.set_transform(trans)
                return [glyph]

        ColourPoints.__name__ = "PathCollection"  # the group name the SVG writer gives the points
        Legend.update_default_handler_map({ColourPoints: _Handler()})
        _cls = ColourPoints
    return _cls


def own_swatch(out: Any, spec: Mapping[str, Any]) -> None:
    """Give the coloured curve's legend row the rule above."""
    if not hasattr(out, "get_offsets"):
        return
    on = bool(spec.get("marker"))  # a size and a shape count only with markers on, as on the canvas
    shape = spec.get("marker_shape") if on else None
    code = MARKER_CODES.get(shape, "o") if isinstance(shape, str) else "o"
    size = min(9.0, max(4.0, float(spec.get("marker_size") or 5.0))) if on else 5.0
    out.__class__ = _class()
    hollow = spec.get("marker_fill") == "hollow"
    setattr(out, _SWATCH_ATTR, (code, size, hollow))
