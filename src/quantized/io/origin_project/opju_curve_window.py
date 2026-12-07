"""One row window for every curve of a single-layer ``.opju`` page (F-480).

Origin plots rows i to j of a column (``opju_curve_range``). quantized has ONE row window per
plot (``PlotView.rowRange``, ``plans/ROW_RANGE_CONTRACT.md`` 3.3): it narrows every series of the
sheet the plot draws, never one series. So a curve whose range leaves out a filled row can be bound
only when that one window gives EVERY curve of the layer exactly the points Origin draws for it:

* all curves that are drawn sit on one sheet (the window is a position on that sheet's rows);
* no curve is a stat plot or a bar (the Stat Stage reads its own rows; an area or step is an XY
  series and is kept) and the sheet carries no worksheet filter
  (a filtered curve draws through the overlay builder, which has no window);
* for each curve ``finite(y) & its own range == finite(y) & window``: a curve whose range is the
  whole column, or a different range with the same points, is unchanged, and a curve whose
  rows would change (another range with data between them) refuses the whole set;
* every column decodes (a column without a header or values proves nothing).

The window is the first ranged curve's range, cut at the last row that holds a value. Anything
else stays omitted as ``plot_row_range``: a wrong curve is worse than a dead page.

**A curve's own rows (``curve_rows``).** Where no one window serves the layer, a plain line,
scatter, column or bar plot that is drawn ONCE keeps its own range as ``rows`` (``from`` /
``to``, 0-based inclusive, the shape of ``SeriesStyle.rows``): the frontend draws that curve through
its rows and every other curve through its own (``lib/curveRows``). The range is Origin's own
(``get %C -b/-e``, the COM read-back of ``tools/plot_corpus/plot_range_oracle.py``). A column
Origin plots in parts (the same column again in the layer) or any other kind stays omitted.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence

import numpy as np

from quantized.io.origin_project.opju_curve_range import column_header, plot_row_range
from quantized.io.origin_project.opju_records import decode_record

__all__ = ["RANGED", "curve_rows", "keep_curve_rows", "layer_window", "row_range_field"]

RANGED = "plot_row_range"
# kinds that are still one XY series over the sheet's own rows (a fill or a step of a line):
# the window blanks their rows like a line's. Bars, stat plots and the rest read rows their own way.
_XY_KINDS = frozenset({"area", "step", "step_pre", "step_mid"})


def _finite(b: bytes, sheet: str, col: str) -> np.ndarray | None:
    h = column_header(b, sheet, col)
    if h is None:
        return None
    values = decode_record(b, h).values
    return None if values is None else np.isfinite(values)


def _points(b: bytes, curve: Mapping[str, object]) -> np.ndarray | None:
    """The rows where the curve has a point at all: its Y AND its X hold a number. A text X (a
    category column) decodes to no numbers, so such a curve proves nothing here."""
    sheet = str(curve["book"])
    y = _finite(b, sheet, str(curve["y"]))
    if y is not None and curve.get("xRows"):
        return np.asarray(y, dtype=bool)  # the row number is a number in every row
    x = _finite(b, sheet, str(curve.get("x", "")))
    if y is None or x is None:
        return None
    n = min(len(y), len(x))
    return np.asarray(y[:n] & x[:n], dtype=bool)


def layer_window(
    b: bytes,
    curves: Sequence[Mapping[str, object]],
    records: Sequence[bytes | None],
    reasons: Sequence[str],
    filtered_books: frozenset[str],
) -> tuple[int, int] | None:
    """``(first row, last row)`` (0-based, inclusive) one window gives every drawn curve its
    Origin points, or None. ``reasons[i]`` is curve i's omission reason (``""`` = drawn)."""
    live = [i for i, why in enumerate(reasons) if why in ("", RANGED)]
    ranged = [i for i in live if reasons[i] == RANGED]
    if not ranged:
        return None
    sheets = {str(curves[i]["book"]) for i in live}
    if len(sheets) != 1 or any(s.partition("@")[0] in filtered_books for s in sheets):
        return None
    if any(curves[i].get("plotType", "area") not in _XY_KINDS for i in live):
        return None
    first, end = plot_row_range(records[ranged[0]]) or (0, 0)
    if end <= first:
        return None
    masks: list[np.ndarray] = []
    drawn: list[np.ndarray] = []
    for i in live:
        mask = _points(b, curves[i])
        if mask is None or not mask.any():
            return None
        own = plot_row_range(records[i])
        # a record that says nothing draws the whole column (what was shipped before)
        lo, hi = (0, len(mask)) if own is None else own
        keep = np.zeros(len(mask), dtype=bool)
        keep[lo : max(lo, min(hi, len(mask)))] = True
        masks.append(mask)
        drawn.append(mask & keep)
    last = max((int(np.flatnonzero(d)[-1]) for d in drawn if d.any()), default=-1)
    if last < first:
        return None
    window = np.zeros(max(len(d) for d in drawn), dtype=bool)
    window[first : min(end, last + 1)] = True
    for mask, d in zip(masks, drawn, strict=True):
        if not np.array_equal(mask & window[: len(mask)], d):
            return None
    return first, min(end, last + 1) - 1


def row_range_field(window: Sequence[tuple[int, int]]) -> dict[str, dict[str, int]]:
    """The figure's ``row_range`` entry (0-based, inclusive; ``PlotView.rowRange``'s shape)."""
    return {"row_range": {"from": window[0][0], "to": window[0][1]}} if window else {}


_ROWS_KINDS = (None, "column", "bar")  # kinds whose bars / points the row span cuts as plain rows


def curve_rows(
    b: bytes,
    curves: Sequence[Mapping[str, object]],
    records: Sequence[bytes | None],
    reasons: Sequence[str],
    filtered_books: frozenset[str],
    repeated: frozenset[int] = frozenset(),
) -> dict[int, dict[str, int]]:
    """``{curve index: {"from": first, "to": last}}`` for every curve left out as ``RANGED``
    that can keep its own rows: a plain / column / bar plot of an unfiltered sheet, drawn once
    (``repeated``: indices of curves the layer plots again), with a point inside its range."""
    out: dict[int, dict[str, int]] = {}
    for i, why in enumerate(reasons):
        c = curves[i]
        if why != RANGED or i in repeated or c.get("xRows") or c.get("plotType") not in _ROWS_KINDS:
            continue
        sheet = str(c["book"])
        if sheet.partition("@")[0] in filtered_books:
            continue
        rng = plot_row_range(records[i])
        fin = _finite(b, sheet, str(c["y"]))
        if rng is None or fin is None:
            continue
        first, end = rng[0], min(rng[1], len(fin))
        if end <= first or not fin[first:end].any():
            continue
        out[i] = {"from": first, "to": end - 1}
    return out


def keep_curve_rows(
    b: bytes,
    curves: Sequence[dict[str, str | float]],
    records: Sequence[bytes | None],
    notes: Sequence[dict[str, str]],
    filtered_books: frozenset[str],
    repeated: set[int],
) -> None:
    """Give every curve ``curve_rows`` accepts its ``rows`` and clear its omission note."""
    reasons = [n["reason"] for n in notes]
    for i, own in curve_rows(
        b, curves, records, reasons, filtered_books, frozenset(repeated)
    ).items():
        curves[i]["rows"] = own  # type: ignore[assignment]
        notes[i]["reason"] = ""
