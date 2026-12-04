"""A line a curve record does not draw (ledger F-542).

Split out of ``curve_style_color``, whose docstring names the record's offsets: 76 plot type, 306
symbol colour, 310 the terminator byte (``0xff`` on a default record), 362 line colour.
"""

from __future__ import annotations

__all__ = ["draws_no_line"]

_CONNECT_OFF = 17
_STYLE_BYTE_OFF = 76
_LINE_SYMBOL_BYTE = 0xCA


def draws_no_line(record: bytes) -> bool:
    """A line + symbol plot whose connect byte (17, ``get %C -l``) is 0: no line joins its points,
    Origin shows the symbols alone (F-542). Byte 17 equals Origin's own value in 7,000 of 7,000
    plots of ``curve_style_oracle``: 0 for every scatter (1,157) and for 10 line + symbol plots
    (``cleaned_data`` Graph10 to Graph13, ``SpecGraph1``). Read for this one value only: any other
    line or line + symbol plot stays continuous (ledger R-01)."""
    return record[_STYLE_BYTE_OFF] == _LINE_SYMBOL_BYTE and record[_CONNECT_OFF] == 0
