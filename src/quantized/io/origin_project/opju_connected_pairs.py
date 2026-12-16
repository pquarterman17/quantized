"""A box layer that joins its rows' points, dots only, is the app's N-column paired plot (F-1236).

``Degree of impact ...`` Graph1 plots columns C, D, E as plot 206 with the box type "dots" and
``ShowDataLine`` on (``opju_box_connect``, F-1230): Origin draws one line per row through the
three columns and no box (its saved preview). The sheet signals leave all three out (C is
X-designated: ``y_is_x_column``; D and E ride on it: ``plot_type_not_drawn``), and the earlier note
(F-1091) could not tell the page from a column chart. With the flag read, the omitted columns come
back as ONE ``paired`` plot of the book's columns in order (``StatPicks.pairedMore``, F-1090),
each with the marker its own curve record decoded (shape, size, colour: ``opju_pair_look`` keeps
the curve with its omission note), the legend text the file holds for it, and the page's connect
line (``figure["pair_line"]`` = ``{"width": pt, "color": "#RRGGBB"}``, ``opju_box_connect_line``).

Only the exact shape is restored: no curve drawn, every note of one book with the reason
``y_is_x_column`` first and ``plot_type_not_drawn`` after, at least two columns, the layer's box
type dots-only, its switch on and its connect line a plain solid one of a known colour (an
automatic or colour-map line, Graph306 layer 1's per-row colours and Graph125's group colours,
is Origin-side state: those pages keep their omission). Anything else keeps it too.

An empty Y title is Origin's automatic one (``%(?Y)``: the first column's long name, resolved by
``opju_auto_titles``) unless the layer hides it. The key kept with every omission note is removed
from every figure here.

Pure library: figures and bytes in, figures out.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opju_box_connect_line import layer_connect_lines
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_pair_look import CAPTION, FIRST, LOOK, REST
from quantized.io.origin_project.opju_stat_box_settings import page_box_layers

__all__ = ["restore_connected_pairs"]

_DOTS = 1
_SHAPES = frozenset(
    {"square", "circle", "triangle", "downtriangle", "diamond"}
)  # the shapes the app draws
_BOX_KEYS = ("boxFill", "boxEdge", "boxEdgeWidth", "boxAlpha", "plotType")


def _shape_ok(notes: list[dict[str, Any]]) -> bool:
    if len(notes) < 2 or notes[0].get("reason") != FIRST or any(LOOK not in n for n in notes):
        return False
    if any(n.get("reason") != REST for n in notes[1:]):
        return False
    return len({(n.get("book"), n.get("recorded")) for n in notes}) == 1


def _look_ok(notes: list[dict[str, Any]]) -> bool:
    """Every column's own record gave a marker the app draws: a known shape, a size, a colour."""
    looks = [n[LOOK] for n in notes]
    return all(c.get("symbol") in _SHAPES and c.get("symbolSize") and c.get("color") for c in looks)


def _clean(fig: dict[str, Any]) -> dict[str, Any]:
    notes = fig.get("curve_sheet_omitted") or []
    if not any(LOOK in n for n in notes):
        return fig
    return {
        **fig,
        "curve_sheet_omitted": [{k: v for k, v in n.items() if k != LOOK} for n in notes],
    }


def _page(
    b: bytes, name: str
) -> tuple[list[dict[str, Any] | None], list[dict[str, Any] | None]] | None:
    span = page_span(b, name)
    layers = page_box_layers(b, span) if span else None
    return (
        None
        if span is None or layers is None
        else (layers, layer_connect_lines(b[span[0] : span[1]]))
    )


def _curve(note: dict[str, Any]) -> dict[str, Any]:
    look = {k: v for k, v in note[LOOK].items() if k not in _BOX_KEYS and k != CAPTION}
    book = str(note.get("recorded") or note["book"])
    return {**look, "book": book, "x": "", "y": str(note["y"]), "plotType": "paired"}


def restore_connected_pairs(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    pages: dict[str, Any] = {}
    for fig in figs:
        notes = fig.get("curve_sheet_omitted") or []
        name, layer = fig.get("name"), fig.get("layer")
        if fig.get("curves") or not name or not isinstance(layer, int) or not _shape_ok(notes):
            out.append(_clean(fig))
            continue
        if name not in pages:
            pages[name] = _page(b, str(name))
        got = pages[name]
        n = got[0] if got else []
        opts = n[layer - 1] if 1 <= layer <= len(n) else None
        line = got[1][layer - 1] if got and layer <= len(got[1]) else None
        if (
            not opts
            or opts.get("connect_data") is not True
            or opts.get("box_type") != _DOTS
            or not line
            or not _look_ok(notes)
        ):
            out.append(_clean(fig))
            continue
        caps = [str(x[LOOK].get(CAPTION, "")) for x in notes]
        title = {} if fig.get("y_title") or fig.get("y_title_hidden") else {"y_title": "%(?Y)"}
        out.append(
            {
                **fig,
                **title,
                "curves": [_curve(x) for x in notes],
                "curve_sheet_omitted": [],
                "pair_line": line,
                "legend_labels": caps if all(caps) else fig.get("legend_labels", []),
            }
        )
    return out
