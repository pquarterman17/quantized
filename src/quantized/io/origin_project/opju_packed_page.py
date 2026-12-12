"""A fit page's own axis titles and legend flag, read from the unpacked page (F-940).

The ``FitLine`` page of a fit report is one LZ4 ``_SEPD`` attachment (F-583). The layer anchor of
such a page is found in the raw file, but the text objects after it are compressed bytes there, so
the page's axis titles were never read and the plot drew a title composed from its curves (Meyer
``FitLine64``: an ellipsized Y title). Origin's own read-back of all 160 ``FitLine`` layers of the
corpus is one form: ``XB`` = ``%(?X)`` and ``YL`` = ``%(?Y)`` shown, ``YR`` and ``XT`` hidden. The
unpacked page holds the same objects as any page, so the usual readers run on it
(:func:`packed_page_window`), and ``opju_auto_titles`` then resolves the codes from the first curve.

Only a layer whose anchor lies inside an attachment, on a page of the figure's name that holds
exactly one layer anchor, is read from the unpacked bytes; any other layer is read as before.

Pure library: bytes in, fields out.
"""

from __future__ import annotations

import re
from typing import Any

from quantized.io.origin_project.figure_text import _LEGEND_RE
from quantized.io.origin_project.opju_axis_frames import _display, axis_title_fields
from quantized.io.origin_project.opju_legend_presence import legend_presence
from quantized.io.origin_project.opju_packed_layer import _blocks, _pages
from quantized.io.origin_project.opju_text_records import text_records

__all__ = ["layer_title_fields", "packed_page_window"]

_LAYER_ANCHOR = re.compile(rb"\x03\x00\x00[\x1f\x5f]")


def packed_page_window(b: bytes, start: int, page: str) -> tuple[bytes, int, int] | None:
    """``(unpacked block, layer anchor, end of the page)`` for the attachment that holds file
    offset ``start`` and has a page called ``page`` with exactly one layer anchor, else ``None``."""
    if not page:
        return None
    for lo, hi, raw in _blocks(b):
        if lo <= start < hi:
            pages = _pages(raw)
            ends = [s for s, _n in pages[1:]] + [len(raw)]
            for (at, name), end in zip(pages, ends, strict=True):
                if name == page:
                    anchors = [m.start() for m in _LAYER_ANCHOR.finditer(raw, at, end)]
                    return (raw, anchors[0], end) if len(anchors) == 1 else None
            return None
    return None


def _recorded_titles(raw: bytes, start: int, end: int) -> tuple[str, str, str]:
    """``(x, y, y2)`` title text of the window's ``XB`` / ``YL`` / ``YR`` records: the object's own
    unpacked record (``opju_text_records``), which holds the direct text form the ``85`` frame
    reader does not know. One record per name, not hidden, text passing the title rules."""
    found = text_records(raw, start, end)
    out = []
    for name in ("XB", "YL", "YR"):
        own = [r for r in found if r.name == name]
        out.append(_display(own[0].text or "") if len(own) == 1 and not own[0].hidden else "")
    return out[0], out[1], out[2]


def _plot_count(raw: bytes, start: int, end: int) -> dict[str, int]:
    """``{"n_curves": n}``: the plots the page's own Legend record lists (``\\l(n)`` lines), the
    count ``opju_auto_titles`` compares with the curves imported before it names an axis from the
    first one (a fit page whose data plot did not import must not name its axis from the fit)."""
    legends = [r for r in text_records(raw, start, end) if r.name == "Legend"]
    nums = [int(n) for r in legends for n in _LEGEND_RE.findall(r.text or "")]
    return {"n_curves": max(nums)} if nums else {}


def layer_title_fields(
    b: bytes,
    anchor: int,
    text_end: int,
    routed: tuple[str, str, str] | None,
    page: str,
    drawn_page: bool,
) -> dict[str, Any]:
    """The axis-title fields (``axis_title_fields``), the legend flag and the plot count of one
    layer. A layer inside a packed attachment reads them from the unpacked page (the routed scan
    of its compressed bytes is not used; the page's own text records are); every other layer
    reads ``b`` as it always did, the legend flag only on a graph page."""
    view = packed_page_window(b, anchor, page)
    if view is not None:
        raw, at, end = view
        return {
            **axis_title_fields(raw, at, end, _recorded_titles(raw, at, end)),
            **legend_presence(raw, at, end),
            **_plot_count(raw, at, end),
        }
    return {
        **axis_title_fields(b, anchor, text_end, routed),
        **(legend_presence(b, anchor, text_end) if drawn_page else {}),
    }
