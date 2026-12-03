"""Symbol colours a curve record leaves unset (ledger F-541, F-542).

Split out of ``curve_style_color``, whose docstring names the record's offsets: 76 plot type, 306
symbol colour, 310 the terminator byte (``0xff`` on a default record), 362 line colour.
"""

from __future__ import annotations

import struct

__all__ = ["follows_line_placeholder", "restyled_unset_scatter", "zero_symbol_on_placeholder_line"]

_STYLE_BYTE_OFF = 76
_SYMBOL_COLOR_OFF = 306
_COLOR_TERM_OFF = 310
_LINE_COLOR_OFF = 362
_LINE_SYMBOL_BYTE = 0xCA
_SCATTER_BYTE = 0xC9
_AUTO = 0xFFFFFFF7
_INCREMENT_PLACEHOLDER = 0x81010151


def follows_line_placeholder(record: bytes) -> bool:
    """A symbol plot whose LINE colour is the increment placeholder and whose symbol colour is
    unset (``auto`` or the zero index) is drawn in the colour the placeholder resolves to, the
    group list's (ledger F-541), on a line + symbol plot only. Measured on the member read-back:
    4 of 4 records with symbol colour 0 and 19 with ``auto`` (``group_member_oracle``)."""
    if record[_STYLE_BYTE_OFF] != _LINE_SYMBOL_BYTE:
        return False  # a scatter's automatic symbol colour reads back "auto" and is drawn dark
    line = int(struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0])
    sym = int(struct.unpack_from("<I", record, _SYMBOL_COLOR_OFF)[0])
    return line == _INCREMENT_PLACEHOLDER and sym in (_AUTO, 0)


def zero_symbol_on_placeholder_line(record: bytes) -> bool:
    """The line colour is the placeholder and the symbol colour is the explicit zero index: the
    line takes the list's colour and the symbol's EDGE is black (4 of 4 read back ``#000000``)."""
    return (
        follows_line_placeholder(record)
        and struct.unpack_from("<I", record, _SYMBOL_COLOR_OFF)[0] == 0
    )


def restyled_unset_scatter(record: bytes) -> bool:
    """A restyled scatter record (byte 310 is not ``0xff``) whose symbol colour is the zero index
    while its line colour is another, explicit one. Origin's read-back of the one such plot
    (``cleaned_data`` Graph9 ``B``) is another shape, size 0 and another colour than the record's,
    whose width is also another plot's: nothing is read from it (ledger F-542). A zero beside a
    zero line colour (Hc2 data Graph27 to Graph40, black by their saved previews) is read."""
    if record[_STYLE_BYTE_OFF] != _SCATTER_BYTE or record[_COLOR_TERM_OFF] == 0xFF:
        return False
    line = int(struct.unpack_from("<I", record, _LINE_COLOR_OFF)[0])
    return struct.unpack_from("<I", record, _SYMBOL_COLOR_OFF)[0] == 0 and line not in (0, _AUTO)
