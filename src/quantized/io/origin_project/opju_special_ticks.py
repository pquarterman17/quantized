"""The labels an author typed on single ticks (Origin's "Special Tick Labels"), F-1701.

**Where.** Each side of each axis keeps them as the first value of its leaf in the layer's
``_cart_object`` tree (``opju_cart_ticks``), the tree Origin shows as
``Axes/<X|Y>/Specials/<side>Specials``::

    <count> ( <type> [float64 position, type bit 0x02] [<len> text, type bit 0x20] ) x count

A second layer's long leaf form puts ``ff ff 03`` before the count. The type byte is Origin's own
``Special<N>.Type``.

**What Origin draws** (one-change copies of ``Figure_14`` / ``Figure_20``, Origin's own exports).
The list OVERRIDES single ticks and replaces nothing else: every other major tick keeps its
automatic number; a typed tick between two majors is added; one outside the axis range is not
drawn; an empty text draws blank. ``0x23`` text at a position, ``0x20`` / ``0x21`` text at the
axis begin / end, ``0x10`` no number at the axis begin, ``0x13`` at 0 no number at 0.

**What is drawn here.** The app lays the list over its own automatic ticks
(``calc.axis_typed_overlay``, ``lib/typedTickOverlay.ts``), for the bottom X / left Y axis only, and
only when every major tick in the range is either typed or a whole number the app writes the same
way. A blank is drawn only on the frame's corner. A text at the axis begin / end is kept at that
value (Origin moves it with the end, where it would stand on another number). Everything else is
reported in ``typed_ticks_not_drawn`` (the import's list of what is missing): a top or right axis, a
second layer, a no-text entry of another kind (it shows an automatic number this module does not
reproduce).

Pure library: bytes and figure dicts in, figure dicts out.
"""

from __future__ import annotations

import math
import struct
from typing import Any

from quantized.io.origin_project.opju_right_axis_range import cart_objects, parse_cart

__all__ = ["KEY", "NOT_DRAWN_KEY", "apply_special_ticks", "cart_special_ticks", "leaf_specials"]

KEY = "typed_ticks"  # {"x": {"at": [...], "labels": [...]}, "y": ...}
NOT_DRAWN_KEY = "typed_ticks_not_drawn"  # a list out of "x", "y", "top", "right"
_SCRATCH = "_special_ticks"
_MAX = 50  # ``MAX_CUSTOM_TICKS``
_VALUE_BIT, _TEXT_BIT = 0x02, 0x20
_TYPES = (0x00, 0x10, 0x13, 0x20, 0x21, 0x23)
_LONG_FORM = b"\xff\xff\x03"

Entry = tuple[int, float | None, str | None]


def _table(leaf: bytes, p: int) -> tuple[list[Entry], int] | None:
    if p >= len(leaf) or not 1 <= leaf[p] <= _MAX + 2:
        return None
    count, p = leaf[p], p + 1
    out: list[Entry] = []
    for _ in range(count):
        if p >= len(leaf) or leaf[p] not in _TYPES:
            return None
        kind, p = leaf[p], p + 1
        value: float | None = None
        text: str | None = None
        if kind & _VALUE_BIT:
            if p + 8 > len(leaf):
                return None
            value = struct.unpack_from("<d", leaf, p)[0]
            p += 8
            if not math.isfinite(value):
                return None
        if kind & _TEXT_BIT:
            ln = leaf[p] if p < len(leaf) else 0x80
            raw = leaf[p + 1 : p + 1 + ln]
            if ln >= 0x80 or len(raw) != ln:
                return None
            try:
                text = raw.decode("utf-8")
            except UnicodeDecodeError:
                return None
            p += 1 + ln
        out.append((kind, value, text))
    return out, p


def leaf_specials(leaf: bytes) -> list[Entry] | None:
    """The typed entries at the head of a leaf's values, or ``None`` when there is no such table
    with at least one text in it."""
    found = typed_table(leaf)
    return None if found is None else found[0]


def typed_table(leaf: bytes) -> tuple[list[Entry], int] | None:
    """``(entries, the offset after them)`` of the table at the head of a leaf's values, with at
    least one text in it. Three head shapes; exactly one may parse."""
    if len(leaf) < 6 or leaf[1] != 4:
        return None
    base = 3 + leaf[2]
    starts = [base]
    if leaf[base : base + 3] == _LONG_FORM:
        starts.append(base + 3)
    if base < len(leaf) and leaf[base] in (0x08, 0x0A):
        starts.append(base + 1)  # the F-1470 name-table head
    found = [
        t
        for t in (_table(leaf, p) for p in starts)
        if t is not None and any(e[2] is not None for e in t[0])
    ]
    return found[0] if len(found) == 1 else None


def cart_special_ticks(b: bytes, start: int, end: int) -> dict[str, Any]:
    """The scratch entry of a layer window: its typed tables by side ``x`` / ``top`` / ``y`` /
    ``right``, else ``{}``."""
    objs = cart_objects(b, start, end)
    cart = parse_cart(objs[0]) if len(objs) == 1 else None
    if cart is None:
        return {}
    found: dict[str, list[Entry]] = {}
    for sides, (_group, leaves) in zip((("x", "top"), ("y", "right")), cart[1], strict=True):
        for side, leaf in zip(sides, leaves, strict=True):
            table = leaf_specials(leaf)
            if table is not None:
                found[side] = table
    return {_SCRATCH: found} if found else {}


def _number(v: float) -> str | None:
    """``v`` as the app writes a whole number, else ``None``."""
    return str(int(v)) if v == int(v) and abs(v) < 1e6 else None


