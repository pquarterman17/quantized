"""The dash of an Origin Pareto page's cumulative line as the Stat Pareto's line dash (F-930).

The page's layer 2 holds ONE line + symbol plot of the cumulative column; its curve record is
the F-430 fixed layout (519 bytes, plot type byte 76 = ``0xca``) whose byte 18 is the line's
``PlotLineStyle`` (``curve_style_look.DASH_STYLE``). The one-property specimens
(``qq_pareto_looks/pareto_looks``, Origin 2026b COM, F-904): ``line_dash`` (``set -d 2``) moves
exactly byte 18 (0 to 2) and byte 490 of that record; the font, width and control specimens
keep byte 18 at 0. A new page's line is solid (0), so 0 is Origin's default and is NOT mapped
(the figure keeps the stage's solid line); any other proven kind maps by name (F-710).

The layer's other 519-byte objects are axis records (type byte 0xc8 / 0xe8 / 0x00), so the
record is found by its type byte and must be the ONLY ``0xca`` record of layer 2's window, else
nothing is read (fail closed). Pure library: bytes and figures in, figures out.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.curve_style_look import DASH_STYLE
from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_pareto_colors import _anchors

__all__ = ["LINE_DASH", "apply_pareto_dash", "pareto_line_dash"]

LINE_DASH = "pareto_line_dash"  # figure field: the cumulative line's dash kind, when not solid
_RECORD = 519
_PLOT_LINE_SYMBOL = 0xCA
_TYPE_OFF, _DASH_OFF = 76, 18


def _records(b: bytes, lo: int, hi: int) -> list[bytes]:
    """Every packed ``80 <clen> <tokens>`` object of ``b[lo:hi]`` that expands to 519 bytes."""
    out: list[bytes] = []
    p = lo
    while p < hi - 3:
        if b[p] != 0x80:
            p += 1
            continue
        q = p + 1
        clen = b[q] & 0x7F
        if b[q] & 0x80:
            clen |= b[q + 1] << 7
            q += 2
        else:
            q += 1
        got = rle_expand(b, q, clen) if 30 <= clen <= 1000 else None
        if got is not None and len(got) == _RECORD:
            out.append(got)
            p = q + clen
        else:
            p += 1
    return out


def pareto_line_dash(b: bytes, name: str) -> str | None:
    """The proven non-solid dash kind of page ``name``'s cumulative line, else ``None``."""
    span = page_span(b, name)
    if span is None:
        return None
    anchors = _anchors(b)
    own = [a for a in anchors if span[0] <= a < span[1]]
    if len(own) != 2:
        return None
    after = [a for a in anchors if a > own[1]]
    end = after[0] if after else len(b)
    plots = [r for r in _records(b, own[1], end) if r[_TYPE_OFF] == _PLOT_LINE_SYMBOL]
    if len(plots) != 1:
        return None
    kind = DASH_STYLE.get(plots[0][_DASH_OFF])
    return kind if kind and kind != "solid" else None


def apply_pareto_dash(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with the line dash of each plain Pareto-tagged figure's page added."""
    out: list[dict[str, Any]] = []
    for f in figs:
        tagged = any(c.get("plotType") == "pareto" for c in f.get("curves") or [])
        name = str(f.get("name") or "")
        plain = tagged and name and not f.get("pareto_centre_line")
        dash = pareto_line_dash(b, name) if plain else None
        out.append({**f, LINE_DASH: dash} if dash else f)
    return out
