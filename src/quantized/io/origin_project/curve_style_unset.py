"""Symbol colours a curve record leaves unset, and a line it does not draw (ledger F-541, F-542).

Split out of ``curve_style_color``, whose docstring names the record's offsets: 76 plot type, 306
symbol colour, 310 the terminator byte (``0xff`` on a default record), 362 line colour.
"""

from __future__ import annotations

import struct

__all__ = ["draws_no_line", "follows_line_placeholder", "zero_symbol_on_placeholder_line"]

_CONNECT_OFF = 17
_STYLE_BYTE_OFF = 76
_SYMBOL_COLOR_OFF = 306
_LINE_COLOR_OFF = 362
_LINE_SYMBOL_BYTE = 0xCA
_AUTO = 0xFFFFFFF7
_INCREMENT_PLACEHOLDER = 0x81010151


def draws_no_line(record: bytes) -> bool:
    """A line + symbol plot whose connect byte (17, ``get %C -l``) is 0: no line joins its points,
    Origin shows the symbols alone (F-542). Byte 17 equals Origin's own value in 7,000 of 7,000
    plots of ``curve_style_oracle``: 0 for every scatter (1,157) and for 10 line + symbol plots
    (``cleaned_data`` Graph10 to Graph13, ``SpecGraph1``). Read for this one value only: any other
    line or line + symbol plot stays continuous (ledger R-01)."""
    return record[_STYLE_BYTE_OFF] == _LINE_SYMBOL_BYTE and record[_CONNECT_OFF] == 0


def follows_line_placeholder(record: bytes) -> bool:
    """A symbol plot whose LINE colour is the increment placeholder and whose symbol colour is
    unset (``auto`` or the zero index) is drawn in the colour the placeholder resolves to, the
    group list's (ledger F-541), on a line + symbol plot only. Measured on the member read-back:
    4 of 4 records with symbol colour 0 and 19 with ``auto`` (``group_member_oracle``)."""
    if record[_STYLE_BYTE_OFF] != _LINE_SYMBOL_BYTE:
        return False  # a scatter's automatic symbol colour reads back "auto" and is drawn dark
    line = int(struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0])
    sym = int(struct.unpack_from("<I", record, _SYMBOL_COLOR_OFF)[0])
    if sym == 0 and draws_no_line(record):
        return False  # symbols alone, and they are black
    return line == _INCREMENT_PLACEHOLDER and sym in (_AUTO, 0)


def zero_symbol_on_placeholder_line(record: bytes) -> bool:
    """The line colour is the placeholder and the symbol colour is the explicit zero index: the
    line takes the list's colour and the symbol's EDGE is black (4 of 4 read back ``#000000``)."""
    return (
        follows_line_placeholder(record)
        and struct.unpack_from("<I", record, _SYMBOL_COLOR_OFF)[0] == 0
    )
