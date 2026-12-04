"""Axis tick-label FORMATTING for matplotlib export (MAIN #24) -- mirrors the
on-screen `AxisFormat` contract (`frontend/src/lib/uplotOpts.ts`'s
`tickFormatter` + `frontend/src/lib/ticks.ts`'s `decimalsForIncrement`) so a
published figure's tick labels read exactly like the interactive plot's.
Pure layer, split out of ``calc.figure`` purely to stay under the 500-line
god-module ceiling (mirrors ``figure_scale``/``figure_break``/``figure_overrides``).

``AxisFormat`` is ``{mode: "auto"|"fixed"|"sci"|"eng", digits: number}``:
``auto`` returns ``None`` here (matplotlib's own default formatter stays,
unlike the frontend's own Intl-based ``auto`` formatter -- the two rendering
engines don't need byte-identical ``auto`` output, only the explicit
fixed/sci/eng modes the owner can actually configure per axis). ``fixed``/
``sci``/``eng`` each floor their configured ``digits`` at whatever the DRAWN
tick increment needs (screen-side ``decimalsForIncrement``/
``mantissaDecimalFloor``), the same "never render two different ticks with
the same label" guarantee MAIN #20 fixed on-screen.

matplotlib has no direct equivalent of uPlot's ``values(u, splits, ...,
foundIncr)`` callback (which receives the increment its own tick generator
just found). A tick label is instead built one at a time by a
``Formatter.__call__(x, pos)``, with no increment argument at all.
``_AxisTickFormatter`` below is a ``matplotlib.ticker.Formatter`` subclass
(not a plain ``FuncFormatter`` closure) so it can read ``self.axis`` (set by
``Axis.set_major_formatter``) and pull ``self.axis.get_majorticklocs()``
LAZILY, INSIDE ``__call__`` -- at draw time, after the axis's locator has
committed to its final tick positions. A ``FuncFormatter`` closure computed
once when the formatter is attached would instead capture whatever ticks
existed at THAT moment, which ``tight_layout``/``savefig`` can still revise
before the real draw -- the locator-aware subclass approach is robust to
matplotlib recomputing ticks between attachment and draw.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

from matplotlib.ticker import AutoLocator, Formatter, MultipleLocator

from quantized.calc.axis_categories import CATEGORY_MODE
from quantized.calc.axis_extras import apply_axis_extras
from quantized.calc.clock_ticks import CLOCK_MODE, ClockLocator, clock_label
from quantized.calc.date_label_axis import fitted_labels
from quantized.calc.date_ticks import DateLocator
from quantized.calc.figure_category_ticks import CategoryFormatter, apply_category_axis
from quantized.calc.figure_tick_hint import HintLocator
from quantized.calc.number_pattern import ParsedPattern, parse_number_pattern, tick_number_text
from quantized.calc.number_pattern import decimals_for_increment as _decimals_for_increment  # noqa: F401 (re-exported)
from quantized.calc.tick_hint import TickHint
from quantized.calc.tick_multiplier import install_auto_formatter
from quantized.calc.time_patterns import format_time_cell, is_known_pattern, widest_time_label
from quantized.heavy_import import heavy_imports

__all__ = [
    "_decimals_for_increment",
    "apply_tick_formats",
    "apply_tick_steps",
    "axis_tick_formatter",
]

_MODES = ("fixed", "sci", "eng", "date", "time", "datetime", CLOCK_MODE)


def _pow10(k: int) -> float:
    """Exact ``10**k`` for integer ``k`` via decimal-literal parsing --
    mirrors the frontend's ``pow10`` (``lib/ticks.ts``), which exists because
    ``Math.pow(10, k)`` is not guaranteed correctly rounded; both Python's
    ``float()`` and JS's ``Number()`` ARE required to correctly round a
    parsed decimal literal, so this stays exact on every platform."""
    return float(f"1e{k}")


def _js_round(v: float) -> int:
    """``Math.round`` semantics (round half AWAY FROM negative infinity, i.e.
    half rounds up) -- Python's builtin ``round`` is round-half-to-EVEN, which
    disagrees with JS at exact X.5 digit counts. Only the sign/tie-break at
    ``.5`` differs; both agree everywhere else."""
    return math.floor(v + 0.5)


def _mantissa_decimal_floor(incr: float, exp: int) -> int:
    """Port of ``mantissaDecimalFloor``: ``incr`` rescaled into the
    mantissa's own units (divided by the value's own ``10**exp``) before
    flooring -- used by the sci/eng formatters below."""
    return _decimals_for_increment(incr / _pow10(exp)) if incr > 0 else 0


def _splits_increment(locs: Any) -> float:
    """Smallest positive gap between the axis's CURRENT major tick
    locations -- port of the frontend's ``splitsIncrement``, minus its
    uPlot-specific ``foundIncr`` fallback (matplotlib's Locator/Formatter
    split has no equivalent second value fed to the formatter). A
    degenerate axis (fewer than 2 finite ticks) returns 0, which floors
    nothing (``max(digits, 0) == digits``) -- the same degenerate-range
    behaviour the frontend documents for ``decimalsForIncrement``."""
    vals = sorted(v for v in locs if math.isfinite(v))
    incr = math.inf
    for a, b in zip(vals, vals[1:], strict=False):
        gap = b - a
        if 0 < gap < incr:
            incr = gap
    return incr if math.isfinite(incr) else 0.0


def _strip_neg_zero(formatted: str) -> str:
    """Port of ``stripNegZero``: a legitimately non-zero split (e.g.
    ``-0.00003``) can still format as "-0"/"-0.00"/"-0.00e+0" once rounded to
    the tick's display precision -- never meaningful data (MAIN #20, the
    owner's screenshot showed a bare "-0" tick on a dense M-H moment axis)."""
    if not formatted.startswith("-"):
        return formatted
    bare = formatted[1:]
    try:
        return bare if float(bare) == 0 else formatted
    except ValueError:
        return formatted


