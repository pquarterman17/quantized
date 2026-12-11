"""A ``.opj`` plot Origin draws against the row number is not drawn against a column (F-907).

A line / scatter / box plot whose anchor record names no X, on a sheet with NO X-designated
column, has ``xof`` = ``_A`` in Origin (the row number; COM read-back of
``DATA-metaG-Diversity-Index-Shannon-SF-DCM-OCT`` Graph1). The reader's first-column fallback X
is then wrong -- a plot of column ``A`` would be drawn against itself -- so the curve is left out
with a named reason instead. A histogram / bar has no X of its own and is not touched.

Pure library: bytes and the sheet's designations in, a reason (or ``""``) out.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence

__all__ = ["X_NOT_RESOLVED", "Y_IS_X_COLUMN", "row_numbered_reason"]

Y_IS_X_COLUMN = "y_is_x_column"
X_NOT_RESOLVED = "x_not_resolved"
_PLOT_TYPE_OFF = 76  # `opj_curves._PLOT_TYPE_OFF`, the anchor's plot-type byte
_DESIGNATION_X = 3
_XY_PLOT_TYPES = frozenset({200, 201, 202, 206})  # line, scatter, line + symbol, box (row-less)


def row_numbered_reason(
    payload: bytes,
    book: str,
    col: str,
    x: str | None,
    recorded: bool,
    col_order: Mapping[str, Sequence[tuple[str, int]]] | None,
) -> str:
    """Why an inferred-X plot is not drawn (``""`` = nothing against it)."""
    if recorded or len(payload) <= _PLOT_TYPE_OFF or payload[_PLOT_TYPE_OFF] not in _XY_PLOT_TYPES:
        return ""
    if x == col:  # the fallback X is the plotted column itself
        return Y_IS_X_COLUMN
    if col_order is not None and book in col_order:
        if not any(d == _DESIGNATION_X for _, d in col_order[book]):
            return X_NOT_RESOLVED
    return ""
