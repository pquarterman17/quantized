"""A box page's title: the top axis title object ``XT`` (F-864).

Origin draws a graph's title as the text of the layer's top X axis title. Read back by COM for
every layer of the corpus (``axis_title_oracle``: ``xt`` exists / ``show`` / ``text$``), a SHOWN
``XT`` with literal text is what the saved picture prints above the plot (``BoxplotPubMed``:
"Box-plot of performance on PubMed"). The object stays unread by the routed scan, so a box page
opened with no title. Only box figures take it (other pages are left as they are), only when
the figure carries no ``plot_title`` already, and the text rules of ``opju_axis_frames`` apply.

The layer's window is its length-prefixed anchor to the next one in the page.

Pure library: bytes and figures in, figures out.
"""

from __future__ import annotations

import re
from collections import Counter
from typing import Any

from quantized.io.origin_project.figure_geometry import opju_anchor_has_length_prefix
from quantized.io.origin_project.opju_axis_frames import top_axis_title
from quantized.io.origin_project.opju_page_titles import page_span

__all__ = ["apply_top_title"]

_ANCHOR = re.compile(rb"\x03\x00\x00[\x1f\x5f]")


def _window(b: bytes, span: tuple[int, int], layer: int) -> tuple[int, int] | None:
    starts = [
        span[0] + m.start()
        for m in _ANCHOR.finditer(b[span[0] : span[1]])
        if opju_anchor_has_length_prefix(b, span[0] + m.start())
    ]
    if layer < 1 or layer > len(starts):
        return None
    return starts[layer - 1], starts[layer] if layer < len(starts) else span[1]


def apply_top_title(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with ``plot_title`` on every box figure whose layer shows a literal top title."""
    names = Counter(str(f.get("name") or "") for f in figs)
    out: list[dict[str, Any]] = []
    for fig in figs:
        name = str(fig.get("name") or "")
        curves = fig.get("curves") or []
        layer = fig.get("layer")
        span = page_span(b, name) if name else None
        if (
            not span
            or names[name] != 1
            or fig.get("plot_title")
            or not curves
            or {c.get("plotType") for c in curves} != {"box"}
            or not isinstance(layer, int)
        ):
            out.append(fig)
            continue
        win = _window(b, span, layer)
        title = top_axis_title(b, *win) if win else ""
        out.append({**fig, "plot_title": title} if title else fig)
    return out
