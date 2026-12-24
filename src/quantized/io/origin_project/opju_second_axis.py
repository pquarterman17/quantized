"""A second Y axis INSIDE one graph layer: which curves are attached to it, and its scale.

Origin can draw some curves of ONE layer against the layer's second Y scale (Plot Details,
"attach to the second axis"; format tree ``Curves/All/Misc/AttachedAxis`` = 1). Drawn on the
first scale their values are read wrong (ledger F-1600).

**The flag.** A curve's 519-byte record (``opju_style_record``) is followed by a second packed
object of the same curve, ``00 <clen: varint> <run tokens>``. Byte 379 of the expanded object,
bit ``0x10``, is AttachedAxis (controlled pairs on Origin 2026b that differ in that setting alone,
and Origin's read-back of the corpus). Bit ``0x40`` of the same byte is another flag.

**The scale** is the layer's right-hand leaf of ``_cart_object`` (``opju_right_axis_range``, F-970):
From, To, step, then one ``00`` byte (the first of the values) and the scale type: ``00`` linear,
``01`` log10. A layer without ``IndividualRescale`` has no such leaf: its second scale IS the first,
so an attached curve is drawn right without one. That is read only from the two leaf forms the
specimens show for it; any other form is unread, and the curve is reported.

**The sides.** Origin's X "reverse" switch (layer record byte 45, F-340) also moves the first Y
axis to the RIGHT and the second to the left; a hand-typed ``from > to`` does not (specimens).

Pure library: bytes in, values out.
"""

from __future__ import annotations

import math
import re
from typing import Any

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_style_record import packed_extent
from quantized.io.origin_project.opju_values import read_value

__all__ = ["attached_fields", "second_axis_fields", "split_second_axis"]

# a curve record's format object: its raw start, the tag in it that precedes a string (a label
# format or a comment), and where the flag byte sits after that tag for a string of length 0.
# The tag itself moves too (byte 148 in most objects, 156 in some), so it is searched for.
_SIG = bytes.fromhex("01588009980340b3")
_STR_TAG, _TAG_FROM, _TAG_TO = bytes.fromhex("51111111"), 140, 200
_STR_LEN_OFF, _FLAG_OFF, _FLAG_BIT = 8, 230, 0x10  # both from the tag
_SEPARATORS = (0x00, 0x0A)
_MAX_GAP, _MAX_OBJECT = 4096, 20_000
# the right-axis leaf of a layer whose second scale is the first one (no IndividualRescale)
_LINKED = (bytes.fromhex("0d04078c"), bytes.fromhex("0d041d8001"))
_X_REVERSE_OFF, _REVERSE_BIT = 45, 0x08
_TYPES = {0: False, 1: True}  # Scale2/Type -> log10


def attached_fields(b: bytes, tag_pos: int) -> dict[str, bool]:
    """``{"secondY": True}`` when the curve whose record starts at ``tag_pos`` is attached to the
    layer's second Y axis, else ``{}`` (also when no format object follows the record).

    The object is the next one after the record that starts with ``_SIG``: most follow at once,
    the first plot of a group has other property blocks in between."""
    extent = packed_extent(b, tag_pos)
    if extent is None:
        return {}
    end = extent[0] + extent[1]
    at = b.find(_SIG, end, end + _MAX_GAP)
    if at < end + 2:
        return {}
    if b[at - 2] & 0x80:  # a two-byte length, low bits first
        clen, lead = (b[at - 2] & 0x7F) | (b[at - 1] << 7), at - 3
    else:
        clen, lead = b[at - 1], at - 2
    if lead < end or b[lead] not in _SEPARATORS:
        return {}
    obj = rle_expand(b, at, clen, _MAX_OBJECT)
    tag = -1 if obj is None else obj.find(_STR_TAG, _TAG_FROM, _TAG_TO)
    if obj is None or tag < 0:
        return {}
    length = obj[tag + _STR_LEN_OFF : tag + _STR_LEN_OFF + 4]
    flag = tag + _FLAG_OFF + int.from_bytes(length, "little")
    if flag >= len(obj) or not obj[flag] & _FLAG_BIT:
        return {}
    return {"secondY": True}


