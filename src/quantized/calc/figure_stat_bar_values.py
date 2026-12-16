"""The value on a bar of a statistics bar chart (the export half of
``lib/statBarValueRule.ts`` and ``components/Stage/statBarValuePaint.ts``).

The X-Y plot's "value on the bar" (``calc.figure_bar_values``) keys the same wire (``bar_value``,
``bar_value_fmt``, ... on a series' look); text and sizes are the same code. The one difference is
what the label keeps clear of: the bar's error whisker and cap, and the ``n=`` caption over them.
``tests/fixtures/wire/stat_bar_values.json`` pins the rule on both sides. Lengths are points along
the bar's value axis, outward (the direction of the bar's value) positive:

* ``outside`` starts ``GAP_PT`` over the highest of the bar's end, its whisker and its caption;
* ``inside`` ends ``GAP_PT`` under the whisker's lower end (the bar's end when it has none),
  ``foot`` starts ``GAP_PT`` over the base; both need the label (and ``2 * PAD_PT``) to fit under
  that end and
  the bar to be as wide as the label is across;
* ``centre`` needs the same and the whisker not to reach the label;
* a label that does not fit moves to ``outside``; with less room than the label and ``GAP_PT``
  between
  that and the plot's edge it is left out;
* a label wider than its bar is turned a quarter turn before anything is lifted (a turned label is
  as wide as its font size); one orientation per series (any label of a series turns: all do); a
  turned label with no room beyond the end is written inside it (``place_labels``; the twin is
  ``lib/statBarValueLift.ts``).

Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any

import numpy as np

from quantized.calc.figure_bar_value_origin import (
    GAP_EM,
    label_shift,
    value_text,
)
from quantized.calc.figure_bar_value_origin import text_alignment as _alignment
from quantized.calc.figure_bar_values import (
    CHAR_EM,
    GAP_PT,
    PAD_PT,
    BarValue,
    format_value,
    read_bar_value,
)
from quantized.heavy_import import heavy_imports

__all__ = [
    "STAT_VALUES_ATTR",
    "LabelBar",
    "PlacedLabel",
    "StatBarRecord",
    "apply_stat_bar_values",
    "apply_stat_bar_values_all",
    "lift_over",
    "place_labels",
    "settle_series_turn",
    "turns_to_fit",
    "stat_value_text",
    "place_stat_label",
    "record_series",
]

STAT_VALUES_ATTR = "_qz_stat_bar_values"


@dataclass(frozen=True)
class StatBarRecord:
    """One bar, in data units: its centre and width on the category axis, where it starts and
    ends (``base``, ``end``), the whisker's two ends (``lo``, ``hi``; NaN when none), its value."""

    look: BarValue | None
    x: float
    width: float
    base: float
    end: float
    value: float
    hi: float
    lo: float
    caption: bool


def record_series(
    ax: Any, spec: Mapping[str, Any] | None, xs: Sequence[float], width: float, base: Any,
    vals: Any, errs: Any | None, caption: bool,
) -> None:
    """Remember series ``spec``'s bars for ``apply_stat_bar_values``: ``xs`` their centres, ``base``
    where each starts (per bar), ``vals`` their own values, ``errs`` the whisker (or ``None``)."""
    look = read_bar_value(spec)
    out: list[StatBarRecord] = list(getattr(ax, STAT_VALUES_ATTR, None) or [])
    for i, x in enumerate(xs):
        v = float(vals[i])
        if not math.isfinite(v):
            continue
        b = float(base[i])
        e = float(errs[i]) if errs is not None else math.nan
        hi, lo = (b + v + e, b + v - e) if math.isfinite(e) else (math.nan, math.nan)
        out.append(StatBarRecord(look, float(x), width, b, b + v, v, hi, lo, caption))
    setattr(ax, STAT_VALUES_ATTR, out)


def stat_value_text(v: float, fmt: str, digits: int | None) -> str:
    """The text a statistics bar writes: the X-Y plot's (``format_value``) for a chosen format or
    decimals, else 4 significant figures (a mean of 60.9667 reads 60.97)."""
    if fmt != "auto" or digits is not None:
        return format_value(v, fmt, digits)
    text = np.format_float_positional(float(f"{v:.4g}"), trim="-")
    return "0" if text in ("-0", "") else text


def lift_over(
    lo: float, hi: float, bottom: float, others: Sequence[tuple[float, float, float]],
) -> float:
    """The label's ``bottom`` raised over the top (plus ``GAP_PT``) of every ``(lo, hi, top)``
    neighbour its span ``lo..hi`` meets; never lowered. The mirror of ``liftOver``."""
    b = bottom
    for n_lo, n_hi, n_top in others:
        if n_hi > lo and n_lo < hi and n_top + GAP_PT > b:
            b = n_top + GAP_PT
    return b


