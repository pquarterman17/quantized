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

from matplotlib.transforms import Bbox

from quantized.calc.figure_ink_hits import marker_hits
from quantized.calc.figure_legend_fit import curve_hits
from quantized.calc.figure_note_hits import note_hits
from quantized.calc.figure_point_hits import point_hits
from quantized.calc.figure_table_place import BoxCost, auto_spot, scene_of

__all__ = [
    "MIN_PT", "auto_table_box", "drop_printed_rows", "fit_columns", "need_inches", "on_text",
    "table_box",
]

MIN_PT = 5.0  # smallest text a table shrinks to before it is allowed to cover the plot
_MAX_SHARE = (0.6, 0.45)  # of the axes (width, height) a table may take while it can still shrink
_PAD_V = 0.4  # of the font size, above and below the text together
_PAD_H = 1.1  # of the font size, left and right together (0.55 at each side; the floor is 0.25)


def _extent(host: Any, text: str, size: float, bold: bool) -> tuple[float, float]:
    """Pixel width and height of ``text`` as the table prints it."""
    fig = host.figure
    t = fig.text(0, 0, text, fontsize=size, fontweight="bold" if bold else "normal")
    try:
        box = t.get_window_extent(fig.canvas.get_renderer())
        return float(box.width), float(box.height)
    finally:
        t.remove()


def _columns(
    host: Any, cells: Sequence[Sequence[str]], size: float, header: bool,
) -> tuple[list[float], float]:
    """Each column's width (pixels: its widest text plus the padding at both sides) and the
    rows' total height (pixels) at ``size`` points."""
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
    return [w + _PAD_H * px for w in col_w], rows_h


def _need(
    host: Any, cells: Sequence[Sequence[str]], size: float, header: bool,
) -> tuple[float, float]:
    """The box (axes fractions: width, height) ``cells`` need at ``size`` points."""
    axes_px = host.get_window_extent(host.figure.canvas.get_renderer())
    cols, rows_h = _columns(host, cells, size, header)
    return sum(cols) / axes_px.width, rows_h / axes_px.height


def fit_columns(
    host: Any, table: Any, cells: Sequence[Sequence[str]], size: float, header: bool,
) -> None:
    """Give each column of ``table`` the width its own text needs (matplotlib's default is equal
    columns, so the widest cell's text ran to its border while the others had room to spare).
    The table scales these widths to its box, so padding at both sides of every cell stays in
    proportion: :data:`_PAD_H` / 2 of the font size at each side when the box is the
    width the text needs, and never less than that share of it when the box is wider."""
    cols, _ = _columns(host, cells, size, header)
    for (_i, j), cell in table.get_celld().items():
        cell.set_width(cols[j] / sum(cols))


_TEXT = 1000  # one text hit outweighs any amount of data covered: text on text is never allowed


def _bbox(host: Any, box: tuple[float, float, float, float]) -> Bbox:
    ax = host.get_window_extent(host.figure.canvas.get_renderer())
    left, bottom, w, h = box
    return Bbox.from_extents(
        ax.x0 + left * ax.width, ax.y0 + bottom * ax.height,
        ax.x0 + (left + w) * ax.width, ax.y0 + (bottom + h) * ax.height,
    )


def _hits(host: Any, box: tuple[float, float, float, float]) -> int:
    """Cost of the axes-fraction box (left, bottom, w, h): :data:`_TEXT` per note or table it
    would sit on, plus one per curve or symbol series it would cover."""
    bb, fig = _bbox(host, box), host.figure
    return _TEXT * note_hits(fig, bb) + curve_hits(fig, bb) + marker_hits(fig, bb)


def _points(host: Any, box: tuple[float, float, float, float]) -> int:
    """How many data points the box would cover: the tie-break between places of equal cost."""
    return point_hits(host.figure, _bbox(host, box))


def _free_spot(
    host: Any, start: tuple[float, float, float, float],
) -> tuple[float, float, int, int]:
    """(left, bottom, cost, points) of the place for a box of the size of ``start`` that costs
    least: the requested place when it is clear, else the cheapest place on a grid over the axes
    (fewest data points among equals, then nearest to the request)."""
    left, bottom, w, h = start
    first = _hits(host, start)
    if first == 0:
        return left, bottom, 0, 0
    n = 16
    key0 = (first, _points(host, start), 0.0)
    best: tuple[tuple[int, int, float], float, float] = (key0, left, bottom)
    for i in range(n + 1):
        for j in range(n + 1):
            cl = 0.01 + (1.0 - w - 0.02) * i / n
            cb = 0.01 + (1.0 - h - 0.02) * j / n
            if cl < 0 or cb < 0:
                continue
            k = _hits(host, (cl, cb, w, h))
            if k > best[0][0]:
                continue
            key = (k, _points(host, (cl, cb, w, h)), (cl - left) ** 2 + (cb - bottom) ** 2)
            if key < best[0]:
                best = (key, cl, cb)
    return best[1], best[2], best[0][0], best[0][1]


def on_text(host: Any, box: Sequence[float]) -> bool:
    """Whether the axes-fraction box (left, bottom, w, h) lies on a note or another table."""
    return _hits(host, (box[0], box[1], box[2], box[3])) >= _TEXT


def _printed_elsewhere(host: Any) -> set[str]:
    """Statistics a note on the plot already prints ("R²", "χ²"): a table row of one is optional."""
    text = " ".join(t.get_text() for t in host.texts)
    return {k for k in ("R²", "χ²") if k in text}


def drop_printed_rows(host: Any, cells: Sequence[Sequence[str]]) -> list[list[str]]:
    """``cells`` without the R² and reduced χ² rows a note already prints."""
    have = _printed_elsewhere(host)
    keep = [list(r) for i, r in enumerate(cells)
            if i == 0 or not any(k in str(r[0]) and k in have for k in ("R²", "χ²"))]
    return keep if len(keep) >= 2 else [list(r) for r in cells]


