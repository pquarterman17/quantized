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
  that and the plot's edge it is left out.

Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from quantized.calc.figure_bar_values import (
    CHAR_EM,
    GAP_PT,
    PAD_PT,
    BarValue,
    _alignment,
    format_value,
    read_bar_value,
)
from quantized.heavy_import import heavy_imports

__all__ = [
    "STAT_VALUES_ATTR",
    "StatBarRecord",
    "apply_stat_bar_values",
    "apply_stat_bar_values_all",
    "lift_over",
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
    bars: list[tuple[float, float, float]] = []  # (lo, hi, top) in points, every bar
    placed: list[dict[str, Any]] = []
    for idx, r in enumerate(records):
        direction = -1 if r.end < r.base else 1

        def ypx(v: float, x: float = r.x) -> float:
            return float(trans.transform((x, v))[1])

        base_px = ypx(r.base)

        def length(v: float, b: float = base_px, d: int = direction) -> float:
            return max(0.0, (ypx(v) - b) * d) * k

        x_px = float(trans.transform((r.x, 0.0))[0])
        half_w = (float(trans.transform((r.x + r.width / 2, 0.0))[0]) - x_px) * k
        base_up = (base_px - floor_px) * k
        end = length(r.end)
        has = math.isfinite(r.hi) and math.isfinite(r.lo)
        tip_out, tip_in = (r.hi, r.lo) if direction > 0 else (r.lo, r.hi)
        out = max(end, length(tip_out)) if has else end
        inner = min(end, length(tip_in)) if has else end
        if r.caption and direction > 0:
            out += caption_pt
        span = (x_px * k - half_w, x_px * k + half_w)
        bars.append((*span, base_up + (out if direction > 0 else end)))
        look = r.look
        if look is None:
            continue
        edge = (area.y1 - base_px) * k if direction > 0 else (base_px - area.y0) * k
        text = stat_value_text(r.value, look.fmt, look.digits)
        tw, th = CHAR_EM * look.size * len(text), look.size
        along, across = (tw, th) if look.turn else (th, tw)
        place = place_stat_label(look.position, end, out, inner, edge, 2 * half_w, along, across)
        if place is None:
            continue
        at, side = place
        top = base_up + (at + along if side == 1 and direction > 0 else max(out, end))
        placed.append({
            "i": idx, "r": r, "text": text, "at": at, "side": side, "dir": direction,
            "base_px": base_px, "x_px": x_px, "base_up": base_up, "top": top,
            "along": along, "across": across, "edge": edge,
        })
    tops = {p["i"]: p["top"] for p in placed}
    for p in placed:
        if p["side"] != 1 or p["dir"] < 0:
            continue
        others = [
            (lo, hi, max(t, tops.get(j, -math.inf)))
            for j, (lo, hi, t) in enumerate(bars) if j != p["i"]
        ]
        cx = p["x_px"] * k
        at_up = p["base_up"] + p["at"]
        bottom = lift_over(cx - p["across"] / 2, cx + p["across"] / 2, at_up, others)
        if bottom > p["base_up"] + p["at"]:
            lifted = bottom - p["base_up"]
            p["at"] = lifted if p["edge"] - lifted >= p["along"] else math.nan
    for p in placed:
        if math.isnan(p["at"]):
            continue
        look = p["r"].look
        y_px = p["base_px"] + p["dir"] * p["at"] / k
        y_data = float(trans.inverted().transform((p["x_px"], y_px))[1])
        ha, va = _alignment(p["side"] * p["dir"], False, look.turn)
        ax.annotate(
            p["text"], xy=(p["r"].x, y_data), xycoords="data", ha=ha, va=va,
            rotation=90 if look.turn else 0, rotation_mode="anchor", fontsize=look.size,
            color=look.color or "black", gid="bar-value", annotation_clip=False,
        )


def apply_stat_bar_values_all(fig: Any) -> None:
    """``apply_stat_bar_values`` on every axes of ``fig`` (the panels of a faceted chart)."""
    for ax in fig.axes:
        apply_stat_bar_values(ax)