def _majors(lo: float, hi: float, step: float | None, log: bool) -> list[float] | None:
    if not step or step <= 0 or not lo < hi:
        return None
    if log:
        if step != 1 or lo <= 0:
            return None
        first, last = math.ceil(math.log10(lo) - 1e-9), math.floor(math.log10(hi) + 1e-9)
        return [10.0**k for k in range(first, last + 1)]
    n = math.floor((hi - lo) / step + 1e-9)
    return [lo + k * step for k in range(n + 1)] if n <= _MAX else None


def _slot(at: float, pool: list[float], tol: float) -> float:
    return next((p for p in pool if abs(p - at) <= tol), at)


def _redundant(fig: dict[str, Any], axis: str, table: list[Entry]) -> bool:
    """Every entry only repeats the number already on a major tick: nothing is missing."""
    lo, hi = fig.get(f"{axis}_from"), fig.get(f"{axis}_to")
    if not isinstance(lo, (int, float)) or not isinstance(hi, (int, float)):
        return False
    majors = _majors(lo, hi, fig.get(f"{axis}_step"), bool(fig.get(f"{axis}_log"))) or []
    for kind, value, text in table:
        at = lo if kind == 0x20 else hi if kind == 0x21 else value
        if kind == 0x00:
            continue
        if text is None or at is None or at not in majors or text != _number(at):
            return False
    return True


def _typed(fig: dict[str, Any], axis: str, table: list[Entry]) -> dict[str, Any] | None | bool:
    """The app's ``{"at", "labels"}`` for ``table`` on ``axis``; ``False`` when it changes nothing
    (every entry is the number already there); ``None`` when it cannot be drawn faithfully."""
    lo, hi = fig.get(f"{axis}_from"), fig.get(f"{axis}_to")
    log = bool(fig.get(f"{axis}_log"))
    if not isinstance(lo, (int, float)) or not isinstance(hi, (int, float)):
        return None
    majors = _majors(lo, hi, fig.get(f"{axis}_step"), log)
    if majors is None:
        return None
    tol = (hi - lo) * 1e-9 if not log else lo * 1e-9
    slots: dict[float, str] = {}
    for kind, value, text in table:
        if kind == 0x00:
            continue
        if kind == 0x13 and value != 0:
            return None
        where = lo if kind in (0x10, 0x20) else hi if kind == 0x21 else value
        assert where is not None  # every other type carries a position
        if text is not None and ("\\" in text or "%(" in text or "$(" in text):
            return None  # Origin escapes / substitutions: not the text drawn
        where = _slot(where, majors, tol)
        label = (text or "").strip()
        if slots.setdefault(where, label) != label:
            return None
    inside = {p: s for p, s in slots.items() if lo - tol <= p <= hi + tol}
    if all(s and p in majors and s == _number(p) for p, s in inside.items()):
        return False
    plain = not (
        (fig.get("tick_number_format") or {}).get(axis)
        or (fig.get("tick_decimals") or {}).get(axis, -1) != -1  # -1: automatic
        or fig.get("_custom_display", {}).get(axis)
    )
    divided = bool((fig.get("tick_label_divide") or {}).get("bottom" if axis == "x" else "left"))
    for p in majors:  # the app numbers these itself: it must write what Origin writes
        if p not in inside:
            # zero divided by a factor is still "0"
            if not plain or (divided and p != 0) or _number(p) is None:
                return None
    if any(not s and abs(p - lo) > tol and abs(p - hi) > tol for p, s in inside.items()):
        return None  # a blank inside the frame: the app's typed ticks cannot say "no number"
    # every text, also one outside the range (a wider view shows it); a blank only where it acts
    kept = {p: s for p, s in slots.items() if s or p in inside}
    at = sorted(kept)
    if not any(kept.values()) or len(at) > _MAX:
        return None
    return {"at": at, "labels": [kept[p] for p in at]}


# figure keys under which an axis is not the plain value axis the typed positions belong on
_NOT_VALUE = ("axes_exchanged", "stat_boxes_at_k", "stat_box", "ridge", "qq", "pie", "coordinates",
              "map", "hist_bins", "marginal_strip", "pareto_table")
_NOT_VALUE_X = ("bar_categories", "x_scale_type", "xy_text_bars", "xy_column_bars")


def _value_axis(fig: dict[str, Any], axis: str) -> bool:
    return not any(fig.get(k) for k in (*_NOT_VALUE, *(_NOT_VALUE_X if axis == "x" else ())))


def apply_special_ticks(figs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figs`` with ``typed_ticks`` where a typed list can be drawn and ``typed_ticks_not_drawn``
    where it cannot; the scratch keys are dropped."""
    layers: dict[Any, int] = {}
    for fig in figs:
        layers[fig.get("name")] = layers.get(fig.get("name"), 0) + 1
    out: list[dict[str, Any]] = []
    for fig in figs:
        found: dict[str, list[Entry]] = fig.get(_SCRATCH) or {}
        drawn: dict[str, Any] = {}
        missing: list[str] = []
        for side, table in found.items():
            hidden = side in (fig.get("tick_labels_hidden") or [])
            if hidden or (side in ("x", "y") and side in (fig.get("tick_names") or {})):
                continue
            # a later layer of a page may be folded onto a right axis: left to the report
            usable = side in ("x", "y") and _value_axis(fig, side) and (
                layers[fig.get("name")] == 1 or (fig.get("layer") or 1) == 1
            )
            got = _typed(fig, side, table) if usable else None
            if got is None and side in ("x", "y") and _redundant(fig, side, table):
                got = False
            if got is None:
                missing.append(side)
            elif got:
                drawn[side] = got
        fig = {k: v for k, v in fig.items() if k not in (_SCRATCH, "_custom_display")}
        if drawn:
            fig[KEY] = drawn
        if missing:
            fig[NOT_DRAWN_KEY] = missing
        out.append(fig)
    return out
