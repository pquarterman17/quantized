"""A results table kept inside the axes never covers the legend (pure layer: matplotlib only).

When no beside room is found the table stays inside the axes (``figure_table_beside``). Its text
and the legend's text must not meet, so, in this order:

1. the table's own place (``figure_table_place.auto_spot``) is clear of the legend, even if it
   covers more data: nothing changes here;
2. else a legend the APP placed (``loc="best"``) is moved to a place clear of the table, or its
   text made smaller (90 to 50 %, never under 5 pt) and in two columns, as ``figure_legend_fit``
   fits a legend: the combination that covers the least data wins. A legend the user placed
   never moves, and neither does the table;
3. else the table's text goes a little below its floor (4.5, then 4 pt) so both fit, and a
   warning says so; if even that does not, both stay and a warning says that the table covers
   part of the legend.

Boxes are axes fractions (left, bottom, width, height, y up).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np

from quantized.calc.figure_legend_row import reflow as _reflow
from quantized.calc.figure_table_fit import MIN_PT
from quantized.calc.figure_table_place import _PAD_PX, scene_of
from quantized.calc.figure_table_refit import refit_table
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["COVERS", "keep_clear_of_legend"]

_LOCS = (
    "upper right",
    "upper left",
    "lower right",
    "lower left",
    "center right",
    "center left",
    "upper center",
    "lower center",
)
_SCALES = (1.0, 0.9, 0.8, 0.7, 0.6, 0.5)  # of the legend's text; never under MIN_PT points
_COLUMNS = (1, 2)
_TABLE_SMALLER = (4.5, 4.0)  # points: below the table's usual floor, so both can stay clear
_SMALLER = (
    "A results table and the legend cannot both fit inside the plot at the usual text size: the "
    "table's text is a little smaller (4 to 4.5 pt) so neither covers the other. Enlarge the "
    "figure for larger text."
)
COVERS = (
    "A results table and the legend cannot both fit inside the plot at this size: the table keeps "
    "the least-covered place and covers part of the legend. Enlarge the figure, or move or "
    "resize the table or the legend."
)


def _legend_of(host: Any) -> Any:
    for a in host._twinned_axes.get_siblings(host):
        leg = a.get_legend()
        if leg is not None:
            return leg
    return None


def _is_auto(leg: Any) -> bool:
    """Placed by the app (``loc="best"``, marked by ``draw_legend``), never by the user."""
    return bool(getattr(leg, "_qz_app_placed", False))


def _state(leg: Any) -> tuple[Any, ...]:
    return (leg._loc, leg._bbox_to_anchor, float(leg._fontsize), int(leg._ncols), leg.borderaxespad)


def _restore(leg: Any, state: tuple[Any, ...]) -> None:
    loc, anchor, size, ncol, pad = state
    _reflow(leg, size, ncol)
    leg.set_loc(loc)
    leg.set_bbox_to_anchor(anchor)
    leg.borderaxespad = pad


def _set(leg: Any, size: float, ncol: int, loc: str) -> None:
    _reflow(leg, size, ncol)
    leg.set_loc(loc)
    leg.set_bbox_to_anchor(None)


def _ink_under(sc: Any, bb: Any) -> float:
    if not sc.ink.shape[0]:
        return 0.0
    ok = (
        (sc.ink[:, 0] > bb.x0)
        & (sc.ink[:, 0] < bb.x1)
        & (sc.ink[:, 1] > bb.y0)
        & (sc.ink[:, 1] < bb.y1)
    )
    return float(np.asarray(sc.ink[ok, 2]).sum())


def _clear_spot(
    sc: Any,
    size: tuple[float, float],
    want: tuple[float, float],
    n: int,
) -> tuple[float, float, int] | None:
    """The cheapest place for a box of ``size`` that touches neither the legend nor any text, as
    (left, bottom, data cost); None when there is none. The legend is tested first: it is plain
    arithmetic, and most places of a crowded plot fail it."""
    w, h = size
    best: tuple[tuple[int, float], float, float] | None = None
    for i in range(n + 1):
        for j in range(n + 1):
            cl = 0.01 + max(1.0 - w - 0.02, 0.0) * i / n
            cb = 0.01 + max(1.0 - h - 0.02, 0.0) * j / n
            if sc.legend is not None and sc.bbox((cl, cb, w, h)).padded(_PAD_PX).overlaps(
                sc.legend
            ):
                continue
            blocked, data = sc.cost((cl, cb, w, h))
            if blocked:
                continue
            key = (data, (cl - want[0]) ** 2 + (cb - want[1]) ** 2)
            if best is None or key < best[0]:
                best = (key, cl, cb)
    return None if best is None else (best[1], best[2], best[0][0])


def _attempt(host: Any, table: Any, leg: Any, sc: Any) -> bool:
    """Step 2 for the table as it is: True when the legend (moved or smaller) and the table are
    clear of each other; False, with the legend as it was, when no combination is."""
    left, bottom, w, h = (float(v) for v in table._bbox)
    rend = host.figure.canvas.get_renderer()
    state = _state(leg)
    size = float(state[2])
    found: tuple[float, Any] | None = None
    for scale in _SCALES:
        for ncol in _COLUMNS:
            for loc in _LOCS:
                _set(leg, max(size * scale, MIN_PT), ncol, loc)
                sc.legend = leg.get_window_extent(rend)
                spot = _clear_spot(sc, (w, h), (left, bottom), 10)
                if spot is None:
                    continue
                total = spot[2] + _ink_under(sc, sc.legend)
                if found is None or total < found[0]:
                    found = (total, (max(size * scale, MIN_PT), ncol, loc))
            if found is not None:
                break
        if found is not None:
            break
    if found is not None:
        _set(leg, *found[1])
        sc.legend = leg.get_window_extent(rend)
        fine = _clear_spot(sc, (w, h), (left, bottom), 20)
        if fine is not None:  # the finer search found it too
            table._bbox = [fine[0], fine[1], w, h]
            return True
    _restore(leg, state)
    sc.legend = leg.get_window_extent(rend)
    return False


def keep_clear_of_legend(
    host: Any, table: Any, cells: Sequence[Sequence[str]], header: bool,
) -> bool:
    """Make the table's box (already the least-covered place) clear of the legend (module doc).
    True when it is (or there is no legend); False when they still meet: the caller then tries
    beside the plot, and only then says so (``COVERS``)."""
    leg = _legend_of(host)
    if leg is None:
        return True
    sc = scene_of(host)
    shown = table.get_visible()
    table.set_visible(False)  # the table is not an obstacle to itself (figure_note_hits)
    try:
        return _keep_clear(host, table, cells, header, leg, sc)
    finally:
        table.set_visible(shown)


def _clear(table: Any, sc: Any) -> bool:
    return bool(sc.cost(tuple(float(v) for v in table._bbox))[0] == 0)


def _keep_clear(
    host: Any, table: Any, cells: Sequence[Sequence[str]], header: bool, leg: Any, sc: Any,
) -> bool:
    if _clear(table, sc):
        return True
    auto = _is_auto(leg)  # a legend the user placed never moves: only the table's text gives way
    if auto and _attempt(host, table, leg, sc):
        return True
    for size in _TABLE_SMALLER:  # the table's text below its floor: legible, and clear
        refit_table(host, table, cells, header, size, floor=size, spot=True)
        if _clear(table, sc) or (auto and _attempt(host, table, leg, sc)):
            note_figure_warning(_SMALLER)
            return True
    refit_table(host, table, cells, header, MIN_PT, floor=MIN_PT, spot=True)
    return False
