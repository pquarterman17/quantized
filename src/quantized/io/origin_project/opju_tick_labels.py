"""Which axes of a layer show NO tick numbers (``Axes/X|Y/Labels``, F-883).

**Where.** The same twelve 519-byte axis records ``opju_tick_size`` and ``opju_stat_labels`` read:
per axis ``1200``, ``1200``, side, axis, side, axis (X first, then Y). The two SIDE records of an
axis (id ``f7 ff``) are the bottom / left labels and the top / right labels. Byte 38 of a side
record holds the side's "show tick labels" flag: the value 64 (``0x40``) when Origin shows that
side's numbers, 128 (``0x80``) in files Origin 2026b saved itself, 0 when it hides them; the low six
bits are the label type (``opju_stat_labels``, F-381) and are not read here. Origin's own
``layer.x.showLabels`` / ``layer.y.showLabels`` read back as a bit field of the two sides (1 bottom
or left, 2 top or right, 3 both, 0 none): the side bits equal the flags, side for side.

**Sides Origin never set (F-1172).** On a layer that sits over another (an overlaid reference
pattern, a second Y layer) a side record that no one set carries the id ``0000`` and byte 38 = 0,
not ``f7 ff``. The layer still reads as long as ONE of its four side records is ``f7 ff`` (a layer
with none is a ghost, read as nothing) and every other one is ``0000``. Judged against Origin's own
``showLabels`` of 15 projects: 57 layers newly read, 63 hidden axes, 63 equal, 0 different.

**What is read.** An axis whose BOTH sides hide their numbers (``showLabels == 0``). An axis that
shows its numbers on one side only (Y numbers at the right of a layer) is not reported: quantized
draws no numbers on a top or right side of a plain layer, so hiding the other side too would leave
the axis bare where Origin shows numbers. A layer whose axis records are not the 2D shape (twelve
records, four side records carrying ``f7 ff``) reads nothing.

**The number format (F-1151, corrected by F-1700).** The same side record's byte 37 packs the
label type in its low nibble (0 = numbers) and Origin's ``layer.x.label.numFormat`` in the high
one: bits 4 to 6 hold ``numFormat - 1`` (a default axis, 0, is format 1) and bit 7 is set once
the format has been edited. Format 6 is CUSTOM DISPLAY, not percent: what is drawn is the
format string (``layer.y.label.custom$``, ``opju_cart_ticks``). PERCENT (``-20%`` ... ``20%``:
value times 100, then ``%``) is format 6 AND the string ``#%``. Proof (Origin's own exports, one
field at a time): ``#%`` draws percent, ``.1`` / ``.3`` / empty draw plain numbers under format
6, and ``#%`` under format 1 draws plain numbers. The numbers at the right of a second layer
follow that layer's ``layer.y2.label``, never its ``layer.y.label``. Only the primary sides
(bottom for X, left for Y), and only while they show their numbers, are read; only percent is
reported, as only percent has a counterpart on the screen (``AxisFormat.percent``).

Pure library: bytes in, a dict out.
"""

from __future__ import annotations

from typing import Any

from quantized.heavy_import import heavy_imports
from quantized.io.origin_project.element_scale import SCALE_RECORD, element_scale
from quantized.io.origin_project.layer_frame_lines import with_box_lines
from quantized.io.origin_project.opju_axis_lines import (
    axis_lines_of_records,
    tick_decimals_of_records,
)
from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_stat_labels import _AXIS_HEAD, _AXIS_LEN, _SIDE_ID
from quantized.io.origin_project.tick_extras import tick_extras_of_records
from quantized.io.origin_project.tick_marks import tick_marks_of_records

__all__ = [
    "LABEL_SHOWN_BITS",
    "axis_flags",
    "hidden_label_axes",
    "hidden_label_axes_of_records",
    "tick_number_formats_of_records",
]

LABEL_SHOWN_BITS = 0xC0  # 0x40 (older files) or 0x80 (Origin 2026b): the side shows its numbers
_RECORDS = 12
_SIDE_IDS = (_SIDE_ID, b"\x00\x00")
_ANCHOR_LEN = 4  # the layer anchor ``03 00 00 1f|5f`` that ``start`` follows
_SIDES = {"x": (2, 4), "y": (8, 10)}  # axis -> its two side records (bottom/left, top/right)


def axis_records(b: bytes, start: int, end: int) -> list[bytes]:
    """The expanded plain axis records (519 bytes, type ``0x0B``) of the layer window."""
    recs: list[bytes] = []
    for m in _AXIS_HEAD.finditer(b, start, end):
        e = rle_expand(b, m.start() + 2, m.group(1)[0], 4096)
        if e is not None and len(e) == _AXIS_LEN and e[6] == 0x0B:
            recs.append(e)
    return recs


def hidden_label_axes(b: bytes, start: int, end: int) -> dict[str, list[str]]:
    """``{"tick_labels_hidden": ["x", "y"]}`` (only the axes that show no numbers on either side)
    for the layer window ``b[start:end)``, or ``{}`` when every axis shows numbers or the layer is
    not the 2D shape."""
    return hidden_label_axes_of_records(axis_records(b, start, end))


