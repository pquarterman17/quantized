"""Axis-scale resolution + the reciprocal (1/x) transform for matplotlib
export (MAIN #12 -- Arrhenius-style plots: ln(rho) or log tau vs 1/T). Pure
layer. Split out of ``calc.figure`` purely to stay under the 500-line
god-module ceiling (mirrors ``figure_break``/``figure_overrides``).

matplotlib has no built-in reciprocal scale, so this applies one via
``Axes.set_xscale("function", functions=(f, finv))`` -- matplotlib's own
documented custom-scale hook (``matplotlib.scale.FuncScale``) -- with the
increasing transform ``f(v) = -1/v`` (``figure_reciprocal``: low value at the left, as the screen
and Origin draw it) plus a tick
locator that places ticks at "nice" values evenly spaced IN 1/x SPACE,
returned in the ORIGINAL x units. That mirrors the screen-side reciprocal
scale (``frontend/src/lib/uplotOpts.ts``'s ``reciprocalTransform`` /
``reciprocalAxisSplits``): the axis POSITIONS by 1/x, but tick LABELS still
read the natural variable (e.g. T in Kelvin) -- Origin's "Reciprocal" axis
type convention.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np
from matplotlib.ticker import Locator

from quantized.calc.axis_breaks import is_broken_axis
from quantized.calc.axis_offset_recip import in_recip_domain, recip_offset_of
from quantized.calc.axis_scales import in_prob_domain, prob_unit_of
from quantized.calc.figure_autoscale import mask_nonpositive, scan_of, shared_autoscale
from quantized.calc.figure_bar_kinds import bar_room, include_zero, x_autoscaled
from quantized.calc.figure_log_ticks import LogMajorLocator, LogMinorLocator, LogTickLabels
from quantized.calc.figure_reciprocal import (
    ReciprocalTickLabels,
    reciprocal_forward,
    reciprocal_inverse,
)

__all__ = ["apply_axis_scale", "drawable_lim", "reciprocal_tick_values", "resolve_axis_scale"]

_SCALES = ("linear", "log", "reciprocal")


def resolve_axis_scale(explicit: str | None, legacy_log: bool) -> str:
    """MAIN #12 back-compat bridge: an explicit ``x_scale``/``y_scale`` (a
    new caller) wins when it's one of the 3 valid tokens; otherwise fall back
    to the old ``x_log``/``y_log`` boolean (``True`` -> ``"log"``, ``False``
    -> ``"linear"``) -- the same convention as the frontend's
    ``lib/plotview.ts``'s ``scaleFromLog``."""
    if explicit in _SCALES:
        return explicit
    return "log" if legacy_log else "linear"


def _nice_step(raw: float) -> float:
    """A nice round step >= raw, snapped to 1/2/5/10 x 10^n (mirrors the
    frontend's ``niceLinearStep``)."""
    if raw <= 0 or not np.isfinite(raw):
        return 1.0
    mag = float(10.0 ** np.floor(np.log10(raw)))
    norm = raw / mag
    snapped = 1.0 if norm < 1.5 else 2.0 if norm < 3.0 else 5.0 if norm < 7.0 else 10.0
    return snapped * mag


def reciprocal_tick_values(vmin: float, vmax: float, target: int = 5) -> list[float]:
    """Reciprocal-axis tick positions for a ``[vmin, vmax]`` data-space range:
    "nice" values evenly spaced in 1/x space, mapped back to ORIGINAL x units
    (mirrors the frontend's ``reciprocalAxisSplits``). Degenerate ranges
    (non-positive, or inverted/zero-width) return ``[]``."""
    if not (vmin > 0) or not (vmax > vmin):
        return []
    r0, r1 = 1.0 / vmin, 1.0 / vmax
    lo, hi = min(r0, r1), max(r0, r1)
    if not (hi > lo):
        return [vmin, vmax]
    step = _nice_step((hi - lo) / max(1, target))
    eps = 1e-9
    n0 = int(np.ceil(lo / step - eps))
    n1 = int(np.floor(hi / step + eps))
    out: list[float] = []
    for n in range(n0, n1 + 1):
        r = n * step
        if r == 0:
            continue  # 1/0 is undefined -- skip the (rare) exact-zero tick
        v = float(np.round(1.0 / r, 10))
        if vmin * (1 - eps) <= v <= vmax * (1 + eps):
            out.append(v)
    return sorted(out)