def place_stat_label(
    position: str, end: float, out: float, inner: float, edge: float, width: float,
    along: float, across: float,
) -> tuple[float, int] | None:
    """``(at, side)``: points from the base, side +1 (extends outward), -1 (inward), 0 (centred);
    ``None`` when left out. The mirror of ``placeStatLabel``."""
    fits = along + 2 * PAD_PT <= inner and across <= width
    if position == "inside" and fits:
        return inner - GAP_PT, -1
    if position == "foot" and fits:
        return GAP_PT, 1
    if (
        position == "centre" and along + 2 * PAD_PT <= end and across <= width
        and end / 2 + along / 2 + PAD_PT <= inner
    ):
        return end / 2, 0
    return (out + GAP_PT, 1) if edge - out >= along + GAP_PT else None


@dataclass(frozen=True)
class LabelBar:
    """One bar for ``place_labels``, in points: its span across (``lo``, ``hi``), where it starts
    over the floor (``base_up``), its direction, reach (``end``, ``out``, ``inner``), the room to
    the plot's edge (``edge``) and the label it asks (``asks`` false: none)."""

    lo: float
    hi: float
    base_up: float
    dir: int
    end: float
    out: float
    inner: float
    edge: float
    position: str = "outside"
    text_w: float = 0.0
    size: float = 0.0
    turn: bool = False
    asks: bool = False
    series: int = 0


@dataclass(frozen=True)
class PlacedLabel:
    """Where one label goes: ``at`` points from its base, ``side`` (+1 outward, -1 inward, 0
    centred), whether it is ``turn``-ed, its extents and the ``top`` of everything over its bar."""

    at: float
    side: int
    turn: bool
    along: float
    across: float
    top: float


def turns_to_fit(turn: bool, text_w: float, width: float) -> bool:
    """The user's turn, or a quarter turn when the level label is wider than its bar."""
    return turn or text_w > width


def _first(b: LabelBar) -> tuple[float, int, bool, float, float] | None:
    width = b.hi - b.lo
    turn = turns_to_fit(b.turn, b.text_w, width)
    along, across = (b.text_w, b.size) if turn else (b.size, b.text_w)
    place = place_stat_label(b.position, b.end, b.out, b.inner, b.edge, width, along, across)
    if place is None and turn and b.position == "outside":
        place = place_stat_label(
            "inside", b.end, b.out, b.inner, b.edge, math.inf, along, across
        )
    return None if place is None else (place[0], place[1], turn, along, across)


def settle_series_turn(bars: Sequence[LabelBar]) -> list[LabelBar]:
    """Every label of a series turns when any label of it must: one orientation per series."""
    turned = {b.series for b in bars if b.asks and turns_to_fit(b.turn, b.text_w, b.hi - b.lo)}
    return [
        replace(b, turn=True) if b.asks and b.series in turned and not b.turn else b for b in bars
    ]


def place_labels(all_bars: Sequence[LabelBar]) -> list[PlacedLabel | None]:
    """Every bar's label (``None``: none asked, or left out): turned to fit its bar, then lifted
    over the taller neighbour it would meet. The mirror of ``placeLabels``."""
    bars = settle_series_turn(all_bars)
    first: list[PlacedLabel | None] = []
    for b in bars:
        f = _first(b) if b.asks else None
        if f is None:
            first.append(None)
            continue
        at, side, turn, along, across = f
        top = b.base_up + (at + along if side == 1 and b.dir > 0 else max(b.out, b.end))
        first.append(PlacedLabel(at, side, turn, along, across, top))
    tops = [
        max(p.top if p else -math.inf, b.base_up + (b.out if b.dir > 0 else b.end))
        for p, b in zip(first, bars, strict=True)
    ]
    out: list[PlacedLabel | None] = []
    for i, (p, b) in enumerate(zip(first, bars, strict=True)):
        if p is None or p.side != 1 or b.dir < 0:
            out.append(p)
            continue
        others = [(o.lo, o.hi, tops[j]) for j, o in enumerate(bars) if j != i]
        mid = (b.lo + b.hi) / 2
        bottom = lift_over(mid - p.across / 2, mid + p.across / 2, b.base_up + p.at, others)
        if bottom <= b.base_up + p.at:
            out.append(p)
            continue
        at = bottom - b.base_up
        out.append(
            PlacedLabel(at, p.side, p.turn, p.along, p.across, b.base_up + at + p.along)
            if b.edge - at >= p.along else None
        )
    return out


