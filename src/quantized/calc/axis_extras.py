"""The Axis dialog's per-axis extras for matplotlib export (figures-audit #6).

The interactive Axis dialog (frontend ``components/overlays/figuredialogs/
AxisDialog.tsx``) stores five optional fields on an axis' ``AxisFormat`` --
the same mapping ``calc.figure_ticks.apply_tick_formats`` already receives
as ``x_fmt``/``y_fmt`` -- and the screen draws them through
``frontend/src/lib/axisExtras.ts``. This module is the export half, so a
published figure reads like the canvas:

* ``divide`` -- tick labels show ``value / divide``; the factor is shown at
  the axis end as matplotlib's offset text (``"x10^-3"``), the same place the
  screen draws it.
* ``minor`` -- that many minor ticks between majors (linear axes).
* ``ticks`` -- tick direction: ``"in"``, ``"out"`` (matplotlib's default) or
  ``"both"`` (``inout``).
* ``size`` -- tick-label font size in points.
* ``base`` -- ``"e"`` on a log axis: Origin's "Ln" scale, majors at powers of
  e labelled ``e^n``.
* ``prefix`` / ``suffix`` -- text around every numeric tick label ("$",
  " K", "%"); a custom-text label stays literal (``_AffixFormatter``).
* ``breaks`` -- ``[lo, hi]`` stretches elided from a linear Y axis
  (``calc.axis_breaks``); ignored on X, whose breaks are paneled.
* ``base: "2"``, ``prob`` and ``custom`` -- gap audit 4 G17's log2 and
  probability scales and custom majors (``calc.axis_scales``).

Pure (matplotlib objects in, nothing returned); every field is optional and
validated, so an absent or malformed one leaves matplotlib's own behaviour.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

import numpy as np
from matplotlib.ticker import (
    AutoMinorLocator,
    Formatter,
    FuncFormatter,
    LogLocator,
    NullFormatter,
    NullLocator,
)

from quantized.calc.axis_anchor import apply_anchor_ticks
from quantized.calc.axis_break_look import read_break_look
from quantized.calc.axis_breaks import apply_y_breaks, normalize_breaks
from quantized.calc.axis_scales import apply_custom_ticks, apply_scale_extras
from quantized.calc.axis_x_breaks import apply_x_breaks
from quantized.calc.figure_reciprocal import ReciprocalTickLabels
from quantized.calc.number_pattern import decimals_for_increment
from quantized.calc.tick_multiplier import times_ten

__all__ = ["apply_axis_extras", "divide_offset_text"]

_DIRECTIONS = {"in": "in", "out": "out", "both": "inout"}
_SUPERSCRIPT = str.maketrans("-0123456789", "⁻⁰¹²³⁴⁵⁶⁷⁸⁹")


def divide_offset_text(divide: float) -> str:
    """The "x factor" text for a divide-by factor -- ``x10⁻³`` for
    a power of ten, else ``x2.5`` -- the same string the screen draws
    (``axisExtras.ts``'s ``divideLabel``)."""
    exp = math.log10(abs(divide)) if divide else 0.0
    if divide > 0 and abs(exp - round(exp)) < 1e-9:
        return times_ten(int(round(exp)))
    return f"×{divide:g}"


class _DividedFormatter(Formatter):
    """Wraps an axis' formatter so each label reads ``value / divide``, and
    reports the factor as the axis offset text."""

    def __init__(self, inner: Formatter | None, divide: float, mark: bool = True) -> None:
        self.inner = inner
        self.divide = divide
        self.mark = mark  # False: Origin's "Divide by", which shows no factor text
        self.decimals: int | None = None

    def set_axis(self, axis: Any) -> None:
        super().set_axis(axis)
        if self.inner is not None:
            self.inner.set_axis(axis)

    def __call__(self, x: float, pos: int | None = None) -> str:
        inner: Any = self.inner
        if getattr(inner, "picks_on_axis_values", False):  # a log axis' labels
            inner.divisor = self.divide
            return str(inner(x, pos))
        v = x / self.divide
        if self.inner is None:
            linear = getattr(self.axis, "get_scale", lambda: "")() == "linear"
            if linear and 1e5 <= abs(v) < 1e21:  # plain digits, as the canvas writes them
                return str(np.format_float_positional(float(f"{v:.12g}"), trim="-"))
            if self.decimals is None or abs(v) >= 1e5:
                return f"{v:g}"
            return f"{v:.{self.decimals}f}"
        return str(self.inner(v, pos))

    def set_locs(self, locs: Any) -> None:
        super().set_locs(locs)
        if self.inner is not None:
            # A reciprocal axis sizes its decimals from the gaps: of the divided values, over
            # the ticks in its (undivided) view.
            if isinstance(self.inner, ReciprocalTickLabels):
                self.inner.divisor = self.divide
            self.inner.set_locs(locs)
            return
        # A linear axis pads every label to the increment's decimals, as the canvas does
        # ("2.5", "5.0"); up to 5 of them (`lib/autoTickValues.ts`).
        at = sorted(float(v) / self.divide for v in locs)
        gaps = [b - a for a, b in zip(at, at[1:], strict=False) if b > a]
        linear = getattr(self.axis, "get_scale", lambda: "")() == "linear"
        d = decimals_for_increment(min(gaps)) if gaps and linear else 0
        exact = all(abs(round(v, d) - v) <= 1e-9 * max(1.0, abs(v)) for v in at)  # anchored
        self.decimals = d if 0 < d <= 5 and exact else None

    def get_offset(self) -> str:
        return divide_offset_text(self.divide) if self.mark else ""


def _escape_math(text: str) -> str:
    """Affix text is literal on screen, so a "$" must not open mathtext."""
    return text.replace("$", r"\$")


class _AffixFormatter(Formatter):
    """Wraps an axis' formatter so each non-blank label reads
    ``prefix + label + suffix``."""

    def __init__(self, inner: Formatter, prefix: str, suffix: str) -> None:
        self.inner = inner
        self.prefix = _escape_math(prefix)
        self.suffix = _escape_math(suffix)

    def set_axis(self, axis: Any) -> None:
        super().set_axis(axis)
        self.inner.set_axis(axis)

    def set_locs(self, locs: Any) -> None:
        super().set_locs(locs)
        self.inner.set_locs(locs)

    def __call__(self, x: float, pos: int | None = None) -> str:
        label = str(self.inner(x, pos))
        return f"{self.prefix}{label}{self.suffix}" if label else label

    def get_offset(self) -> str:
        return str(self.inner.get_offset())


def _affix(v: Any) -> str:
    """An affix as the screen draws it: at most 12 characters, backslashes dropped
    (one before a ``$`` would turn the escaped dollar into mathtext)."""
    return v.replace("\\", "")[:12] if isinstance(v, str) else ""


def _ln_label(v: float, _pos: int | None = None) -> str:
    """A natural-log axis' major label: ``e`` with a superscript exponent."""
    return "e" + str(int(round(math.log(v)))).translate(_SUPERSCRIPT) if v > 0 else ""


def _positive(v: Any) -> float | None:
    return float(v) if isinstance(v, (int, float)) and math.isfinite(v) and v > 0 else None


#: X tick modes that read the axis as calendar time: never broken (the canvas draws none either).
_DATE_MODES = ("date", "time", "datetime", "clock")


def _apply_one(ax: Any, which: str, axis: Any, scale: str, fmt: Mapping[str, Any]) -> None:
    # G17 first: a probability axis is drawn as "probit" from here on.
    scale = apply_scale_extras(ax, which, axis, scale, fmt)
    if fmt.get("base") == "e" and scale == "log":
        axis.set_major_locator(LogLocator(base=math.e))
        axis.set_major_formatter(FuncFormatter(_ln_label))
        axis.set_minor_formatter(NullFormatter())
        axis.set_minor_locator(NullLocator())  # the screen draws grid lines at the powers of e only
    divide = _positive(fmt.get("divide"))
    if divide is not None and divide != 1:
        inner = axis.get_major_formatter()
        # matplotlib's own default formatter carries an offset/scientific
        # notation of its own; a plain "%g" label is what the screen shows.
        keep = inner if type(inner).__module__.startswith("quantized") else None
        axis.set_major_formatter(
            _DividedFormatter(keep, divide, fmt.get("divideMark") is not False)
        )
        minor_labels = axis.get_minor_formatter()
        if getattr(minor_labels, "picks_on_axis_values", False):
            minor_labels.divisor = divide
    prefix, suffix = _affix(fmt.get("prefix")), _affix(fmt.get("suffix"))
    if prefix or suffix:
        axis.set_major_formatter(_AffixFormatter(axis.get_major_formatter(), prefix, suffix))
        if scale == "log":  # a log axis labels some minor ticks too
            axis.set_minor_formatter(_AffixFormatter(axis.get_minor_formatter(), prefix, suffix))
    minor = fmt.get("minor")
    if isinstance(minor, int) and 0 < minor <= 20 and scale == "linear":
        axis.set_minor_locator(AutoMinorLocator(minor + 1))
        ax.tick_params(axis=which, which="minor", length=2.0, width=0.6)
    direction = _DIRECTIONS.get(str(fmt.get("ticks")))
    if direction is not None:
        ax.tick_params(axis=which, which="both", direction=direction)
    size = _positive(fmt.get("size"))
    if size is not None and size <= 72:
        ax.tick_params(axis=which, labelsize=size)
        axis.get_offset_text().set_fontsize(size)
    # Last: the break keeps the formatter and typed increment set above.
    broken = which == "y" and scale == "linear" and bool(fmt.get("breaks"))
    if broken:
        apply_y_breaks(ax, fmt.get("breaks"), minor, look=fmt.get("breakLook"))
    elif (
        which == "x"
        and scale == "linear"
        and fmt.get("mode") not in _DATE_MODES
        and getattr(ax, "real", None) is None  # not a turned (horizontal bars) plot
    ):
        # One broken X axis only when asked (``breakLook.one``); else Plot > Panels and overlays.
        one = read_break_look(fmt.get("breakLook"), normalize_breaks(fmt.get("breaks")))[0]
        broken = one and apply_x_breaks(ax, fmt.get("breaks"), minor, fmt.get("breakLook"))
    breaks = normalize_breaks(fmt.get("breaks")) if broken else []
    apply_custom_ticks(axis, fmt, scale, lambda v: any(lo < v < hi for lo, hi in breaks))
    apply_anchor_ticks(axis, fmt, scale, broken=broken)  # plan item 24


def apply_axis_extras(
    ax: Any, x_fmt: Mapping[str, Any] | None, y_fmt: Mapping[str, Any] | None
) -> None:
    """Apply each axis' Axis-dialog extras (module doc). Called from
    ``calc.figure_ticks.apply_tick_formats`` after the tick formatter is in
    place, so ``divide`` wraps the final formatter."""
    pairs = (("x", ax.xaxis, ax.get_xscale(), x_fmt), ("y", ax.yaxis, ax.get_yscale(), y_fmt))
    for which, axis, scale, fmt in pairs:
        if fmt:
            _apply_one(ax, which, axis, scale, fmt)