def _to_exponential(v: float, d: int) -> str:
    """``v.toExponential(d)`` equivalent, in the frontend's plain (no rich
    ``x10^n`` markup) shape: ``1.20e-3`` / ``1.20e+3`` -- NOT Python's own
    zero-padded ``%e`` shape (``1.20e-03``). Python's ``%e`` formatting is
    itself correctly rounded (it normalizes a mantissa that rounds up to 10
    into the next exponent automatically, the same guarantee JS's
    ``Number.prototype.toExponential`` makes), so this only reformats its
    exponent -- no zero-padding, explicit sign -- rather than re-deriving the
    mantissa by hand."""
    mantissa, exp_str = f"{v:.{d}e}".split("e")
    exp = int(exp_str)
    return f"{mantissa}e{'+' if exp >= 0 else '-'}{abs(exp)}"


def _format_fixed(v: float, digits: int, incr: float) -> str:
    d = max(digits, _decimals_for_increment(incr))
    return _strip_neg_zero(f"{v:.{min(20, d)}f}")


def _format_sci(v: float, digits: int, incr: float) -> str:
    exp = 0 if v == 0 else math.floor(math.log10(abs(v)))
    d = max(digits, _mantissa_decimal_floor(incr, exp))
    return _strip_neg_zero(_to_exponential(v, min(20, d)))


def _format_eng(v: float, digits: int, incr: float) -> str:
    """Engineering notation: mantissa in [1, 1000), exponent a multiple of 3
    (e.g. ``1.2e-3``, ``12.3e-6``) -- port of the frontend's ``formatEng``.
    ``v == 0`` has no meaningful exponent, so it renders bare "0". A mantissa
    that rounds up to >= 1000 bumps the exponent by 3 and re-divides."""
    if v == 0:
        return "0"
    sign = "-" if v < 0 else ""
    av = abs(v)
    exp = math.floor(math.floor(math.log10(av)) / 3) * 3
    d = min(20, max(digits, _mantissa_decimal_floor(incr, exp)))
    mantissa = av / _pow10(exp)
    m_str = f"{mantissa:.{d}f}"
    if float(m_str) >= 1000:
        exp += 3
        mantissa = av / _pow10(exp)
        m_str = f"{mantissa:.{d}f}"
    exp_str = f"+{exp}" if exp >= 0 else str(exp)
    return _strip_neg_zero(f"{sign}{m_str}e{exp_str}")


_SECONDS_PER_DAY = 86_400
_SECONDS_PER_MINUTE = 60


