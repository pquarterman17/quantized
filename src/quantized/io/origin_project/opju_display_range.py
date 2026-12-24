"""Rows outside a ``.opju`` column's display range.

A column can show only part of what it stores (Origin's "Set as Begin / End";
it greys the other cells in the worksheet). Outside that range the dataset has
nothing: ``col[i]`` reads missing, ``sum()`` does not count it, and a plot
starts at the begin row. So a number outside it is imported as a masked cell
(``outside_rows``) and a text outside it as a blank one. Origin 2026b COM:
``get <ds> -b / -e`` and per-row sweeps, e.g. Discretewithsum ``Mid1_I@5``
(begin 13: rows 1-12 hold ~1e-57 but read missing).

Which rows those are comes from the column's window record
(``opju_window_rows``); the storage header's own pair can be left over from
an operation on a row range.

A text cell outside the range is blank too, in a Text and in a Text & Numeric
column (COM, 2026-12-23).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace
from typing import TYPE_CHECKING

import numpy as np

if TYPE_CHECKING:  # opju_records imports this module
    from quantized.io.origin_project.opju_blocks import DatasetHeader
    from quantized.io.origin_project.opju_codec import DecodeBudget
    from quantized.io.origin_project.opju_records import DatasetRecord

    Decode = Callable[[bytes, DatasetHeader, DecodeBudget | None], DatasetRecord]

__all__ = ["before_begin_missing", "decode_rows"]


def before_begin_missing(rec: DatasetRecord) -> DatasetRecord:
    """``rec`` with its cells above the header's first row blank
    (``extra["hidden_leading_rows"]`` says how many rows that covers). A text or
    complex value this leaves out is counted in ``extra["stale_cells"]``; a real
    number is already a masked cell (``extra["outside_values"]``)."""
    first = rec.header.first_row
    rows = max(len(rec.values) if rec.values is not None else 0, len(rec.text or []))
    if first <= 0 or not rows:
        return rec
    k = min(first, rows)
    extra = {**rec.extra, "hidden_leading_rows": k}
    lost = 0
    values, text, imag = rec.values, rec.text, extra.get("imaginary")
    if isinstance(imag, np.ndarray):
        if values is not None:
            lost += int(np.count_nonzero(np.isfinite(values[:k])))
        imag = imag.copy()
        imag[:k] = np.nan
        extra["imaginary"] = imag
    if values is not None:
        values = values.copy()
        values[:k] = np.nan
    if text is not None:
        # a number's text view goes with its number (masked), a word is lost
        kept = extra.get("outside_values")
        lost += sum(
            1
            for i, t in enumerate(text[:k])
            if t and not (isinstance(kept, np.ndarray) and np.isfinite(kept[i]))
        )
        text = [""] * min(k, len(text)) + text[k:]
    if lost:
        stale = extra.get("stale_cells")
        extra["stale_cells"] = lost + (stale if isinstance(stale, int) else 0)
    return replace(rec, values=values, text=text, extra=extra)


def decode_rows(
    b: bytes, h: DatasetHeader, budget: DecodeBudget | None, decode: Decode
) -> DatasetRecord:
    """``h``'s record with the rows Origin shows. When the header's range is
    narrowed and no window record confirms it (``h.range_unproven``), every
    stored value is kept and ``extra["outside_saved_range"]`` counts the ones
    the header would have dropped."""
    if not h.range_unproven:
        return before_begin_missing(decode(b, h, budget))
    whole = decode(b, replace(h, first_row=0, used_rows=h.total_rows), budget)
    filled = np.zeros(h.total_rows, dtype=bool)
    if whole.values is not None:
        filled[: len(whole.values)] |= np.isfinite(whole.values)
    if whole.text is not None:
        filled[: len(whole.text)] |= np.array([bool(t) for t in whole.text], dtype=bool)
    rows = np.flatnonzero(filled)
    outside = int(np.count_nonzero((rows < h.first_row) | (rows >= h.used_rows)))
    if not outside:  # nothing to lose: the header's range as before (already paid for)
        return before_begin_missing(decode(b, h, None))
    end = max(h.used_rows, int(rows[-1]) + 1)
    rec = decode(b, replace(h, first_row=0, used_rows=end), None)
    return replace(rec, header=h, extra={**rec.extra, "outside_saved_range": outside})

