"""One start and one length for every legend swatch, and a readable height for a thick line.

The canvas legend (``frontend/src/components/Stage/LegendSample.tsx``) draws a line swatch from
one x to another with its width capped at :data:`MAX_LINE_PT` (4 px, which the export reads as
points), and a bar swatch as a filled box. matplotlib's line handle instead draws the line at its
full width with *projecting* caps: a line of width ``w`` sticks out ``w / 2`` past each end of the
handle box, so an 8 pt line reads as a bar wider than its neighbours, and a box beside a thin line
looks shorter and offset.

:func:`swatch_kwargs` answers the ``handler_map`` for ``ax.legend`` and ONLY when a legend needs it
(a line wider than the cap, or lines listed beside boxes); every other legend gets no key, so its
export is byte-identical to before. Pure layer: matplotlib is imported inside the function.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_bar_gradient import gradient_handler_map
from quantized.heavy_import import heavy_imports

__all__ = ["MAX_LINE_PT", "swatch_kwargs"]

MAX_LINE_PT = 4.0  # the canvas swatch's stroke cap (`LegendSample`: `Math.min(4, width)`)


def _is_line(handle: Any) -> bool:
    with heavy_imports("matplotlib.lines"):
        from matplotlib.lines import Line2D

    return isinstance(handle, Line2D) and handle.get_linestyle() not in ("None", "none", "", " ")


def _is_box(handle: Any) -> bool:
    with heavy_imports("matplotlib.patches"):
        from matplotlib.patches import Patch

    return isinstance(handle, Patch) or hasattr(handle, "patches")  # a bar container


def swatch_kwargs(handles: Sequence[Any]) -> dict[str, Any]:
    """``{"handler_map": ...}`` that draws the lines of ``handles`` from the box's left edge to its
    right edge (butt caps) with a width of at most :data:`MAX_LINE_PT`; empty when no line is too
    thick and no line is listed beside a box. A bar shaded by a colour map or a lightness ramp
    adds the handler that draws its ramp in the swatch (``figure_bar_gradient``)."""
    shaded = gradient_handler_map(handles)
    lines = [h for h in handles if _is_line(h)]
    if not lines:
        return {"handler_map": shaded} if shaded else {}
    thick = any(float(h.get_linewidth()) > MAX_LINE_PT for h in lines)
    if not thick and not any(_is_box(h) for h in handles):
        return {"handler_map": shaded} if shaded else {}
    with heavy_imports("matplotlib.legend_handler", "matplotlib.lines"):
        from matplotlib.legend_handler import HandlerLine2D
        from matplotlib.lines import Line2D

    class _Handler(HandlerLine2D):
        def create_artists(self, *args: Any, **kwargs: Any) -> list[Any]:
            arts = super().create_artists(*args, **kwargs)
            for art in arts:
                if isinstance(art, Line2D) and art.get_linestyle() not in ("None", "none"):
                    art.set_solid_capstyle("butt")
                    art.set_dash_capstyle("butt")
                    art.set_linewidth(min(float(art.get_linewidth()), MAX_LINE_PT))
            return list(arts)

    return {"handler_map": {**shaded, Line2D: _Handler()}}