def _date_tick_pattern(mode: str, incr: float) -> str:
    """Pick the ``strftime`` resolution from the ACTUAL tick spacing, so a
    date axis obeys the same "two different ticks can never share a label"
    guarantee the numeric modes get by flooring ``digits`` at the increment.

    Mirrors the frontend's ``dateTickFormatter`` decision table exactly (the
    two engines must agree, or an exported figure's date ticks read
    differently from the interactive plot they were composed in). A fixed
    template broke it both ways: ``date`` over an hourly span repeated one
    label, and ``time`` over a multi-day span showed a wall clock that
    silently jumped between days.
    """
    step = incr if math.isfinite(incr) and incr > 0 else 0.0
    want_date = mode != "time" or step >= _SECONDS_PER_DAY
    want_clock = mode != "date" or 0 < step < _SECONDS_PER_DAY
    want_seconds = want_clock and (
        (step == 0 or step < _SECONDS_PER_MINUTE)
        if mode == "time"
        else 0 < step < _SECONDS_PER_MINUTE
    )
    parts = []
    if want_date:
        parts.append("%Y-%m-%d")
    if want_clock:
        parts.append("%H:%M:%S" if want_seconds else "%H:%M")
    return " ".join(parts) if parts else "%Y-%m-%d"


class _AxisTickFormatter(Formatter):
    """A ``matplotlib.ticker.Formatter`` for one non-``auto`` ``AxisFormat``
    mode. See the module doc for why this is a ``Formatter`` subclass
    (reading ``self.axis`` lazily) rather than a ``FuncFormatter`` closure."""

    def __init__(
        self,
        mode: str,
        digits: float,
        label_chars: int | None = None,
        thousands: bool = False,
        percent: bool = False,
        pattern: ParsedPattern | None = None,
        time_pattern: tuple[str, str] | None = None,
    ) -> None:
        self.mode = mode
        # a fixed format with a thousands separator, percent or a pattern (`calc.number_pattern`)
        self.thousands, self.percent, self.pattern = thousands, percent, pattern
        # (kind, pattern): the date or time column's own display pattern (`calc.time_patterns`)
        self.time_pattern = time_pattern
        self.digits = max(0, min(20, _js_round(digits)))
        # the screen's drawn label width (a calendar mode's tick spacing)
        self.label_chars = label_chars
        self._fit_key: tuple[Any, ...] | None = None
        self._fit: dict[float, str] | None = None

    def __call__(self, x: float, pos: int | None = None) -> str:
        # `self.axis` is typed as a union of matplotlib's real `Axis` and two
        # internal placeholder types (`_DummyAxis`/`_AxisWrapper`) that don't
        # declare `get_majorticklocs` -- getattr-with-default sidesteps the
        # union-attr mismatch; a placeholder axis (never seen in practice,
        # only used by matplotlib internals for detached artists) just skips
        # the increment floor, same as the "no axis attached yet" case.
        get_locs = getattr(self.axis, "get_majorticklocs", None)
        locs = get_locs() if callable(get_locs) else ()
        label = self._label(x, locs)
        if self.mode in ("date", "time", "datetime") and len(locs) > 1:
            fit = self._fitted(tuple(float(v) for v in locs))
            if fit is not None:
                return fit.get(float(x), label)
        return label

    def _label(self, x: float, locs: Any) -> str:
        label = self.text(x, _splits_increment(locs))
        if self.time_pattern is not None and label:
            # a label equal to the one before it (a pattern coarser than the ticks) is left blank
            before = [v for v in locs if math.isfinite(v) and v < x]
            if before and self.text(max(before), 0.0) == label:
                return ""
        return label

    def _fitted(self, locs: tuple[float, ...]) -> dict[float, str] | None:
        """Readable date labels (``calc/date_label_axis``): the labels of every tick at once, kept
        for the draw that asked (the key holds what the answer depends on)."""
        axis: Any = self.axis
        axes = getattr(axis, "axes", None)
        if axes is None or not hasattr(axis, "get_view_interval"):
            return None
        key = (locs, tuple(axis.get_view_interval()), tuple(axes.bbox.bounds), axes.figure.dpi)
        if self._fit_key != key:
            full = [self._label(x, locs) if math.isfinite(x) else "" for x in locs]
            self._fit_key = key
            self._fit = fitted_labels(self.axis, locs, full, auto=self.time_pattern is None)
        return self._fit

    def text(self, x: float, incr: float) -> str:
        """The label for ``x`` with ``incr`` as the precision floor (a log
        axis' ``LogTickLabels`` supplies its own, as the screen does)."""
        if self.time_pattern is not None and self.mode in (CLOCK_MODE, "date", "time", "datetime"):
            return format_time_cell(x, *self.time_pattern)
        if self.mode == CLOCK_MODE:  # a time of day, never a date (`clock_ticks`)
            return clock_label(x, incr)
        if self.mode in ("date", "time", "datetime"):
            # `datetime.fromtimestamp` raises OSError/OverflowError for an
            # out-of-range epoch and ValueError for NaN. That happens when a
            # date tick format is applied to a NON-time axis (huge physics
            # values) -- the UI now gates against that (TickFormat only offers
            # date modes on date-recognized columns), but a hand-authored spec
            # or a stray non-finite tick could still reach here, and this
            # Formatter runs deep enough that the exception escaped the routes'
            # `except (ValueError, KeyError, IndexError)` as an OSError -> HTTP
            # 500 (the narrow-except class fixed repo-wide 2026-07-19). Degrade
            # to a blank tick instead of crashing the whole export.
            try:
                stamp = datetime.fromtimestamp(x, tz=UTC)
            except (OSError, OverflowError, ValueError):
                return ""
            return stamp.strftime(_date_tick_pattern(self.mode, incr))
        if self.mode == "sci":
            return _format_sci(x, self.digits, incr)
        if self.mode == "eng":
            return _format_eng(x, self.digits, incr)
        if self.thousands or self.percent or self.pattern is not None:
            return tick_number_text(
                x,
                incr,
                self.digits,
                thousands=self.thousands,
                percent=self.percent,
                pattern=self.pattern,
            )
        return _format_fixed(x, self.digits, incr)