def _scale(leaf: bytes) -> bool | None:
    """Whether the second scale of a right-axis leaf that holds its range is log10; ``None`` for a
    scale type that is neither linear nor log10."""
    at = 3 + leaf[2] + 1  # past the flags and one 00, as right_axis_range reads them
    for _ in range(3):
        got = read_value(leaf, at)
        if got is None:
            return None
        at = got[1]
    return _TYPES.get(leaf[at]) if at < len(leaf) else None


def second_axis_fields(
    b: bytes, anchor: int, end: int, curves: list[dict[str, Any]]
) -> dict[str, Any]:
    """The figure fields of a layer (``b[anchor:end]``) with a curve attached to its second Y axis:

    - ``second_y``: ``{"from", "to", "step", "log"}`` of the second scale, plus
      ``"left": True`` when Origin draws it on the LEFT;
    - nothing when the second scale is the first one (the curves are right on it);
    - ``second_y_unread``: ``True`` when the scale cannot be read, so the attached curves are
      drawn on the first scale and the figure must say so.

    ``{}`` when no curve is attached."""
    if not any(c.get("secondY") for c in curves):
        return {}
    # imported here: both modules reach the curve reader, which imports this one
    from quantized.io.origin_project.opju_layer_record import authenticated_record
    from quantized.io.origin_project.opju_right_axis_range import (
        cart_objects,
        parse_cart,
        right_axis_range,
    )

    unread = {"second_y_unread": True}
    objs = cart_objects(b, anchor, end)
    cart = parse_cart(objs[0]) if len(objs) == 1 else None
    if cart is None:
        return unread
    leaf = cart[1][1][1][1]
    span = right_axis_range(objs[0])
    if span is None:
        return {} if leaf.startswith(_LINKED) else unread
    log = _scale(leaf)
    record = authenticated_record(b, anchor)
    if log is None or record is None or span["from"] == span["to"]:
        return unread
    left = bool(record[_X_REVERSE_OFF] & _REVERSE_BIT)
    return {"second_y": {**span, "log": log, **({"left": True} if left else {})}}


_PLOT_CODE = re.compile(r"%\((\d+)\)")  # lib/originCurveText.ts LEGEND_CODE_RE
_SHAPES = ("drawn_shapes", "region_shades")
# what draws a whole layer as something else than curves on two scales
_UNSPLITTABLE = ("map", "ternary", "bar_categories")


