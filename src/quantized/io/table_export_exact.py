"""What makes a worksheet export read back as it was: the two places a standard
writer changes data on the way out.

Pure ``io`` layer.
"""

from __future__ import annotations

import io
from collections.abc import Sequence
from typing import Any

from quantized.io._delimiter_vote import COMMENT_CHARS, is_data_heading

__all__ = ["keep_full_precision", "write_row"]


def write_row(out: io.StringIO, writer: Any, cells: Sequence[str], delimiter: str) -> None:
    """``writer.writerow(cells)``, with the first cell quoted when the line would
    otherwise not be read back as a row.

    Our delimited readers (and many others) skip a blank line and take a line
    starting with ``#`` or ``%`` as a comment, and a lone ``[Data]`` line as a
    section heading. A column named ``#``, a text cell ``#3``, a ``%`` unit
    after an empty one, or an all-blank TSV row was therefore lost. A quoted
    first cell is the same value in any CSV reader and keeps the row."""
    start = out.tell()
    writer.writerow(cells)
    out.seek(start)
    line = out.read().strip()  # this row only: getvalue() copies the whole file
    if line and line[0] not in COMMENT_CHARS and not is_data_heading(line):
        return
    out.seek(start)
    out.truncate()
    first = '"' + cells[0].replace('"', '""') + '"'
    if len(cells) == 1:
        out.write(first + "\n")
        return
    out.write(first + delimiter)
    writer.writerow(cells[1:])


def keep_full_precision(worksheet: Any) -> None:
    """openpyxl writes a float as ``%.16g``, one digit short of a double: about
    a third of measured values came back one unit in the last place off. Each
    cell that digit matters for is written as its shortest round-trip form
    (the cell stays numeric); every other cell is written as before."""
    for row in worksheet.iter_rows():
        for cell in row:
            value = cell.value
            if cell.data_type != "n" or not isinstance(value, float):
                continue
            if float(f"{value:.16g}") != value:
                cell._value = repr(value)  # noqa: SLF001 (the setter would make it a string cell)
