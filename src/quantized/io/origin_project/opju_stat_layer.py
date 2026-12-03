"""A violin layer on a multi-layer page, told by its plot records (F-560 to F-563).

A box-family plot (type 206) is told box, violin or strip by the page TEMPLATE
(``opju_stat_plots``). A page assembled from several graphs (``MergeGrap``) has
the template of the merge, so the template says nothing about the kind of any
of its layers, and every such layer stayed omitted
(``stat_layer_in_multi_layer_page``).

The plot's own record does tell: the records ``0a <clen> <tokens>`` of a page
expand to chains of tagged chunks beginning ``3d``, ``46``, ``51`` (the shape
``opju_stat_labels`` reads), and the number of ``63`` sub-object chunks in the
chain is the number of formatted parts the plot carries. Across every box-family
page of the corpus (DIST: 14 projects, 74 pages) a violin plot carries exactly
ten of them (``soil deep`` Graph1, Graph2, Graph6, Graph7 and every violin layer
of its ``MergeGrap`` pages; ``SOP_meas`` Graph80 ``ViolinBox``; the 15 violins of
``ZPL_violin``; the Origin-built ``HalfVioli`` and ``ViolinSpl`` specimens), and
no box page does (two, four or nine: ``Significance_boxplot``, ``FedPB``,
``OverallError``, ``Boxplot_vegC``, the ``Box`` specimens). The count is read as a
STRUCTURAL signal, not a byte meaning: no specimen toggles it, so it is applied
only where the plot is already a row-less box-family curve on a page whose
template names no kind, and only when EVERY plot record of the page has it and
their number equals the page's row-less box-family curves (a page with other plots
of the same record shape, whose records do not map one to one, reads nothing).

Pure library: bytes in, a boolean out.
"""

from __future__ import annotations

import re

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_page_titles import page_span

__all__ = ["VIOLIN_SUBOBJECTS", "page_is_all_violin"]

VIOLIN_SUBOBJECTS = 10  # `63` chunks in a violin plot's record (module docstring)
_CHUNK_MAGIC = re.compile(rb"([\x01-\xff])\x11\x11\x11", re.DOTALL)
_HEAD = (0x3D, 0x46, 0x51)
_SUB = 0x63


def _varint(b: bytes, p: int) -> tuple[int, int]:
    v = s = 0
    while p < len(b):
        c = b[p]
        p += 1
        v |= (c & 0x7F) << s
        s += 7
        if not c & 0x80:
            return v, p
    return 0, p


def plot_subobject_counts(region: bytes) -> list[int]:
    """The number of ``63`` chunks of every plot record in ``region``, file order. A record that
    does not expand exactly, or does not begin ``3d 46 51``, is not a plot record."""
    out: list[int] = []
    p = 0
    while True:
        p = region.find(b"\x0a", p)
        if p < 0:
            return out
        n, q = _varint(region, p + 1)
        if 20 <= n < 8000 and q + n <= len(region):
            e = rle_expand(region, q, n, 8192)
            if e is not None:
                types = [e[m.start()] for m in _CHUNK_MAGIC.finditer(e)]
                if tuple(types[:3]) == _HEAD:
                    out.append(sum(1 for t in types if t == _SUB))
                    p = q + n
                    continue
        p += 1


def page_is_all_violin(b: bytes, name: str, rowless_curves: int) -> bool:
    """``True`` when page ``name`` holds exactly ``rowless_curves`` plot records and every one is a
    violin's (ten ``63`` sub-objects). Anything else, an unreadable page included, is ``False``."""
    span = page_span(b, name)
    if span is None or rowless_curves < 1:
        return False
    counts = plot_subobject_counts(b[span[0] : span[1]])
    return len(counts) == rowless_curves and all(c == VIOLIN_SUBOBJECTS for c in counts)
