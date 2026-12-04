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
from typing import Any

from quantized.calc.figure_legend_look import look_kwargs, style_look, validate_legend_look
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


def draw_more_legends(
    ax: Any,
    handles: Sequence[Any],
    slots: Sequence[int | None],
    more: Sequence[Mapping[str, Any]],
    font: Mapping[str, Any],
    kw: Mapping[str, Any],
) -> list[Any]:
    """Add one legend to ``ax`` for each entry of ``more``; the drawn legends, in order."""
    with heavy_imports("matplotlib.legend"):
        from matplotlib.legend import Legend
    host = getattr(ax, "real", ax)
    drawn: list[Any] = []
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
            **look_kwargs(entry, len(listed)),
        }
        if entry.get("title"):
            opts["title"] = str(entry["title"])
            opts["alignment"] = "left"
        legend = Legend(host, listed, [h.get_label() for h in listed], **opts)
        setattr(legend, MORE_ATTR, True)
        for text in [*legend.get_texts(), legend.get_title()]:
            if font.get("bold"):
                text.set_fontweight("bold")
            if font.get("italic"):
                text.set_fontstyle("italic")
        style_look(legend, entry)
        host.add_artist(legend)
        drawn.append(legend)
    return drawn