def apply_stat_bar_values(ax: Any) -> None:
    """Write the value on every recorded bar that asked (limits and layout final)."""
    records: list[StatBarRecord] | None = getattr(ax, STAT_VALUES_ATTR, None)
    if not records or not any(r.look for r in records):
        return
    with heavy_imports("matplotlib.font_manager"):
        from matplotlib.font_manager import FontProperties

    k = 72.0 / float(ax.figure.dpi)
    area = ax.bbox
    caption_pt = 2.0 + FontProperties(size="x-small").get_size_in_points()
    trans = ax.transData
    floor_px = float(area.y0)
    series_of: dict[int, int] = {}  # a series' bars share its look object
    origin_shared: list[Any] = []  # the labels an imported Origin page carried (F-1270)
    origin_first = True
    bars: list[LabelBar] = []
    geo: list[tuple[StatBarRecord, str, float, float, int]] = []  # record, text, base_px, x_px, dir
    for r in records:
        direction = -1 if r.end < r.base else 1
        if r.look is not None and r.look.origin is not None:
            origin_first = _origin_label(ax, r, direction, k, origin_shared, origin_first)
            r = replace(r, look=None)  # the plain rule never sees it

        def ypx(v: float, x: float = r.x) -> float:
            return float(trans.transform((x, v))[1])

        base_px = ypx(r.base)

        def length(v: float, b: float = base_px, d: int = direction) -> float:
            return max(0.0, (ypx(v) - b) * d) * k

        x_px = float(trans.transform((r.x, 0.0))[0])
        half_w = (float(trans.transform((r.x + r.width / 2, 0.0))[0]) - x_px) * k
        end = length(r.end)
        has = math.isfinite(r.hi) and math.isfinite(r.lo)
        tip_out, tip_in = (r.hi, r.lo) if direction > 0 else (r.lo, r.hi)
        out = max(end, length(tip_out)) if has else end
        inner = min(end, length(tip_in)) if has else end
        if r.caption and direction > 0:
            out += caption_pt
        look = r.look
        text = stat_value_text(r.value, look.fmt, look.digits) if look else ""
        bars.append(LabelBar(
            x_px * k - half_w, x_px * k + half_w, (base_px - floor_px) * k, direction,
            end, out, inner,
            (area.y1 - base_px) * k if direction > 0 else (base_px - area.y0) * k,
            look.position if look else "outside", CHAR_EM * look.size * len(text) if look else 0.0,
            look.size if look else 0.0, bool(look and look.turn), look is not None,
            series_of.setdefault(id(look), len(series_of)),
        ))
        geo.append((r, text, base_px, x_px, direction))
    for p, (r, text, base_px, x_px, direction) in zip(place_labels(bars), geo, strict=True):
        look = r.look
        if p is None or look is None:
            continue
        y_px = base_px + direction * p.at / k
        y_data = float(trans.inverted().transform((x_px, y_px))[1])
        ha, va = _alignment(p.side * direction, False, p.turn)
        ax.annotate(
            text, xy=(r.x, y_data), xycoords="data", ha=ha, va=va,
            rotation=90 if p.turn else 0, rotation_mode="anchor", fontsize=look.size,
            color=look.color or "black", gid="bar-value", annotation_clip=False,
        )


def _origin_label(
    ax: Any, r: StatBarRecord, direction: int, k: float, shared: list[Any], first: bool
) -> bool:
    """Write the label an imported Origin page carried on bar ``r``; ``False`` once one is made
    (the next is not the first of its draw pass)."""
    look = r.look
    origin = look.origin if look else None
    if look is None or origin is None:
        return first
    with heavy_imports("quantized.calc.figure_bar_value_origin_draw"):
        from quantized.calc.figure_bar_value_origin_draw import add_origin_label, tick_pt
    size = origin.ratio * tick_pt(ax)
    shift = label_shift(origin, size, r.value, False)
    if shift is None:
        return first
    trans = ax.transData
    end_px = float(trans.transform((r.x, r.end))[1])
    base_px = float(trans.transform((r.x, r.base))[1])
    x_px = float(trans.transform((r.x, 0.0))[0])
    right, up = shift[0] / k, shift[1] / k
    if origin.position == "outside":
        at, side = end_px + direction * GAP_EM * size / k, direction
    else:
        at, side = (end_px + base_px) / 2, 0
    data = trans.inverted().transform((x_px + right, at + up * direction))
    ha, va = _alignment(side, False, False)
    add_origin_label(
        ax, value_text(r.value, origin), (float(data[0]), float(data[1])), ha, va, size,
        look.color or "black", shared, first,
    )
    return False


def apply_stat_bar_values_all(fig: Any) -> None:
    """``apply_stat_bar_values`` on every axes of ``fig`` (the panels of a faceted chart)."""
    for ax in fig.axes:
        apply_stat_bar_values(ax)
