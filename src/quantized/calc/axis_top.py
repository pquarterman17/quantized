"""The top (secondary) X axis of the Axis dialog (gap-audit-2 #5).

A second X axis along the top of the plot whose labels show a transform of
the bottom axis: ``reciprocal`` (``factor / x``: 1/T, 1000/T), ``dspacing``
(Bragg ``d = wavelength / (2 sin(x/2))`` for x = 2-theta in degrees) or
``linear`` (``factor * x + shift``) or ``expr`` (any expression ``f(x)`` of the
bottom axis -- ``1240/x``, ``sqrt(x)`` -- parsed without ``eval`` by
``calc.axis_expr``; only the longest finite, strictly monotonic stretch of the
bottom axis is labelled, so a range through a pole labels its valid side).

A line-for-line port of ``frontend/src/lib/axisTop.ts`` so the screen and the
export pick the SAME tick values and labels (``tests/test_axis_top.py`` and
``axisTop.test.ts`` share one table). :func:`apply_top_axis` draws it on a
matplotlib Axes. Pure: mapping in, matplotlib objects mutated.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Mapping
from functools import lru_cache
from typing import Any

import numpy as np
from matplotlib.ticker import Formatter, Locator

from quantized.calc.axis_expr import compile_expr
from quantized.calc.figure_axis_titles import style_title_label

__all__ = [
    "apply_top_axis",
    "nice_ticks",
    "top_forward",
    "top_inverse",
    "top_label",
    "top_span",
    "top_ticks",
]

TOP_TICK_TARGET = 8
# Closest two top-axis labels may sit, as a fraction of the axis length.
TOP_MIN_GAP = 0.05
# ... and at least this much per character of the widest label (+1), so wide
# labels such as "1200" never touch. Mirrors TOP_GAP_PER_CHAR in axisTop.ts.
TOP_GAP_PER_CHAR = 0.015
# A top axis shows at least this many ticks when the spacing rule allows: while
# fewer survive, the next finer nice step is added (at most two finer levels).
# Mirrors TOP_MIN_TICKS in axisTop.ts.
TOP_MIN_TICKS = 5
_MANTISSAS = (1.0, 2.0, 2.5, 5.0)
# Where a transform is undefined at one end of the axis (1/x at 0, d-spacing at
# 0 or 180 deg), the lower end of the drawn part starts this fraction of the
# upper end above it. Mirrors TOP_SPAN_FLOOR in frontend/src/lib/axisTop.ts.
TOP_SPAN_FLOOR = 0.01
# A typed ``step`` that would draw more ticks than this is ignored (the
# automatic steps apply). Mirrors TOP_MAX_TICKS in axisTop.ts.
TOP_MAX_TICKS = 200
_DEG = math.pi / 180
_DSPACING_MAX = 179.99
# An ``expr`` axis samples the bottom axis this many times to find its valid,
# monotonic stretch; mirrors EXPR_SAMPLES in axisTop.ts.
EXPR_SAMPLES = 400
# ... and trims a same-sign stretch to at most this change in magnitude (the end
# next to a pole is cut back), so ticks do not crowd where the value explodes.
EXPR_MAX_RATIO = 20.0
_EXPR_BISECT = 80


def _f(top: Mapping[str, Any], key: str, default: float) -> float:
    v = top.get(key)
    return float(v) if isinstance(v, (int, float)) and math.isfinite(v) else default


def _expr(top: Mapping[str, Any]) -> Callable[[float], float] | None:
    src = top.get("expr")
    return _compiled(src) if isinstance(src, str) else None


@lru_cache(maxsize=64)
def _compiled(src: str) -> Callable[[float], float] | None:
    try:
        return compile_expr(src)
    except ValueError:
        return None


def _expr_span(fn: Callable[[float], float], lo: float, hi: float) -> tuple[float, float] | None:
    """The longest stretch of [lo, hi] (sampled) where ``fn`` is finite and
    strictly monotonic; a tie keeps the later one (the positive side of a pole)."""
    if not (math.isfinite(lo) and math.isfinite(hi) and hi > lo):
        return None
    n = EXPR_SAMPLES
    xs = [lo + (hi - lo) * i / (n - 1) for i in range(n)]
    ys = [fn(x) for x in xs]
    best: tuple[float, float] | None = None
    start, direction = 0, 0
    for i in range(1, n + 1):
        d = 0
        if i < n and math.isfinite(ys[i]) and math.isfinite(ys[i - 1]):
            d = (ys[i] > ys[i - 1]) - (ys[i] < ys[i - 1])
        if i < n and d != 0 and (direction in (0, d)):
            direction = d
            continue
        if i - 1 > start and (best is None or xs[i - 1] - xs[start] >= best[1] - best[0]):
            best = (xs[start], xs[i - 1])
        start, direction = (i - 1, d) if d != 0 else (i, 0)
    return _trim_to_ratio(fn, best) if best else None


def _trim_to_ratio(fn: Callable[[float], float], span: tuple[float, float]) -> tuple[float, float]:
    lo, hi = span
    flo, fhi = fn(lo), fn(hi)
    if not flo * fhi > 0:
        return span
    big_is_lo = abs(flo) > abs(fhi)
    cap = EXPR_MAX_RATIO * min(abs(flo), abs(fhi))
    if max(abs(flo), abs(fhi)) <= cap:
        return span
    a, c = (lo, hi) if big_is_lo else (hi, lo)  # |f(a)| > cap >= |f(c)|
    for _ in range(_EXPR_BISECT):
        mid = (a + c) / 2
        if abs(fn(mid)) > cap:
            a = mid
        else:
            c = mid
    return (c, hi) if big_is_lo else (lo, c)


def _expr_inverse(fn: Callable[[float], float], t: float, span: tuple[float, float]) -> float:
    lo, hi = span
    flo, fhi = fn(lo), fn(hi)
    if not (math.isfinite(t) and min(flo, fhi) <= t <= max(flo, fhi)):
        return math.nan
    rising = fhi > flo
    for _ in range(_EXPR_BISECT):
        mid = (lo + hi) / 2
        if (fn(mid) < t) == rising:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def top_forward(top: Mapping[str, Any], x: float) -> float:
    """x -> the top axis' value, or NaN outside the transform's domain."""
    if top.get("kind") == "expr":
        fn = _expr(top)
        return fn(x) if fn else math.nan
    factor = _f(top, "factor", 1.0)
    kind = top.get("kind")
    if kind == "reciprocal":
        return math.nan if x == 0 else factor / x
    if kind == "linear":
        return factor * x + _f(top, "shift", 0.0)
    lam = _f(top, "wavelength", math.nan)
    return lam / (2 * math.sin((x / 2) * _DEG)) if 0 < x < 180 else math.nan


def _inverse_on(top: Mapping[str, Any], t: float, span: tuple[float, float] | None) -> float:
    fn = _expr(top)
    return _expr_inverse(fn, t, span) if fn and span else math.nan


def top_inverse(top: Mapping[str, Any], t: float, rng: tuple[float, float] | None = None) -> float:
    """The top axis' value -> x, or NaN outside the domain. An ``expr`` axis is
    inverted numerically inside the valid stretch of the bottom range ``rng``."""
    if top.get("kind") == "expr":
        return _inverse_on(top, t, top_span(top, *rng) if rng else None)
    factor = _f(top, "factor", 1.0)
    kind = top.get("kind")
    if kind == "reciprocal":
        return math.nan if t == 0 else factor / t
    if kind == "linear":
        return math.nan if factor == 0 else (t - _f(top, "shift", 0.0)) / factor
    if not t > 0:
        return math.nan
    r = _f(top, "wavelength", math.nan) / (2 * t)
    return (2 * math.asin(r)) / _DEG if r <= 1 else math.nan


def top_span(top: Mapping[str, Any], lo: float, hi: float) -> tuple[float, float] | None:
    """The part of the bottom axis [lo, hi] where the transform is finite and
    monotonic, or ``None`` when no part is (1/x needs x > 0; d-spacing needs
    0 < x < 180). A range that runs into the singularity keeps only its valid
    side, starting a small fraction of the way in so the mapped range is finite."""
    lo, hi = float(min(lo, hi)), float(max(lo, hi))
    kind = top.get("kind")
    if kind == "linear":
        return (lo, hi)
    if kind == "expr":
        fn = _expr(top)
        return _expr_span(fn, lo, hi) if fn else None
    if kind == "reciprocal":
        top_hi = hi
    elif kind == "dspacing":
        top_hi = min(hi, _DSPACING_MAX)
    else:
        return None
    if not (math.isfinite(lo) and math.isfinite(top_hi)) or top_hi <= 0 or lo >= top_hi:
        return None
    return (lo if lo > 0 else top_hi * TOP_SPAN_FLOOR, top_hi)


def _nice_step(a: float, b: float, target: int) -> float | None:
    lo, hi = min(a, b), max(a, b)
    if not (math.isfinite(lo) and math.isfinite(hi) and hi > lo):
        return None
    raw = (hi - lo) / target
    mag = 10.0 ** math.floor(math.log10(raw))
    return next((m for m in (1, 2, 2.5, 5, 10) if m * mag >= raw * (1 - 1e-9)), 10) * mag


def nice_ticks(a: float, b: float, target: int = TOP_TICK_TARGET) -> tuple[list[float], int]:
    """Nice tick values covering [a, b]: steps of 1, 2, 2.5 or 5 times a power
    of ten, about ``target`` of them, and the decimals their labels need."""
    lo, hi = min(a, b), max(a, b)
    if not (math.isfinite(lo) and math.isfinite(hi) and hi > lo):
        return [], 0
    raw = (hi - lo) / target
    exp = math.floor(math.log10(raw))
    mag = 10.0**exp
    mult = next((m for m in (1, 2, 2.5, 5, 10) if m * mag >= raw * (1 - 1e-9)), 10)
    step = mult * mag
    decimals = max(0, -exp + (1 if mult == 2.5 else 0) - (1 if mult == 10 else 0))
    values = [
        float(f"{k * step:.12g}")
        for k in range(math.ceil(lo / step - 1e-9), math.floor(hi / step + 1e-9) + 1)
    ]
    return values, min(decimals, 12)


def top_label(value: float, decimals: int) -> str:
    """A tick label: ``value`` to ``decimals`` places, never ``-0``."""
    s = f"{value:.{decimals}f}"
    return s[1:] if s.startswith("-") and float(s) == 0 else s


def _step_parts(step: float) -> tuple[int, int]:
    exp = math.floor(math.log10(step) + 1e-9)
    mant = round(step / 10.0**exp, 6)
    return exp, _MANTISSAS.index(mant) if mant in _MANTISSAS else 0


def _levels(step: float, finer: int) -> list[float]:
    """``step`` then the ``finer`` next smaller nice steps (1, 2, 2.5, 5 x 10^e)."""
    exp, idx = _step_parts(step)
    out = [step]
    for _ in range(finer):
        idx -= 1
        if idx < 0:
            idx, exp = len(_MANTISSAS) - 1, exp - 1
        out.append(float(f"{_MANTISSAS[idx] * 10.0**exp:.12g}"))
    return out


def _step_places(step: float) -> int:
    """The decimals a typed step needs (0.25 -> 2, 2e-7 -> 7); mirrors ``stepPlaces``."""
    mant, exp = f"{step:.11e}".split("e")
    frac = mant.rstrip("0").partition(".")[2]
    return min(12, max(0, len(frac) - int(exp)))


def _typed_step(top: Mapping[str, Any], values: tuple[float, float]) -> float | None:
    step = _f(top, "step", 0.0)
    return step if step > 0 and abs(values[1] - values[0]) / step <= TOP_MAX_TICKS else None


def _step_decimals(step: float) -> int:
    exp, idx = _step_parts(step)
    return min(12, max(0, -exp + (1 if _MANTISSAS[idx] == 2.5 else 0)))


def _select(
    top: Mapping[str, Any],
    valid: tuple[float, float],
    values: tuple[float, float],
    levels: list[float],
    span: float,
    typed: bool,
    fr: Callable[[float], float],
) -> list[tuple[float, float, str]]:
    """Ticks from the nice multiples of every step in ``levels``. The coarsest
    step a value is a multiple of is its rank; candidates are taken nicest first
    and kept only when their centre sits far enough from every kept one: at
    least TOP_MIN_GAP of the axis, and TOP_GAP_PER_CHAR per character of the
    wider of the two labels (+1), so labels never touch."""
    lo, hi = valid
    digits = top.get("digits")
    decimals = (
        digits
        if isinstance(digits, int) and not isinstance(digits, bool) and 0 <= digits <= 12
        else _step_places(levels[0])
        if typed
        else max(_step_decimals(step) for step in levels)  # all steps: 0.25 never reads 0.2
    )
    ranked: dict[float, int] = {}
    for rank, step in enumerate(levels):
        first = math.ceil(min(values) / step - 1e-9)
        for k in range(first, math.floor(max(values) / step + 1e-9) + 1):
            ranked.setdefault(float(f"{k * step:.12g}"), rank)
    cands: list[tuple[int, float, float, str]] = []
    for value, rank in ranked.items():
        pos = (
            _inverse_on(top, value, valid) if top.get("kind") == "expr" else top_inverse(top, value)
        )
        if math.isfinite(pos) and lo - span * 1e-9 <= pos <= hi + span * 1e-9:
            cands.append((rank, pos, value, top_label(value, decimals)))
    cands.sort(key=lambda c: (c[0], c[1]))
    kept: list[tuple[float, float, str]] = []
    for _rank, pos, value, label in cands:
        ok = True
        for kpos, _kv, klabel in [] if typed else kept:
            gap = max(TOP_MIN_GAP, TOP_GAP_PER_CHAR * (max(len(label), len(klabel)) + 1))
            if abs(fr(pos) - fr(kpos)) < gap - 1e-9:
                ok = False
                break
        if ok:
            kept.append((pos, value, label))
    kept.sort()
    return kept


def top_ticks(
    top: Mapping[str, Any],
    lo: float,
    hi: float,
    along: Callable[[float], float] | None = None,
) -> list[tuple[float, float, str]]:
    """``(position in x, value, label)`` per tick for a bottom axis showing
    [lo, hi]; only the part of the axis inside the transform's domain gets ticks, and
    none when no part does. Where the nice-step ticks bunch up (1/T), finer steps
    are added, nicest first, until TOP_MIN_TICKS fit without touching."""
    lo, hi = min(lo, hi), max(lo, hi)
    valid = top_span(top, lo, hi)
    if valid is None:
        return []
    span = hi - lo  # label spacing is measured on the whole axis
    fr = along or (lambda x: (x - lo) / span)  # where x sits along the drawn axis, 0 to 1
    values = (top_forward(top, valid[0]), top_forward(top, valid[1]))
    step = _nice_step(values[0], values[1], TOP_TICK_TARGET)
    if step is None:
        return []
    typed = _typed_step(top, values)
    levels = [typed] if typed else _levels(step, 2)
    kept: list[tuple[float, float, str]] = []
    for n in (1,) if typed else (1, 2, 3):
        kept = _select(top, valid, values, levels[:n], span, typed is not None, fr)
        if len(kept) >= TOP_MIN_TICKS:
            break
    return kept


def _along(ax: Any, lo: float, hi: float) -> Callable[[float], float] | None:
    """Where x sits along the drawn axis (0 to 1) when its scale is not linear
    (log, reciprocal): the label gap is a share of the axis as DRAWN."""
    if ax.get_xscale() == "linear":
        return None
    tr = ax.xaxis.get_transform()

    def pos(x: float) -> float:
        return float(tr.transform(np.array([x], dtype=float))[0])

    span = abs(pos(hi) - pos(lo))
    return (lambda x: pos(x) / span) if math.isfinite(span) and span > 0 else None


class _TopLocator(Locator):
    """The secondary axis' ticks, recomputed from the PRIMARY axis' limits."""

    def __init__(self, ax: Any, top: Mapping[str, Any]) -> None:
        self.ax = ax
        self.top = top
        self.labels: dict[float, str] = {}
        self.sec: Any = None

    def __call__(self) -> list[float]:
        lo, hi = self.ax.get_xlim()
        ticks = top_ticks(self.top, lo, hi, _along(self.ax, lo, hi))
        if self.sec is not None:  # nothing valid to show: no axis, no title
            self.sec.set_visible(top_span(self.top, lo, hi) is not None)
        self.labels = {value: label for _pos, value, label in ticks}
        return [value for _pos, value, _label in ticks]


class _TopFormatter(Formatter):
    def __init__(self, locator: _TopLocator) -> None:
        self.locator = locator

    def __call__(self, x: float, pos: int | None = None) -> str:
        labels = self.locator.labels
        if not labels:
            return ""
        nearest = min(labels, key=lambda v: abs(v - x))
        return labels[nearest] if abs(nearest - x) <= 1e-9 * max(1.0, abs(x)) else ""


def _clamped(ax: Any, top: Mapping[str, Any], fn: Any, *, forward: bool) -> Any:
    """``fn`` with its argument kept inside the valid part of the primary
    axis (read lazily from its limits), so matplotlib always maps the limits
    to finite numbers. With no valid part the axis is hidden and x passes through."""

    def apply(v: float) -> float:
        valid = top_span(top, *ax.get_xlim())
        if valid is None:
            return v
        return float(fn(min(max(v, valid[0]), valid[1])) if forward else fn(v))

    return apply


def _vectorize(fn: Any) -> Any:
    def apply(values: Any) -> Any:
        arr = np.asarray(values, dtype=float)
        with np.errstate(all="ignore"):
            return np.vectorize(fn, otypes=[float])(arr) if arr.size else arr

    return apply


def apply_top_axis(
    ax: Any, top: Mapping[str, Any] | None, *, label_size: float | None = None
) -> Any:
    """Add the top axis ``top`` describes to ``ax``; returns it (or ``None``
    when ``top`` is absent or cannot be drawn)."""
    if not top or top.get("kind") not in ("reciprocal", "dspacing", "linear", "expr"):
        return None
    if top.get("kind") == "expr" and _expr(top) is None:
        return None
    if top.get("kind") == "dspacing" and not _f(top, "wavelength", 0.0) > 0:
        return None
    if top.get("kind") not in ("dspacing", "expr") and _f(top, "factor", 1.0) == 0:
        return None
    inverse = (
        (lambda t: _inverse_on(top, t, top_span(top, *ax.get_xlim())))
        if top.get("kind") == "expr"
        else (lambda t: top_inverse(top, t))
    )
    sec = ax.secondary_xaxis(
        "top",
        functions=(
            _vectorize(_clamped(ax, top, lambda x: top_forward(top, x), forward=True)),
            _vectorize(_clamped(ax, top, inverse, forward=False)),
        ),
    )
    # The bottom axis' ticks repeated along the top edge would read as ticks of this axis.
    ax.tick_params(axis="x", which="both", top=False)
    locator = _TopLocator(ax, top)
    locator.sec = sec
    sec.xaxis.set_major_locator(locator)
    sec.xaxis.set_major_formatter(_TopFormatter(locator))
    sec.xaxis.set_minor_locator(_NoTicks())
    title = top.get("title")
    if isinstance(title, str) and title:
        sec.set_xlabel(title)
        look = getattr(ax, "_qz_top_title", None)  # its Format (family, colour, angle, ...)
        if isinstance(look, Mapping):
            style_title_label(ax.figure, sec.xaxis.label, "top", look)
    if label_size is not None:
        sec.tick_params(labelsize=label_size)
    color = top.get("color")
    if isinstance(color, str) and _HEX.fullmatch(color):
        sec.tick_params(colors=color)
        sec.xaxis.label.set_color(color)
        sec.spines["top"].set_color(color)
        ax.spines["top"].set_color(color)  # the frame's line lies over it
    return sec


_HEX = re.compile(r"#[0-9a-fA-F]{6}")


class _NoTicks(Locator):
    def __call__(self) -> list[float]:
        return []