def axis_flags(b: bytes, start: int, end: int) -> dict[str, Any]:
    """The hidden tick numbers (F-883), tick marks (F-1067), opposite sides and minor counts
    (F-1110, F-1111) of the layer window."""
    # imported here: opju_layer_record reaches figure_layers, which imports this module
    with heavy_imports("quantized.io.origin_project.opju_label_dataset"):
        from quantized.io.origin_project.opju_label_dataset import label_refs_of_records
    with heavy_imports("quantized.io.origin_project.opju_layer_record"):
        from quantized.io.origin_project.opju_layer_record import (
            authenticated_record,
            expand_sparse,
        )

    with heavy_imports("quantized.io.origin_project.opju_cart_ticks"):
        from quantized.io.origin_project.opju_cart_ticks import (
            cart_custom_formats,
            cart_tick_names,
        )
    with heavy_imports("quantized.io.origin_project.opju_ref_lines"):
        from quantized.io.origin_project.opju_ref_lines import layer_ref_lines

    with heavy_imports("quantized.io.origin_project.opju_special_ticks"):
        from quantized.io.origin_project.opju_special_ticks import cart_special_ticks

    recs = axis_records(b, start, end)
    custom = cart_custom_formats(b, start, end)
    layer = authenticated_record(b, start - _ANCHOR_LEN)  # the layer record (fixed form only)
    wide = expand_sparse(b, start - _ANCHOR_LEN, SCALE_RECORD) if layer is not None else None
    look = {
        **axis_lines_of_records(recs),
        **tick_marks_of_records(recs),
        **tick_extras_of_records(recs, layer),
    }
    return {
        **hidden_label_axes_of_records(recs),
        **tick_number_formats_of_records(recs, custom),
        **element_scale(wide),  # the size Origin draws the layer's symbols and lines at (F-1540)
        **with_box_lines(look, wide),  # the frame and the opposite lines draw sides too (F-1531)
        **tick_decimals_of_records(recs),
        **label_refs_of_records(recs),  # F-1321, resolved by apply_label_datasets
        **cart_tick_names(b, start, end),  # F-1470, the layer's own typed tick table
        **cart_special_ticks(b, start, end),  # F-1701, resolved by apply_special_ticks
        **({"_custom_display": custom} if custom else {}),  # ... which needs it
        **layer_ref_lines(b, start, end),  # F-1560, the reference lines the layer draws
    }


def hidden_label_axes_of_records(recs: list[bytes]) -> dict[str, list[str]]:
    """The same answer from the layer's expanded axis records (an ``.opj`` stores them as plain
    519-byte blocks, F-1066): ``{}`` unless there are exactly twelve and the four side records
    carry ``f7 ff``."""
    if len(recs) != _RECORDS:
        return {}
    ids = [recs[i][15:17] for pair in _SIDES.values() for i in pair]
    if any(i not in _SIDE_IDS for i in ids) or all(i != _SIDE_ID for i in ids):
        return {}  # sides never set read 0000 (F-1172); a layer with no set side is a ghost
    hidden = [
        axis
        for axis, pair in _SIDES.items()
        if not any(recs[i][38] & LABEL_SHOWN_BITS for i in pair)
    ]
    return {"tick_labels_hidden": hidden} if hidden else {}


_CUSTOM = 6  # Origin's numFormat 6, "Custom display" (module docstring)
_PERCENT_PATTERN = "#%"  # the one custom string proven (and found) to be percent


def tick_number_formats_of_records(
    recs: list[bytes], custom: dict[str, str]
) -> dict[str, Any]:
    """``{"tick_number_format": {"y": "percent"}}`` for the axes whose primary side shows numbers
    (label type 0) in Origin's custom display with the percent string (``custom``, the layer's
    ``cart_custom_formats``), and ``number_format_not_drawn`` (``x`` / ``y`` / ``top`` / ``right``)
    for every other shown side in custom display, whose string is unread or not percent; else ``{}``
    (same 2D-shape test as the hidden numbers)."""
    if len(recs) != _RECORDS:
        return {}
    # F-1172's ``0000`` sides are proven for the shown/hidden bits only (Origin's showLabels); the
    # number format of such a layer is not, so it stays unread here.
    if any(recs[i][15:17] != _SIDE_ID for pair in _SIDES.values() for i in pair):
        return {}
    out: dict[str, str] = {}
    unread: list[str] = []
    for axis, pair in _SIDES.items():
        for i, side in zip(pair, (axis, {"x": "top", "y": "right"}[axis]), strict=True):
            code = recs[i][37]
            if not (recs[i][38] & LABEL_SHOWN_BITS and code & 0x0F == 0):
                continue
            if ((code >> 4) & 7) + 1 != _CUSTOM:
                continue
            if side == axis and custom.get(axis) == _PERCENT_PATTERN:
                out[axis] = "percent"
            else:
                unread.append(side)
    return {
        **({"tick_number_format": out} if out else {}),
        **({"number_format_not_drawn": unread} if unread else {}),
    }
