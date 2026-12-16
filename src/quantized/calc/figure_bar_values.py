"""The value on a bar (wave 52, ``bar-values``, Origin's data labels of a column).

The export half of
``frontend/src/lib/barValues.ts`` and ``uplotBarValues.ts``. One shared fixture,
``tests/fixtures/wire/bar_values.json``, pins the text and the placement rule on both sides.

Wire keys of a bar series style (all absent: no label, as ever):

* ``bar_value`` -- ``"outside"`` (beyond the end of the bar), ``"inside"`` (inside the end),
  ``"centre"`` or ``"foot"`` (inside, at the base);
* ``bar_value_fmt`` -- ``"auto"`` (6 significant figures, trailing zeros dropped; a share: one
  decimal), ``"fixed"`` or ``"sci"``; ``bar_value_digits`` -- decimals (0 to 8; fixed 2, sci 2 when
  absent); ``bar_value_size`` -- points (4 to 72, default 9); ``bar_value_color`` -- ``#rrggbb``
  (default: the text colour); ``bar_value_turn`` -- true: the text is turned to run along a vertical
  bar; ``bar_value_share`` -- ``"percent"``: on a 100 % stack the share, not the true value.

What is written: a bar shows its OWN value (a stacked bar its own segment, never the running total:
that is the separate ``stack_total`` option), a floating bar its LENGTH (high minus low), a share
stack the true value or, with ``bar_value_share``, the percent with a ``%`` sign.

The one placement rule (a label that does not fit is moved or left out), in points: the label is
``0.6 * size`` wide per character and ``size`` high, turned or not. Inside, centre and foot need
the bar to be at least as long as the label along it plus 4 pt, and at least as wide as the label
across it; if it is not, the label moves to just outside the end. Outside (or moved) needs the room
between the end of the bar and the edge of the plot to be at least the label plus 3 pt; if there is
not, the label is left out. A bad value of any key reads as absent. Pure layer.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, cast

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_bar_value_origin import OriginLook, read_origin_look
from quantized.calc.figure_stack_totals import stack_total_label

__all__ = [
    "GAP_PT",
    "PAD_PT",
    "VALUES_ATTR",
    "BarValue",
    "apply_bar_values",
    "format_value",
    "place_label",
    "read_bar_value",
]

VALUES_ATTR = "_qz_bar_values"
GAP_PT = 3.0
PAD_PT = 2.0
CHAR_EM = 0.6
POSITIONS = ("outside", "inside", "centre", "foot")
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


@dataclass(frozen=True)
class BarValue:
    position: str
    fmt: str
    digits: int | None
    size: float
    color: str | None
    turn: bool
    percent: bool
    # an imported Origin look (F-1270): ``figure_bar_value_origin_draw``
    origin: OriginLook | None = None


def read_bar_value(spec: Mapping[str, Any] | None) -> BarValue | None:
    """The validated label of a series style, or ``None`` (no label)."""
    if not spec:
        return None
    if spec.get("bar_value") not in POSITIONS:  # no label of the user's: the one Origin drew
        origin = read_origin_look(spec.get("bar_value_origin"))
        colour = spec.get("bar_value_color")
        ink = colour if isinstance(colour, str) and _HEX.match(colour) else None
        if origin is None:
            return None
        return BarValue(origin.position, "auto", None, 9.0, ink, False, False, origin)
    fmt = spec.get("bar_value_fmt")
    digits = spec.get("bar_value_digits")
    size = spec.get("bar_value_size")
    color = spec.get("bar_value_color")
    ok_digits = isinstance(digits, int) and not isinstance(digits, bool) and 0 <= digits <= 8
    ok_size = (
        isinstance(size, (int, float)) and not isinstance(size, bool)
        and math.isfinite(size) and 4 <= size <= 72
    )
    return BarValue(
        position=str(spec["bar_value"]),
        fmt=fmt if fmt in ("auto", "fixed", "sci") else "auto",
        digits=int(cast(int, digits)) if ok_digits else None,
        size=float(cast(float, size)) if ok_size else 9.0,
        color=color if isinstance(color, str) and _HEX.match(color) else None,
        turn=spec.get("bar_value_turn") is True,
        percent=spec.get("bar_value_share") == "percent",
    )


def _half_up(v: float, digits: int) -> str:
    """``v`` to ``digits`` decimals, ties away from zero on the exact value (``toFixed``)."""
    exact = Decimal(v).quantize(Decimal(1).scaleb(-digits), rounding=ROUND_HALF_UP)
    return f"{exact:f}"


def format_value(v: float, fmt: str, digits: int | None, percent: bool = False) -> str:
    """The text of a value; the canvas' ``formatValue`` is the same."""
    if fmt == "fixed":
        text = _half_up(v, 2 if digits is None else digits)
    elif fmt == "sci":
        mantissa, exp = f"{v:.{2 if digits is None else digits}e}".split("e")
        text = f"{mantissa}e{int(exp):+d}"
    elif percent:
        text = np.format_float_positional(float(_half_up(v, 1)), trim="-")
    else:
        text = stack_total_label(v)
    if re.fullmatch(r"-0(\.0+)?", text):
        text = text[1:]
    return text + (" %" if percent else "")