def _time_pattern_of(fmt: Mapping[str, Any], mode: str) -> tuple[str, str] | None:
    """The (kind, pattern) a date or clock format carries from the route, if it is a known one."""
    kind, pattern = fmt.get("timeKind"), fmt.get("timePattern")
    if (
        mode in ("date", "time", "datetime", CLOCK_MODE)
        and kind in ("date", "time")
        and is_known_pattern(kind, pattern)
    ):
        return (str(kind), str(pattern))
    return None


def _clock_chars(fmt: Mapping[str, Any] | None) -> int | None:
    """The widest label of the clock column's own pattern, if it has one."""
    pattern = _time_pattern_of(fmt or {}, str((fmt or {}).get("mode")))
    return widest_time_label(*pattern) if pattern else None


def axis_tick_formatter(fmt: Mapping[str, Any] | None) -> Formatter | None:
    """Build a matplotlib tick ``Formatter`` from an ``AxisFormat``-shaped
    mapping (``{"mode": ..., "digits": ...}``). ``None``/an ``"auto"`` mode
    returns ``None`` -- matplotlib's own default formatter stays untouched,
    the same "no override" contract ``apply_axis_scale``'s callers rely on
    for ``"linear"``."""
    if not fmt:
        return None
    mode = fmt.get("mode", "auto")
    if mode not in _MODES:
        return None
    digits = fmt.get("digits", 2)
    chars = fmt.get("labelChars")
    width = int(chars) if isinstance(chars, int) and chars > 0 else None
    pattern = fmt.get("pattern")
    parsed = parse_number_pattern(pattern) if isinstance(pattern, str) else None
    fixed = mode == "fixed"  # the three number looks belong to the decimal format only
    return _AxisTickFormatter(
        str(mode),
        float(digits),
        width,
        thousands=fixed and fmt.get("thousands") is True,
        percent=fixed and fmt.get("percent") is True,
        pattern=parsed if fixed and isinstance(parsed, ParsedPattern) else None,
        time_pattern=_time_pattern_of(fmt, str(mode)),
    )