def need_inches(
    host: Any, cells: Sequence[Sequence[str]], size: float, header: bool,
) -> tuple[float, float]:
    """The width and height, in inches, ``cells`` need at ``size`` points (the box a table
    placed beside the plot takes; ``figure_table_beside``)."""
    w, h = _need(host, cells, size, header)
    px = host.get_window_extent(host.figure.canvas.get_renderer())
    dpi = float(host.figure.dpi)
    return w * px.width / dpi, h * px.height / dpi


def _auto_box(
    host: Any, cells: Sequence[Sequence[str]], at: Sequence[float], size: float, header: bool,
) -> tuple[float, float, float, float, float, BoxCost]:
    """An app-placed table: the requested place when nothing is under it (data, curve, bands,
    legend, text); else the emptiest place, the text shrinking toward :data:`MIN_PT` until a
    place is clear, and the least-covered place when none is."""
    left, top, width, height = (float(v) for v in at)
    host.get_xlim()  # settle the lazy autoscale: the curves' pixels are final from here
    host.get_ylim()
    scene = scene_of(host)
    use = size
    best: tuple[BoxCost, float, tuple[float, float, float, float, float]] | None = None
    while True:
        need_w, need_h = _need(host, cells, use, header)
        while use - 0.5 >= MIN_PT and (need_w > _MAX_SHARE[0] or need_h > _MAX_SHARE[1]):
            use -= 0.5
            need_w, need_h = _need(host, cells, use, header)
        w, h = max(width, min(need_w, 1.0)), max(height, min(need_h, 1.0))
        want = (max(min(left, 1.0 - w), 0.0), 1.0 - min(top, 1.0 - h) - h)
        lx, by, cost = auto_spot(host, (w, h), want, scene=scene)
        if best is None or cost < best[0]:
            best = (cost, use, (lx, by, w, h, use))
        if cost == (0, 0):
            return lx, by, w, h, use, cost
        if use - 0.5 < MIN_PT:
            return (*best[2], best[0])
        use -= 0.5
        width, height = min(width, need_w), min(height, need_h)


def auto_table_box(
    host: Any, cells: Sequence[Sequence[str]], at: Sequence[float], size: float, header: bool,
) -> tuple[tuple[float, float, float, float, float], bool]:
    """:func:`table_box` of an app-placed table, and whether its place is CLEAR (nothing under
    it: no data, curve, band, legend or text). Not clear means the plot has no free spot at any
    text size: the caller may put the table beside the plot instead."""
    axes_px = host.get_window_extent(host.figure.canvas.get_renderer())
    if axes_px.width <= 0 or axes_px.height <= 0:
        left, top, width, height = (float(v) for v in at)
        return (left, 1.0 - top - height, width, height, size), True
    *box, cost = _auto_box(host, cells, at, size, header)
    return (box[0], box[1], box[2], box[3], box[4]), cost == (0, 0)


def table_box(
    host: Any, cells: Sequence[Sequence[str]], at: Sequence[float], size: float, header: bool,
    auto: bool = False,
) -> tuple[float, float, float, float, float]:
    """``at`` grown to fit ``cells``: (left, bottom, width, height, font size), axes fractions.

    The text shrinks (down to :data:`MIN_PT`) before the box takes more than :data:`_MAX_SHARE`
    of the axes, so a table on a small figure stays a table and not a wall. It stays at the
    requested place unless it would sit on text (a note, another table) there; only then is it
    moved, to the place covering least data, at the largest text that has one. An ``auto`` table
    (placed by the app, not moved by the user) also keeps off the data (``_auto_box``)."""
    left, top, width, height = (float(v) for v in at)
    axes_px = host.get_window_extent(host.figure.canvas.get_renderer())
    if axes_px.width <= 0 or axes_px.height <= 0:
        return left, 1.0 - top - height, width, height, size
    if auto:
        return auto_table_box(host, cells, at, size, header)[0]
    host.get_xlim()  # settle the lazy autoscale: the curves' pixels are final from here
    host.get_ylim()
    use = size
    need_w, need_h = _need(host, cells, use, header)
    while use - 0.5 >= MIN_PT and (need_w > _MAX_SHARE[0] or need_h > _MAX_SHARE[1]):
        use -= 0.5
        need_w, need_h = _need(host, cells, use, header)
    w, h = max(width, min(need_w, 1.0)), max(height, min(need_h, 1.0))
    lf, bt = max(min(left, 1.0 - w), 0.0), 1.0 - min(top, 1.0 - h) - h
    if _hits(host, (lf, bt, w, h)) < _TEXT:
        # Clear of text where the screen put it: it stays there (the screen's hint already
        # chose a place clear of the data, and a place the user dragged it to is theirs).
        return lf, bt, w, h, use
    best: tuple[float, float, float, float, float, tuple[int, int]] | None = None
    while True:
        w, h = max(width, min(need_w, 1.0)), max(height, min(need_h, 1.0))
        lf = max(min(left, 1.0 - w), 0.0)
        bt = 1.0 - min(top, 1.0 - h) - h
        lx, by, cost, pts = _free_spot(host, (lf, bt, w, h))
        if best is None or (cost, pts) < best[5]:
            best = (lx, by, w, h, use, (cost, pts))
        if cost == 0:
            return lx, by, w, h, use
        if use - 0.5 < MIN_PT:
            return best[:5]
        use -= 0.5  # no clear place at this size: a smaller table may have one
        need_w, need_h = _need(host, cells, use, header)
        width, height = min(width, need_w), min(height, need_h)
