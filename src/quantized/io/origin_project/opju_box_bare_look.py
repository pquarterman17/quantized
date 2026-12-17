"""A box layer drawn WITHOUT a box: no-box mean +- SD points, or dots only (F-1301, F-1303).

``opju_box_look`` reads a page whose box is the plain box (``BoxType`` 0, ``BoxStyle`` 1). Two
other layers of the corpus are proven by COM and by their layer options, and the Statistics stage
draws them with the ``none`` and ``dots`` box styles (``lib/boxGlyph.ts``):

* ``BoxType`` 0 with ``BoxStyle`` 0 (Origin's "none"): no rectangle and no median line, the whisker
  stem (here mean +- SD, ``WhiskerRange`` 4) runs unbroken between its caps, the mean symbol sits on
  it. ``box_look["style"] = "none"``. ``mcm`` Graph124.
* ``BoxType`` 1 (dots only): the raw points and nothing else, ``DataWidth`` (``BoxChart`` float64 at
  ``_BCO2`` byte 344, ``opju_box_options``) percent spread, here 0: the points stand on their
  column. ``box_look["style"] = "dots"`` and ``box_look["points"]``. ``mcm`` Graph125.

**Colours.** A box's colour is its border's for a no-box layer (mean symbol, whisker and line all
follow the border, automatic) and its symbol colour for a dots layer (the plot's colour, which the
automatic connect line follows too). Every curve must state it, or nothing is read. Several colours
need the 0.5 .. n + 0.5 category axis, as ``opju_box_look`` requires.

**Lines.** The mean line (``opju_box_lines``, F-1300) of a no-box layer and the data-points line
(F-1236) of a dots layer become ``box_look["connect"]`` = ``{"what": "mean" | "points", "color":
"group" | "#RRGGBB", "width": pt}``; ``group`` is Origin's automatic colour (each line in the colour
of the box it starts on). A layer with its line off has no ``connect``.

Fails closed like ``opju_box_look``: outliers shown, symbols the app cannot draw, a count that is
not the curve count or an unreadable record leaves the page as it was.

Pure library: figures and bytes in, a look out.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.opju_box_cap import auto_cap_pitch
from quantized.io.origin_project.opju_box_lines import AUTO, layer_data_lines, layer_mean_lines
from quantized.io.origin_project.opju_box_look import (
    _DRAWN_BITS,
    _SIZE_RANGE,
    _colours,
    _in,
    _on_automatic_axis,
    plot_line_colours,
    plot_line_widths,
)
from quantized.io.origin_project.opju_box_options import box_options
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_box_settings import (
    WHISKER_DIFFERS,
    page_box_blocks,
    symbol_size,
)
from quantized.io.origin_project.opju_stat_labels import _plot_chunks

__all__ = ["apply_bare_look", "bare_look"]

_SHAPES = frozenset({"square", "circle", "triangle", "downtriangle", "diamond"})


def _edges(curves: Sequence[dict[str, Any]], dots: bool) -> list[str] | None:
    """Every box's colour (module docstring), or ``None`` where one is not stated."""
    out = [c.get("color" if dots else "boxEdge") for c in curves]
    return None if any(not isinstance(e, str) for e in out) else [str(e) for e in out]


def _points(curves: Sequence[dict[str, Any]], spread: Any) -> dict[str, Any] | None:
    """The raw points' look of a dots layer: jitter from ``DataWidth``, the curves' shared
    symbol and size."""
    shapes = {c.get("symbol") for c in curves}
    sizes = {c.get("symbolSize") for c in curves}
    if len(shapes) != 1 or len(sizes) != 1 or spread is None:
        return None
    (shape,), (size,) = shapes, sizes
    if (
        shape not in _SHAPES
        or not isinstance(size, (int, float))
        or not _in(float(size), _SIZE_RANGE)
    ):
        return None
    return {"where": "over", "jitter": float(spread) / 100.0, "size": float(size), "shape": shape}


def _connect(line: dict[str, Any] | None, what: str) -> dict[str, Any] | None:
    if line is None:
        return None
    colour = "group" if line["color"] == AUTO else line["color"]
    return {"what": what, "color": colour, "width": line["width"]}


def bare_look(
    fig: dict[str, Any], b: bytes, span: tuple[int, int], page_region: bytes
) -> dict[str, Any] | None:
    """The look of a no-box or dots-only layer of ``fig`` (module docstring), or ``None``.
    ``page_region`` is the page's bytes (``b[span[0]:span[1]]``)."""
    curves = fig.get("curves") or []
    layer = fig.get("layer")
    blocks = page_box_blocks(b, span)
    chunks = _plot_chunks(page_region)
    if not isinstance(layer, int) or blocks is None or not 1 <= layer <= len(blocks):
        return None
    opts = box_options(blocks[layer - 1])
    if opts is None or len(chunks) != len(curves) or not curves:
        return None
    dots = opts["box_type"] == 1
    if not dots and (opts["box_type"] != 0 or opts["box_style"] != 0):
        return None
    if opts["outliers"] or opts["enable"] & ~_DRAWN_BITS or opts["whisker"] not in range(8):
        return None
    edges = _edges(curves, dots)
    if edges is None or (len(set(edges)) > 1 and not _on_automatic_axis(fig, len(curves))):
        return None
    lines = plot_line_colours(chunks)
    if lines is None:
        return None
    got = symbol_size(blocks[layer - 1] or b"")
    ctx = {
        "opts": opts, "lines": lines, "b": b, "span": span, "n_plots": len(curves),
        "size": {"size": got} if got is not None and _in(got, _SIZE_RANGE) else {},
    }  # fmt: skip
    looks = [_colours(ctx, "#FFFFFF", 1.0, e) for e in edges]
    if any(x is None for x in looks):
        return None
    clean = [{k: v for k, v in x.items() if k not in ("fill", "alpha")} for x in looks if x]
    look: dict[str, Any] = {**clean[0], "style": "dots" if dots else "none"}
    if len(set(edges)) > 1:
        look["boxes"] = [{k: v for k, v in c.items() if look.get(k) != v} for c in clean]
    if not dots and (widths := plot_line_widths(chunks)):
        look["widths"] = widths
    if not dots and (cap := auto_cap_pitch(page_region, chunks, len(curves))) is not None:
        look["cap_pitch"] = cap  # a dots layer draws no caps
    if dots:
        points = _points(curves, opts["data_width"])
        line = _connect(layer_data_lines(page_region)[layer - 1], "points")
        if points is None:
            return None
        look["points"] = points
    else:
        line = _connect(layer_mean_lines(page_region)[layer - 1], "mean")
    if line is not None:
        look["connect"] = line
    return look


def apply_bare_look(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with ``box_look`` on every box figure that has none and whose layer is a no-box or
    dots-only one (``bare_look``). A page whose only difference from the app's box was the box
    style loses its ``box_whisker_rule_differs`` note: the stage draws that style now."""
    names = Counter(str(f.get("name") or "") for f in figs)
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        curves = fig.get("curves") or []
        box = fig.get("stat_box")
        if (
            fig.get("box_look")
            or not name
            or names[name] != 1
            or not curves
            or {c.get("plotType") for c in curves} != {"box"}
            or box is None
        ):
            out.append(fig)
            continue
        sp = page_span(b, name)
        look = bare_look(fig, b, sp, b[sp[0] : sp[1]]) if sp else None
        if look is None:
            out.append(fig)
            continue
        keep = {k: v for k, v in fig.items() if k != WHISKER_DIFFERS or box["box_range"] != 2}
        out.append({**keep, "box_look": look})
    return out