class _ReciprocalLocator(Locator):
    """Matplotlib tick locator for a reciprocal-scaled axis: ticks land at
    "nice" 1/x-evenly-spaced values, returned in ORIGINAL x units (see
    :func:`reciprocal_tick_values`). ``self.axis`` is set by matplotlib when
    the locator is attached via ``set_major_locator``."""

    def tick_values(self, vmin: float, vmax: float) -> list[float]:
        return reciprocal_tick_values(min(vmin, vmax), max(vmin, vmax))

    def __call__(self) -> list[float]:
        if self.axis is None:
            return []
        vmin, vmax = self.axis.get_view_interval()
        return self.tick_values(vmin, vmax)


def drawable_lim(
    ax: Any, axis: str, lo: float | None, hi: float | None
) -> tuple[float | None, float | None]:
    """A typed limit pair with each side <= 0 turned to ``None`` (auto) when
    ``ax``'s ``axis`` is log or reciprocal. matplotlib's log ``set_ylim``
    already ignores such a side, but the reciprocal FuncScale keeps it, and
    1/x then maps every point to NaN (a blank export). The screen's rule is
    ``frontend/src/lib/canvasLims.ts``'s ``drawableLim``. The other
    ``"function"`` scale this package sets is a broken linear Y axis
    (``calc.axis_breaks``), which takes any limit, as the screen's does."""
    scale = ax.get_xscale() if axis == "x" else ax.get_yscale()
    if scale not in ("log", "function"):
        return lo, hi
    target = ax.xaxis if axis == "x" else ax.yaxis
    if scale == "function" and is_broken_axis(target):
        return lo, hi
    c = recip_offset_of(target) if scale == "function" else None
    if (
        c is not None
    ):  # an Offset reciprocal axis (calc.axis_offset_recip): a side off its domain is auto
        return (lo if lo is not None and in_recip_domain(lo, c) else None), (
            hi if hi is not None and in_recip_domain(hi, c) else None
        )
    unit = prob_unit_of(target) if scale == "function" else None
    if unit is not None:
        # A probability axis (calc.axis_scales): a side off its open domain is auto.
        def keep(v: float | None) -> float | None:
            return v if v is not None and in_prob_domain(v, unit) else None

        return keep(lo), keep(hi)
    return (None if lo is None or lo <= 0 else lo), (None if hi is None or hi <= 0 else hi)


def apply_axis_scale(ax: Any, axis: str, scale: str, fmt: Mapping[str, Any] | None = None) -> None:
    """Apply ``scale`` (``"linear"``/``"log"``/``"reciprocal"``) to ``ax``'s
    x or y axis (``axis`` is ``"x"`` or ``"y"``). ``"linear"`` is a no-op
    (matplotlib's own default). ``"reciprocal"`` uses the ``"function"``
    scale (matplotlib's documented custom-scale hook,
    :class:`matplotlib.scale.FuncScale`) with the self-inverse 1/x transform
    plus :class:`_ReciprocalLocator` for reciprocal-spaced ticks.

    Linear and log axes then autoscale by the screen's rule, and a log axis'
    lines break at values <= 0 (:mod:`quantized.calc.figure_autoscale`), so
    call this after every series and error bar is drawn."""
    set_scale = ax.set_xscale if axis == "x" else ax.set_yscale
    if scale == "log":
        set_scale("log")
        target = ax.xaxis if axis == "x" else ax.yaxis
        # Screen-parity ticks and labels (lib/logTicks.ts, figure_log_ticks).
        target.set_major_locator(LogMajorLocator())
        target.set_minor_locator(LogMinorLocator())
        target.set_major_formatter(LogTickLabels(minor=False))
        target.set_minor_formatter(LogTickLabels(minor=True))
        scanned = scan_of(ax, axis)  # before the blanking: the canvas sees those rows as finite
        mask_nonpositive(ax, axis)
    if scale in ("linear", "log"):
        room = scale == "linear" and axis == "x" and x_autoscaled(ax)
        shared_autoscale(ax, axis, scale, include_zero(fmt), scanned if scale == "log" else None)
        if room:
            bar_room(ax)  # half a slot before the first bar and after the last
        return
    if scale == "reciprocal":
        scanned = scan_of(ax, axis)
        set_scale("function", functions=(reciprocal_forward, reciprocal_inverse))
        shared_autoscale(ax, axis, scale, scanned=scanned)
        locator = _ReciprocalLocator()
        (ax.xaxis if axis == "x" else ax.yaxis).set_major_formatter(ReciprocalTickLabels())
        if axis == "x":
            ax.xaxis.set_major_locator(locator)
        else:
            ax.yaxis.set_major_locator(locator)