def apply_tick_formats(
    ax: Any, x_fmt: Mapping[str, Any] | None, y_fmt: Mapping[str, Any] | None
) -> None:
    """Apply ``x_fmt``/``y_fmt`` (``AxisFormat``-shaped mappings) to ``ax``'s
    x/y major tick formatter, when non-``auto``. The single application
    chokepoint shared by ``figure.draw_series_axes`` (single-figure export +
    figure-page panels) and ``figure_break.render_breaks_impl`` (broken-axis
    panels) -- MAIN #24."""
    if x_fmt and x_fmt.get("mode") == CATEGORY_MODE:  # a text X: labels at their positions
        apply_category_axis(ax, x_fmt)
        x_fmt = None
    if y_fmt and y_fmt.get("mode") == CATEGORY_MODE:  # a picked or text Y: its levels
        apply_category_axis(ax, y_fmt, "y")
        y_fmt = None
    pairs = ((ax.xaxis, ax.get_xscale(), x_fmt), (ax.yaxis, ax.get_yscale(), y_fmt))
    for axis, scale, fmt in pairs:
        formatter = axis_tick_formatter(fmt)
        if formatter is None:
            install_auto_formatter(axis, scale, fmt)  # UX audit 8 #8: the auto x10^n
            continue
        if scale == "log":
            # The log rule still picks WHICH ticks carry text (lib/logTicks.ts).
            with heavy_imports("quantized.calc.figure_log_ticks"):
                from quantized.calc.figure_log_ticks import LogTickLabels

            axis.set_major_formatter(LogTickLabels(minor=False, inner=formatter))
            axis.set_minor_formatter(LogTickLabels(minor=True, inner=axis_tick_formatter(fmt)))
        else:
            axis.set_major_formatter(formatter)
            # Whole minutes / hours -- unless a typed step or the screen's
            # hint (`apply_tick_steps`, run first) already placed the ticks.
            locator = axis.get_major_locator()
            if (fmt or {}).get("mode") == CLOCK_MODE and type(locator) is AutoLocator:
                axis.set_major_locator(
                    ClockLocator(vertical=axis is ax.yaxis, chars=_clock_chars(fmt))
                )
            # A calendar mode puts its ticks where the screen does (09:00,
            # 12:00), not at 5000 s multiples (`calc/date_ticks.py`).
            is_date = (fmt or {}).get("mode") in ("date", "time", "datetime")
            auto = type(locator) is AutoLocator
            if is_date and auto and isinstance(formatter, _AxisTickFormatter):
                axis.set_major_locator(
                    DateLocator(formatter.text, formatter.label_chars, vertical=axis is ax.yaxis)
                )
    # Figures-audit #6: the Axis dialog's extras ride the same mapping.
    apply_axis_extras(ax, x_fmt, y_fmt)


def apply_tick_steps(
    ax: Any,
    x_step: float | None,
    y_step: float | None,
    x_scale: str,
    y_scale: str,
    labels: tuple[str, str] = ("X", "Y"),
) -> None:
    """Apply saved major-tick increments to linear axes, and to a log axis'
    sub-decade arithmetic ticks.

    Origin's decoded ``from/to/step`` triples carry a linear increment. A log
    axis keeps its own locator, handed the step for a sub-decade view as the
    screen's ``fixedLogAxisSplits`` uses it; reciprocal axes have their own
    locator. Invalid or absent increments leave matplotlib's locator intact.
    ``MultipleLocator`` anchors ticks at integer multiples of the step, the
    same convention as the interactive ``fixedLinearAxisSplits`` helper.
    """

    def apply_one(
        axis: Any, limits: tuple[float, float], step: float | None, scale: str, label: str
    ) -> None:
        if step is None or not math.isfinite(step):
            return
        if not isinstance(step, TickHint):
            step = abs(step)  # a reversed Origin axis (from > to) stores a negative step
        if step <= 0:
            return
        if isinstance(step, TickHint):  # the screen's increment, only if it fits
            if scale == "linear":
                axis.set_major_locator(HintLocator(step, label))
            return
        if scale == "log":
            if hasattr(axis.get_major_locator(), "step"):  # figure_log_ticks.LogMajorLocator
                axis.get_major_locator().step = float(step)
            return
        span = abs(float(limits[1]) - float(limits[0]))
        if not math.isfinite(span) or span / step > 1000:
            return
        axis.set_major_locator(MultipleLocator(float(step)))

    if isinstance(ax.xaxis.get_major_formatter(), CategoryFormatter):
        x_step = None  # the category locator already thinned to integer positions
    if isinstance(ax.yaxis.get_major_formatter(), CategoryFormatter):
        y_step = None
    if x_scale in ("linear", "log"):
        apply_one(ax.xaxis, ax.get_xlim(), x_step, x_scale, labels[0])
    if y_scale in ("linear", "log"):
        apply_one(ax.yaxis, ax.get_ylim(), y_step, y_scale, labels[1])