def place_label(
    position: str, length: float, width: float, room: float, along: float, across: float
) -> str | None:
    """Where a label goes, in points: ``position``, ``"outside"`` (moved, or asked for), or ``None``
    (left out). ``length`` and ``width`` are the bar's along and across its value axis, ``room`` the
    space between its end and the edge of the plot, ``along`` and ``across`` the label's extents."""
    if position != "outside" and along + 2 * PAD_PT <= length and across <= width:
        return position
    return "outside" if room >= along + GAP_PT else None


def apply_bar_values(ax: Any) -> None:
    """Write the value on every bar curve that asked, once the limits are final (``ax`` may be the
    turned wrapper of a horizontal plot)."""
    real = getattr(ax, "real", ax)
    turned = real is not ax
    dpi = float(real.figure.dpi)
    to_pt = 72.0 / dpi
    area = real.bbox
    for c in list(real.containers):
        tag = getattr(c, VALUES_ATTR, None)
        if tag is None:
            continue
        look, values = tag
        if look.origin is not None:  # drawn together, for the one no-collision rule
            continue
        for patch, v in zip(c.patches, values, strict=False):
            if not np.isfinite(v):
                continue
            box = patch.get_window_extent()
            lo, hi = (box.y0, box.y1) if not turned else (box.x0, box.x1)
            across_px = (box.x1 - box.x0) if not turned else (box.y1 - box.y0)
            _label(real, patch, look, float(v), turned, lo, hi, across_px, area, to_pt)


def _label(
    real: Any, patch: Any, look: BarValue, v: float, turned: bool,
    lo: float, hi: float, across_px: float, area: Any, to_pt: float,
) -> None:
    size = look.size
    text = format_value(v, look.fmt, look.digits, look.percent)
    tw, th = CHAR_EM * size * len(text), size
    # The label's extent along the value axis is its width when it runs that way.
    along, across = (tw, th) if (look.turn if not turned else not look.turn) else (th, tw)
    direction = _bar_direction(patch, turned)  # +1: the end lies up or right of the base
    length, width = (hi - lo) * to_pt, across_px * to_pt
    end_px, base_px = (hi, lo) if direction > 0 else (lo, hi)
    far, near = (area.x1, area.x0) if turned else (area.y1, area.y0)
    edge_px = far if direction > 0 else near
    place = place_label(
        look.position, length, width, abs(edge_px - end_px) * to_pt, along, across
    )
    if place is None:
        return
    gap = GAP_PT / to_pt
    if place == "outside":
        at, side = end_px + direction * gap, direction
    elif place == "inside":
        at, side = end_px - direction * gap, -direction
    elif place == "foot":
        at, side = base_px + direction * gap, direction
    else:
        at, side = (lo + hi) / 2, 0
    box = patch.get_window_extent()
    across_at = (box.y0 + box.y1) / 2 if turned else (box.x0 + box.x1) / 2
    px = (at, across_at) if turned else (across_at, at)
    data = real.transData.inverted().transform(px)  # data coordinates survive a change of dpi
    ha, va = _alignment(side, turned, look.turn)
    real.annotate(
        text, xy=(float(data[0]), float(data[1])), xycoords="data", ha=ha, va=va,
        rotation=90 if look.turn else 0, rotation_mode="anchor", fontsize=size,
        color=look.color or "black", gid="bar-value", annotation_clip=False,
    )


def _bar_direction(patch: Any, turned: bool) -> int:
    """+1 when the bar's end (its value) lies up or right of its base, -1 down or left."""
    height = patch.get_width() if turned else patch.get_height()
    return -1 if height < 0 else 1


def _alignment(side: int, turned: bool, turn: bool) -> tuple[str, str]:
    """``(ha, va)`` of a label extending ``side`` (+1 up or right, -1 down or left, 0 centred)."""
    if not turned and not turn:  # a vertical bar, level text: along it is the text height
        return "center", {1: "bottom", -1: "top", 0: "center"}[side]
    if not turned and turn:  # turned text runs up the bar: its width is the extent along it
        return {1: "left", -1: "right", 0: "center"}[side], "center"
    if turned and not turn:  # a horizontal bar, level text
        return {1: "left", -1: "right", 0: "center"}[side], "center"
    return "center", {1: "top", -1: "bottom", 0: "center"}[side]  # a horizontal bar, text turned up


def values_of(
    own: NDArray[np.float64], share: NDArray[np.float64] | None, look: BarValue
) -> NDArray[np.float64]:
    """The numbers written, one per drawn bar: the share where asked and there is one."""
    return share if (look.percent and share is not None) else own