def split_second_axis(figures: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figures`` with every layer that holds a ``second_y`` scale turned into what the app already
    draws: the layer and a second layer on the same frame, one per scale, so the double-Y paths
    (screen, export, page panels) draw each curve against its own scale with its own title.

    The layer that keeps the number is the one Origin draws on the LEFT. A layer whose curves are
    ALL attached just takes the second scale. A layer drawn as something else than curves keeps
    them on the first scale and says so (``second_y_unread``)."""
    out: list[dict[str, Any]] = []
    top: dict[str, int] = {}
    for fig in figures:
        top[fig["name"]] = max(top.get(fig["name"], 0), int(fig.get("layer") or 1))
    for fig in figures:
        scale = fig.pop("second_y", None)
        if scale is None:
            out.append(fig)
        elif any(key.startswith("stat_") for key in fig):
            out.append(fig)  # a box or violin layer reads its own right axis (F-965, F-967)
        elif any(fig.get(key) for key in _UNSPLITTABLE):
            out.append({**fig, "second_y_unread": True})
        elif _same_scale(fig, scale):
            out.append(fig)  # the same scale twice: every curve is right where it is
        else:
            name = fig["name"]
            halves = _halves(fig, scale)
            for i, half in enumerate(halves[1:], 1):
                half["layer"] = top[name] + i
            top[name] += len(halves) - 1
            out.extend(halves)
    return out


def _same_scale(fig: dict[str, Any], scale: dict[str, Any]) -> bool:
    return (scale["from"], scale["to"], scale["log"]) == (fig["y_from"], fig["y_to"], fig["y_log"])


def _moved(
    items: list[dict[str, Any]], fig: dict[str, Any], scale: dict[str, Any]
) -> list[dict[str, Any]]:
    """``items`` (shapes, notes) restated from the layer's first Y scale to its second, so they
    stay where Origin draws them. An item with no place on a log scale is dropped."""
    a, b, log_in = fig["y_from"], fig["y_to"], fig["y_log"]
    c, d, log_out = scale["from"], scale["to"], scale["log"]

    def move(v: float) -> float:
        u, lo, hi = (math.log10(x) if log_in else x for x in (v, a, b))
        low, high = (math.log10(x) if log_out else x for x in (c, d))
        w = low + (u - lo) / (hi - lo) * (high - low)
        return float(10**w if log_out else w)

    out = []
    for item in items:
        try:
            new: dict[str, Any] = dict(item)
            new.update({k: move(item[k]) for k in ("y", "y1", "y2") if k in item})
            if "pts" in item:
                new["pts"] = [[x, move(y)] for x, y in item["pts"]]
        except (ValueError, ZeroDivisionError, OverflowError):
            continue
        out.append(new)
    return out


def _renumbered(labels: list[str], keep: list[int]) -> list[str]:
    """``labels`` with each ``%(n)`` (the layer's nth plot) counting the half's own curves; one
    that names a plot of the other half is left empty."""
    place = {str(old + 1): new + 1 for new, old in enumerate(keep)}

    def own(label: str) -> str:
        if any(n not in place for n in _PLOT_CODE.findall(label)):
            return ""
        return _PLOT_CODE.sub(lambda m: f"%({place[m.group(1)]})", label)

    return [own(label) for label in labels]


def _halves(fig: dict[str, Any], scale: dict[str, Any]) -> list[dict[str, Any]]:
    """The layer(s) of one figure: ``[left]`` or ``[left, right]``."""
    curves = fig.get("curves") or []
    labels = fig.get("legend_labels") or []
    divide = fig.get("tick_label_divide") or {}

    def half(second: bool) -> dict[str, Any]:
        keep = [i for i, c in enumerate(curves) if bool(c.get("secondY")) is second]
        new = {**fig, "curves": [curves[i] for i in keep]}
        if len(labels) == len(curves):
            new["legend_labels"] = _renumbered([labels[i] for i in keep], keep)
        new.pop("legend_order", None)  # it counts the whole layer's plots
        if not second:
            title, hidden = fig.get("y_title", ""), fig.get("y_title_hidden")
            factor = divide.get("left")
        else:
            title, hidden = fig.get("y2_title", ""), fig.get("y2_title_hidden")
            factor = divide.get("right", divide.get("left"))
            new.update(y_from=scale["from"], y_to=scale["to"], y_step=scale["step"])
            new["y_log"] = scale["log"]
            new.pop("y_scale_type", None)
        new.update(y_title=title, y2_title="")
        new.pop("y_title_hidden", None)
        new.pop("y2_title_hidden", None)
        if hidden or not title:  # Origin draws no title object: none, never a column name
            new.update(y_title_hidden=True, y2_title_hidden=True)
        x_sides = {k: v for k, v in divide.items() if k in ("bottom", "top")}
        new.pop("tick_label_divide", None)
        if x_sides or factor is not None:
            y_side = {} if factor is None else {"left": factor}
            new["tick_label_divide"] = {**x_sides, **y_side}
        return new

    if all(c.get("secondY") for c in curves):
        only = half(True)
        for key in ("annotation_marks", *_SHAPES):
            if only.get(key):
                only[key] = _moved(only[key], fig, scale)
        return [only]
    first, second = half(False), half(True)
    second["annotations"] = []  # the layer's text stays on the first scale, where it was placed
    second.pop("annotation_marks", None)
    pair = [second, first] if scale.get("left") else [first, second]
    for key in ("legend_pos", "legend_title", "page_notes"):  # one box, one set of notes
        if key in pair[1]:
            pair[1][key] = None if key == "legend_pos" else type(pair[1][key])()
    pair[1].pop("legend_boxes", None)
    for key in _SHAPES:  # drawn in the left half's units (lib/originPanelPairs.ts pairShapes)
        pair[0].pop(key, None)
        pair[1].pop(key, None)
        items = fig.get(key)
        if items:
            pair[0][key] = _moved(items, fig, scale) if scale.get("left") else items
    return pair
