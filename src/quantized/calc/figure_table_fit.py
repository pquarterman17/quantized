"""Size a table layer's box from its text (pure layer: matplotlib only).

The wire gives a table ``at`` = [left, top, width, height] as axes fractions, set for the
screen where a row simply grows with its text. In a file the box is fixed: seven rows squeezed
into a short box print every row on top of its cell lines, and a long value spills over its
column. The box is therefore never smaller than the text needs: each row is the tallest
cell's REAL height (sub- and superscripts included, measured with the renderer) plus padding,
each column its widest cell plus padding. The box keeps its left and top edge, and is moved
back inside the axes when growing took it over the right or bottom edge.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

__all__ = ["table_box"]

_MIN_PT = 5.0  # smallest text a table shrinks to before it is allowed to cover the plot
_MAX_SHARE = (0.6, 0.45)  # of the axes (width, height) a table may take while it can still shrink
_PAD_V = 0.4  # of the font size, above and below the text together
_PAD_H = 1.1  # of the font size, left and right together


def _extent(host: Any, text: str, size: float, bold: bool) -> tuple[float, float]:
    """Pixel width and height of ``text`` as the table prints it."""
    fig = host.figure
    t = fig.text(0, 0, text, fontsize=size, fontweight="bold" if bold else "normal")
    try:
        box = t.get_window_extent(fig.canvas.get_renderer())
        return float(box.width), float(box.height)
    finally:
        t.remove()


def _need(
    host: Any, cells: Sequence[Sequence[str]], size: float, header: bool,
) -> tuple[float, float]:
    """The box (axes fractions: width, height) ``cells`` need at ``size`` points."""
    axes_px = host.get_window_extent(host.figure.canvas.get_renderer())
    px = size * host.figure.dpi / 72.0
    ncol = max(len(r) for r in cells)
    col_w = [0.0] * ncol
    rows_h = 0.0
    for i, row in enumerate(cells):
        h = 0.0
        for j, text in enumerate(row):
            w, th = _extent(host, text or " ", size, header and i == 0)
            col_w[j] = max(col_w[j], w)
            h = max(h, th)
        rows_h += h + _PAD_V * px
    return (sum(col_w) + ncol * _PAD_H * px) / axes_px.width, rows_h / axes_px.height


def table_box(
    host: Any, cells: Sequence[Sequence[str]], at: Sequence[float], size: float, header: bool,
) -> tuple[float, float, float, float, float]:
    """``at`` grown to fit ``cells``: (left, bottom, width, height, font size), axes fractions.

    The text shrinks (down to :data:`_MIN_PT`) before the box takes more than :data:`_MAX_SHARE`
    of the axes, so a table on a small figure stays a table and not a wall."""
    left, top, width, height = (float(v) for v in at)
    axes_px = host.get_window_extent(host.figure.canvas.get_renderer())
    if axes_px.width <= 0 or axes_px.height <= 0:
        return left, 1.0 - top - height, width, height, size
    use = size
    need_w, need_h = _need(host, cells, use, header)
    while use - 0.5 >= _MIN_PT and (need_w > _MAX_SHARE[0] or need_h > _MAX_SHARE[1]):
        use -= 0.5
        need_w, need_h = _need(host, cells, use, header)
    width, height = max(width, min(need_w, 1.0)), max(height, min(need_h, 1.0))
    left = min(left, 1.0 - width)
    top = min(top, 1.0 - height)
    return max(left, 0.0), 1.0 - top - height, width, height, use
