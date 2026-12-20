"""The legends after the first, on export (``overrides["text_fonts"]["legend"]["more"]``).

The canvas draws a legend after the first as its own box (``Stage/MoreLegends.tsx``): at a place
given as a fraction of the plot frame, with its own title and look, listing the curves it names.
The request carries each as::

    {"at": [0.04, 0.24], "title": "Second", "rows": [2, 0], <the look keys of figure_legend_look>}

``at`` is the box's top-left as AXES fractions (x right, y DOWN, as the canvas stores it);
``rows`` are display slots (positions in the request's series list), in the order the box lists
them. Size, bold and italic come from the first legend's font (``text_fonts.legend``), as on the
canvas. The box is a ``Legend`` of its own added to the axes, so the first legend stays
``ax.get_legend()``. A box with no row that was drawn draws nothing. Pure layer.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from functools import cache
from typing import Any

from quantized.calc.figure_legend_clear import clear_offsets
from quantized.calc.figure_legend_keep import keep_anchor
from quantized.calc.figure_legend_look import look_kwargs, style_look, validate_legend_look
from quantized.calc.figure_legend_name import legend_name
from quantized.calc.figure_legend_swatch import swatch_kwargs
from quantized.heavy_import import heavy_imports

__all__ = ["MORE_ATTR", "draw_more_legends", "validate_more_legends"]

MORE_ATTR = (
    "_qz_more_legend"  # marks a legend of this kind: the first legend's look must not restyle it
)
MAX_MORE = 6


def validate_more_legends(more: Any) -> None:
    """Raise ``ValueError`` on a malformed ``more`` list; keys it does not read are ignored."""
    if more is None:
        return
    if not isinstance(more, Sequence) or isinstance(more, str) or len(more) > MAX_MORE:
        raise ValueError(f"legend more must be a list of at most {MAX_MORE} legends")
    for entry in more:
        if not isinstance(entry, Mapping):
            raise ValueError("each further legend must be a map")
        at = entry.get("at")
        if not (
            isinstance(at, Sequence)
            and len(at) == 2
            and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in at)
        ):
            raise ValueError("a further legend needs an `at` pair")
        title = entry.get("title")
        if title is not None and not (isinstance(title, str) and len(title) <= 200):
            raise ValueError("a further legend title must be a short text")
        validate_legend_look(entry)


_GAP_PT = 4.5  # the canvas's 6 px gap between legends, in points


@cache
def _clearing_legend() -> Any:
    """``Legend`` that, when drawn, steps clear of the legends before it (``figure_legend_clear``).

    The measuring happens at DRAW time with the renderer, so a later layout (``tight_layout``, a
    font the request resized) is already in place. The stored place (``_qz_at``, axes fractions
    x right, y down) never changes; only where the box is drawn."""
    with heavy_imports("matplotlib.legend"):
        from matplotlib.legend import Legend

    class ClearingLegend(Legend):
        _qz_at: tuple[float, float]
        _qz_before: list[Any]

        def draw(self, renderer: Any) -> None:
            ax: Any = self.parent
            fx, fy = self._qz_at
            anchor = (fx, 1.0 - fy)
            self.set_bbox_to_anchor(anchor, ax.transAxes)
            frame = ax.get_window_extent(renderer)
            earlier = [lg for lg in self._qz_before if lg.get_visible() and lg.axes is not None]
            if earlier:
                height = self.figure.bbox.height

                def down(e: Any) -> tuple[float, float, float, float]:
                    return (e.x0, height - e.y1, e.width, e.height)

                boxes = [down(lg.get_window_extent(renderer)) for lg in earlier]
                boxes.append(down(self.get_window_extent(renderer)))
                gap = _GAP_PT / 72.0 * self.figure.dpi
                dx, dy = clear_offsets(boxes, down(frame), gap)[-1]
                if dx or dy:
                    anchor = (fx + dx / frame.width, 1.0 - fy - dy / frame.height)
                    self.set_bbox_to_anchor(anchor, ax.transAxes)
            kept = keep_anchor(self, renderer, frame, anchor)  # never over the frame line
            if kept != anchor:
                self.set_bbox_to_anchor(kept, ax.transAxes)
            super().draw(renderer)

    return ClearingLegend


def draw_more_legends(
    ax: Any,
    handles: Sequence[Any],
    slots: Sequence[int | None],
    more: Sequence[Mapping[str, Any]],
    font: Mapping[str, Any],
    kw: Mapping[str, Any],
) -> list[Any]:
    """Add one legend to ``ax`` for each entry of ``more``; the drawn legends, in order."""
    clearing = _clearing_legend()
    host = getattr(ax, "real", ax)
    drawn: list[Any] = []
    before: list[Any] = [lg for lg in [host.get_legend()] if lg is not None]
    for entry in more:
        wanted = [int(s) for s in entry.get("rows", ())]
        listed = [handles[k] for s in wanted for k in range(len(handles)) if slots[k] == s]
        if not listed:
            continue
        fx, fy = (float(v) for v in entry["at"])
        opts: dict[str, Any] = {
            "frameon": kw.get("frameon", False),
            "fontsize": font.get("size", kw.get("fontsize")),
            "loc": "upper left",
            "bbox_to_anchor": (fx, 1.0 - fy),
            "bbox_transform": host.transAxes,
            "borderaxespad": 0.0,  # the corner IS the place
            **look_kwargs(entry, len(listed)),
            **swatch_kwargs(listed),
        }
        if entry.get("title"):
            opts["title"] = str(entry["title"])
            opts["alignment"] = "left"
        legend = clearing(host, listed, [legend_name(h) for h in listed], **opts)
        legend._qz_at = (fx, fy)
        legend._qz_before = list(before)  # the legends drawn before this one
        setattr(legend, MORE_ATTR, True)
        for text in [*legend.get_texts(), legend.get_title()]:
            if font.get("bold"):
                text.set_fontweight("bold")
            if font.get("italic"):
                text.set_fontstyle("italic")
        style_look(legend, entry)
        host.add_artist(legend)
        drawn.append(legend)
        before.append(legend)
    return drawn
