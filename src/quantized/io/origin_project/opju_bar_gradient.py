"""A bar filled with a COLOUR MAP: the ramp Origin saves after the curve record (ledger F-1360).

Plot Details, Pattern tab, Fill: a gradient is the format tree's ``Pattern/Fill`` node, whose
``ShadingMode`` is 1 (lightness), 2 (two colours) or 4 (a colour map, 256 colours). In the record
(``curve_style_bar``) the mode and the direction share byte 200 (``GradDirection`` in the low five
bits, the mode's low two bits above them) and byte 217 is 2 for a mode of 4 or more; Origin's own
specimens (``variant_recipes_o4.py``, ``bar_gradient``) moved one setting at a time and the saved
bytes followed (modes 1 to 7 and directions 0 to 31 on byte 200, the ramp on the object below).

The colour map is one more packed object right after the record, before the next curve's token:
``c0 11`` and a token stream that expands to 8 header bytes (``01 00 01 00 00 01 00 00``) and 256
entries of ``RR GG BB 01``, entry 0 the colour at the START of the direction (the top for direction
0). ``Fig2.a&b_20250604`` ``Graph1`` / ``Graph2`` hold the same viridis ramp on all 14 plots
(``#FDE724`` to ``#440154``); a ramp written by this build for a red to blue map decodes entry by
entry.

How the ramp lies on a bar (judged on 1,000 pixel pictures Origin exported, per bar, positive and
NEGATIVE bars, vertical and horizontal bars: ``u`` and ``v`` are the position inside the bar's OWN
box, 0 at the left and the top): direction 0 ``v``, 1 ``1 - v``, 2 ``u``, 3 ``1 - u``, 4
``(u + v) / 2``, 5 ``(1 - u + v) / 2``, 6 ``|1 - 2v|``, 7 ``1 - |1 - 2v|``; the entry is
``255 * t``. The ramp spans each BAR's own extent, never the plot's range, and a negative bar's
ramp does not flip (entry 0 stays at its top).

Pure library: bytes in, curve fields out. Fails closed: a mode, a direction or an object that does
not fit leaves the plot as the record alone says (``barFill: "gradient"`` and no colour).
"""

from __future__ import annotations

from collections.abc import MutableMapping
from typing import Any

__all__ = ["DIRECTIONS", "apply_bar_gradient", "colour_map"]

DIRECTIONS = range(8)  # the directions a picture proves for a colour map
_OBJECT = bytes.fromhex("c011")  # the packed object's own tag, before its token stream
_HEADER = bytes.fromhex("0100010000010000")
_ENTRIES = 256
_LEN = len(_HEADER) + 4 * _ENTRIES


def _expand(b: bytes, p: int) -> bytes | None:
    """Tokens from ``p`` until ``_LEN`` bytes are out; ``None`` when a token runs off the file or
    the last one overshoots (the object must end exactly)."""
    out = bytearray()
    while len(out) < _LEN:
        if p >= len(b):
            return None
        t = b[p]
        p += 1
        if t & 0x80:
            if t & 0x40:
                if p >= len(b):
                    return None
                out += bytes((b[p],)) * ((t & 0x3F) + 3)
                p += 1
            else:
                out += bytes((t & 0x7F) + 3)
        else:
            if t == 0 or p + t > len(b):
                return None
            out += b[p : p + t]
            p += t
    return bytes(out) if len(out) == _LEN else None


def colour_map(b: bytes, start: int, end: int) -> str | None:
    """The 256 colours of the map written in ``b[start:end]`` as 1,536 hex digits (``rrggbb`` per
    entry), or ``None`` when there is no map or two different ones. The packing joins a zero run of
    the header to the entry after it (``0x80`` tokens), so the object is found by what it expands
    to: eight header bytes, then 256 entries whose fourth byte is 1."""
    found: set[str] = set()
    at = b.find(_OBJECT, start, end)
    while at >= 0:
        raw = _expand(b, at + len(_OBJECT))
        if raw is not None and raw.startswith(_HEADER):
            entries = raw[len(_HEADER) :]
            if all(entries[i] == 1 for i in range(3, len(entries), 4)):
                found.add(b"".join(entries[i : i + 3] for i in range(0, len(entries), 4)).hex())
        at = b.find(_OBJECT, at + 1, end)
    return found.pop() if len(found) == 1 else None


def apply_bar_gradient(curve: MutableMapping[str, Any], b: bytes, start: int, end: int) -> None:
    """Turn the record's ``barGradientDir`` into ``barGradient: {dir, stops}`` with the map written
    after the record; drop the claim when the map is not provable."""
    d = curve.pop("barGradientDir", None)
    if not isinstance(d, int) or d not in DIRECTIONS:
        return
    stops = colour_map(b, start, end)
    if stops is not None:
        curve["barGradient"] = {"dir": d, "stops": stops}
