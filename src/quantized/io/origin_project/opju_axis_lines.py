"""Which axis LINES of a layer Origin draws (``layer.x|y.showAxes``, F-1260).

The first axis record of each axis (record 3 for X, 9 for Y of the twelve plain axis records,
:mod:`opju_tick_labels`) carries the "show axis and ticks" flag of the bottom / left side in byte 38
(``0x40`` in an ``.opj`` and in older ``.opju`` files, ``0x80`` in files Origin 2026b saved),
exactly where the opposite side's flag is (record 5 / 11, :mod:`tick_extras`, F-1110). Origin's own
``layer.x.showAxes`` is the bit field of the two sides of an axis (1 bottom or left, 2 top or
right): bit 1 equals the flag of the first record and bit 2 the flag of the second.

What is said: ``{"axis_sides": ["bottom", "left"]}``, the sides whose line Origin draws, ONLY when
that is not all four (a boxed layer says nothing) and only for a layer of the plain twelve-record
shape (each of the four side records carries ``f7 ff``, or ``00 00`` where the side was never set,
F-1172), so a layer of another shape keeps the box it had. Judged against COM over 792 such layers
of the ``.opju`` corpus (79 of them with a never-set side): all equal (F-1527).

**Decimal places (``layer.x|y.label.decPlaces``, F-1262).** The first SIDE record of an axis (2 for
X, 8 for Y) holds them in the low nibble of byte 38 (``0x40 | decimals``) once the setting is edited
in Origin, which sets bit ``0x80`` of its byte 37 (the type nibble stays 0: numbers, and the
number-format bits stay 0: Decimal). Specimens (``axis_decimals``): ``decPlaces`` 0, 1, 2, 3, 6 on
Y and 0, 2 on X move exactly those two bytes (``0x00`` -> ``0x80`` and ``0x40`` -> ``0x40 | n``) and
read back equal; a clear edited bit is Origin's automatic ``-1``, drawn with as many decimals as the
tick step needs. Read for an axis that shows its numbers (the side's flag set) as plain Decimal
numbers (the type nibble and the number-format bits of byte 37 clear): ``{"tick_decimals": {"y": 2,
"x": -1}}``, ``-1`` = automatic. Judged against ``layer.<axis>.label.decPlaces`` of 11 layers of
one project (``tools/origin_compare/judge_axis_lines.py``): 19 equal, 0 different; the 9 it leaves
out are axes with hidden numbers or a scientific format.

Pure library: records in, a dict out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_stat_labels import _SIDE_ID

__all__ = ["axis_lines_of_records", "tick_decimals_of_records"]

_RECORDS = 12
_SIDE_RECORDS = (2, 4, 8, 10)
_SIDE_IDS = (_SIDE_ID, b"\x00\x00")  # set, or never set (F-1172)
_SIDES = (("bottom", 3), ("top", 5), ("left", 9), ("right", 11))  # side -> its axis record
_SHOWN_BYTE = 38
_SHOWN = 0xC0


def axis_lines_of_records(recs: list[bytes]) -> dict[str, list[str]]:
    """``{"axis_sides": [sides]}`` for a layer that draws fewer than four axis lines, or ``{}``
    (all four drawn, or a layer that is not the plain twelve-record shape)."""
    if len(recs) != _RECORDS or any(recs[i][15:17] not in _SIDE_IDS for i in _SIDE_RECORDS):
        return {}
    shown = [name for name, i in _SIDES if recs[i][_SHOWN_BYTE] & _SHOWN]
    return {"axis_sides": shown} if len(shown) < 4 else {}


_SIDE = {"x": 2, "y": 8}
_TYPE_AND_FORMAT = 0x7F  # byte 37 below the edited bit: label type nibble and number-format bits
_EDITED = 0x80
_MAX_DECIMALS = 15


def tick_decimals_of_records(recs: list[bytes]) -> dict[str, dict[str, int]]:
    """``{"tick_decimals": {"y": 2, "x": -1}}`` (``-1`` automatic) for the axes whose numbers Origin
    prints as plain Decimal numbers, or ``{}``."""
    if len(recs) != _RECORDS or any(recs[i][15:17] != _SIDE_ID for i in _SIDE_RECORDS):
        return {}
    out: dict[str, int] = {}
    for axis, i in _SIDE.items():
        b37 = recs[i][37]
        if b37 & _TYPE_AND_FORMAT or not recs[i][_SHOWN_BYTE] & _SHOWN:
            continue
        out[axis] = recs[i][_SHOWN_BYTE] & 0x0F if b37 & _EDITED else -1
    return {"tick_decimals": out} if out else {}
