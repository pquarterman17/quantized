"""The export's autoscale and log-axis gaps, ruled as the screen's canvas.

matplotlib pads a linear view by 5% each side and a log one by 5% of its
decades; the screen (uPlot) snaps a log view outward to a one-digit mantissa
below and a whole decade above (``rangeLog``), and never pads data on one side
of zero across it. ``shared_autoscale`` applies the screen's rule to an axis
the caller has not given a typed limit (``_apply_overrides`` sets those after).

A linear axis with a real span takes the canvas' rule as well (publication-
figures audit #11: the screen read x 0.1..9.9 where the export padded to
0..10.4, so a text box placed against the data sat elsewhere in the PDF).
uPlot ranges x to exactly the data ([min, max], ``autoScaleX``) and y by
``rangeNum(min, max, 0.1, true)`` -- a 10% pad snapped out to a tenth of the
span's decade, soft at zero (``range_num``). A NON-ASCENDING x (a hysteresis
loop) takes the canvas' full-scan path instead: x padded 2% each side
(``padXDomain``), y padded 10% and soft at zero but not snapped
(``fullYExtents``); so does an x whose first or last row draws no point, or
whose first value is missing (a leading blank cell: ``xIsAscending``), the
rows with no x drawing nothing and ranging neither axis.
Both halves read ``tests/fixtures/wire/linear_autoscale.json``.

An autoscaled linear axis is also widened so the largest size-by bubble fits
(:mod:`quantized.calc.figure_bubble_pad`, the canvas' ``lib/bubblePad.ts``).

A FLAT (zero-span) axis takes uPlot's own rule too, on x, y and y2 alike
(``flat_auto_range``; ``log_auto_range`` already is ``rangeLog``'s): a flat
1000 Oe field reads 0..2000, not matplotlib's ~950..1050, which frames a
constant like a trace resolved to 0.1%. The rule, and why, is stated once in
``frontend/src/lib/flatAutoscaleFixture.test.ts``; both halves read
``tests/fixtures/wire/flat_autoscale.json``.

On a log axis a scanned x (above) takes the same full-scan view, as a ratio
(``min / 1.1`` .. ``max * 1.1``: ``padXDomain`` and ``fullYExtents`` with
``positiveOnly``), where an ascending x takes ``rangeLog``'s whole decades --
the export used to apply ``rangeLog`` to both, so data on 2..15 read 1..100 in
the export and 2..15 on the screen.

On a log axis:

* a value <= 0 has no position. matplotlib's default clips it to the bottom
  edge, so a line dropped there (spin-flip PNR, zero-count XRD). The drawn
  line's copy of such points becomes NaN -- a gap with no marker, as the
  screen's ``lib/logGaps.ts`` -- and the data are untouched;
* an error-bar end more than two decades below the lowest point (or <= 0)
  does not stretch the view; the bar runs to the axis floor, as the screen's
  ``lib/uplotErrorRange.ts`` ``barFloor``.

A TURNED axes (:class:`~quantized.calc.figure_orient.TransposedAxes`: horizontal
bars, Exchange X-Y) is unwrapped here: the LOGICAL ``axis`` ("x" = the X
quantity) sits on the real axes' other physical axis, so each function reads
the real artists' swapped coordinate and sets the real swapped limit, while the
rule it applies (X's flat/scan rule, Y's padded one) stays the logical axis's,
as on the screen.

Pure layer (matplotlib + numpy only).
"""

from __future__ import annotations

import math
import re
import sys
from typing import Any

import numpy as np
from matplotlib.collections import LineCollection, PathCollection
from matplotlib.container import BarContainer, ErrorbarContainer
from numpy.typing import NDArray

from quantized.calc.figure_bar_kinds import XY_BARS_ATTR, zero_in_view
from quantized.calc.figure_bubble_pad import pad_for_bubbles
from quantized.calc.figure_connect import ROWS_ATTR
from quantized.calc.figure_orient import TransposedAxes
from quantized.calc.figure_overlay_scale import is_overlay
from quantized.calc.figure_ticks import _pow10
from quantized.calc.figure_warnings import set_keyed_figure_warning

__all__ = [
    "flat_auto_range",
    "log_auto_range",
    "mask_nonpositive",
    "range_num",
    "scan_of",
    "shared_autoscale",
]


def _fix(v: float) -> float:
    """Drop float noise (uPlot's ``fixFloat``)."""
    return float(f"{v:.12g}")


_NOISE = re.compile(r"\.\d*?(?=9{6,}|0{6,})")


def _js_str(v: float) -> str:
    """``String(v)`` in JS: positional from 1e-6 up to 1e21, else exponent."""
    if v == 0 or 1e-6 <= abs(v) < 1e21:
        return np.format_float_positional(v, unique=True, trim="-")
    return np.format_float_scientific(v, unique=True, trim="-", exp_digits=1)


def _round_dec(v: float, dec: int) -> float:
    """uPlot's ``roundDec`` (half up, with its 1 + epsilon nudge)."""
    if v.is_integer():
        return v
    p = 10.0**dec
    n = v * p * (1 + sys.float_info.epsilon)
    whole = math.floor(n)  # Math.round exactly: n + 0.5 itself can round
    return (whole + (n - whole >= 0.5)) / p


def _fix_float(v: float) -> float:
    """uPlot's ``fixFloat``: round off a run of six 0s or 9s in the digits
    (``1999.9999999998`` -> ``2000``) -- exact, where ``_fix`` is 12 digits."""
    if v.is_integer():
        return v
    text = _js_str(v)
    run = _NOISE.search(text)
    if run is None:
        return v
    if "e-" in text:
        num, exp = text.split("e")
        return float(f"{_fix_float(float(num))}e{exp}")
    return _round_dec(v, len(run.group(0)) - 1)


def flat_auto_range(lo: float, hi: float) -> tuple[float, float] | None:
    """uPlot's ``rangeNum(lo, hi, 0.1, true)`` when [lo, hi] is flat by its
    own test (a span under 1e-24, or 11+ decades below the values), else
    None. The span grows by |v| each side, snapped out to a tenth of v's
    decade, never across zero (a soft 0); a flat 0 reads 0..100."""
    delta = hi - lo
    scalar = max(abs(lo), abs(hi))
    if delta >= 1e-24 and abs(math.log10(scalar) - math.log10(delta)) <= 10:
        return None
    delta = 1e-24 if lo == 0 or hi == 0 else 0.0
    nonzero = delta or scalar or 1e3
    incr = _pow10(math.floor(math.log10(nonzero))) / 10
    pad = nonzero * (0.1 if delta else 1.0)
    new_lo = _round_dec(_fix_float(math.floor(_fix_float((lo - pad) / incr)) * incr), 24)
    new_hi = _round_dec(_fix_float(math.ceil(_fix_float((hi + pad) / incr)) * incr), 24)
    out_lo = 0.0 if lo >= 0 and new_lo <= 0 else new_lo
    out_hi = 0.0 if hi <= 0 and new_hi >= 0 else new_hi
    return (0.0, 100.0) if out_lo == out_hi == 0 else (out_lo, out_hi)


def range_num(lo: float, hi: float) -> tuple[float, float]:
    """uPlot's ``rangeNum(lo, hi, 0.1, true)`` -- the canvas' y autoscale:
    the span grows by 10% each side, snapped out to a tenth of the span's
    decade, and never crosses zero (soft 0). A flat span is
    :func:`flat_auto_range`'s."""
    flat = flat_auto_range(lo, hi)
    if flat is not None:
        return flat
    delta = hi - lo
    incr = _pow10(math.floor(math.log10(delta))) / 10
    pad = delta * 0.1
    new_lo = _round_dec(_fix_float(math.floor(_fix_float((lo - pad) / incr)) * incr), 24)
    new_hi = _round_dec(_fix_float(math.ceil(_fix_float((hi + pad) / incr)) * incr), 24)
    return (
        0.0 if lo >= 0 and new_lo <= 0 else new_lo,
        0.0 if hi <= 0 and new_hi >= 0 else new_hi,
    )


def _scan_range(lo: float, hi: float, axis: str) -> tuple[float, float]:
    """The canvas' full-scan view of a non-ascending x (``padXDomain``: 2%
    each side) or of y beside one (``fullYExtents``: 10%, soft at zero)."""
    flat = flat_auto_range(lo, hi)
    if flat is not None:
        return flat
    if axis == "x":
        pad = (hi - lo) * 0.02
        return (lo - pad, hi + pad)
    pad = (hi - lo) * 0.1
    return (
        lo - pad if lo < 0 else max(0.0, lo - pad),
        hi + pad if hi >= 0 else min(0.0, hi + pad),
    )


def _col(line: Any, which: int) -> NDArray[np.float64]:
    """Column ``which`` (0 = x, 1 = y) of what the line stands for: its data rows, else its path."""
    rows = getattr(line, ROWS_ATTR, None)
    if rows is not None:
        return np.asarray(rows[which], dtype=float)
    return np.asarray(line.get_xdata() if which == 0 else line.get_ydata(), dtype=float)


def _x_scanned(axes: list[Any], turned: bool = False) -> bool:
    """Does the canvas range x by its full scan? It does for a non-ascending
    x (``xIsAscending``), an x with a missing value, and for an x whose first or last row no series
    draws (uPlot's own autoscale would range over those blank rows)."""
    for a in axes:
        caps = {id(cap) for c in a.containers if isinstance(c, ErrorbarContainer) for cap in c[1]}
        lines = [ln for ln in a.lines if ln.get_transform() == a.transData and id(ln) not in caps]
        if not lines:
            continue
        xs = lines[0].__dict__.get(_XS, _col(lines[0], 1 if turned else 0))
        if xs.size and not np.all(np.isfinite(xs)):
            return True  # a blank x anywhere: the canvas scans (`xSortedFast`)
        finite = xs[np.isfinite(xs)]
        if finite.size > 1 and np.any(np.diff(finite) < 0):
            return True
        cols = [_col(ln, 0 if turned else 1) for ln in lines]
        ys = [c for c in cols if len(c) == len(xs)]
        for r in (0, len(xs) - 1):
            if xs.size and ys and not any(np.isfinite(y[r]) for y in ys if y.size > r):
                return True
        if _block_layout(ys):
            return True
    return False


def _block_layout(ys: list[NDArray[np.float64]]) -> bool:
    """A waterfall X step's block layout (``calc.plot_waterfall_x``; the
    canvas' ``PlotPayload.blockRows``): two or more series, each drawing only
    rows no other series draws. The canvas always scans x for it."""
    if len(ys) < 2:
        return False
    drawn = [np.isfinite(y) for y in ys]
    if any(not d.any() for d in drawn):
        return False
    return bool(np.all(np.sum(drawn, axis=0) <= 1))


def log_auto_range(lo: float, hi: float) -> tuple[float, float]:
    """uPlot's ``rangeLog(lo, hi, 10, false)``: ``lo`` down to a one-digit
    mantissa in its own decade, ``hi`` up to the next whole decade."""
    if lo == hi:
        lo, hi = lo / 10, hi * 10
    lo_incr = _pow10(math.floor(math.log10(lo)))
    hi_incr = _pow10(math.ceil(math.log10(hi)))
    return (
        _fix(math.floor(_fix(lo / lo_incr)) * lo_incr),
        _fix(math.ceil(_fix(hi / hi_incr)) * hi_incr),
    )


def _axes_of(ax: Any, axis: str) -> list[Any]:
    """``ax`` plus every axes sharing its ``axis`` (facets share x)."""
    shared = ax.get_shared_x_axes() if axis == "x" else ax.get_shared_y_axes()
    return list(shared.get_siblings(ax))


def _xy_bars(a: Any) -> bool:
    """Does ``a`` hold an X-Y bar curve (:data:`~quantized.calc.figure_bar_kinds.XY_BARS_ATTR`)?"""
    return any(getattr(c, XY_BARS_ATTR, None) for c in a.containers)


def _real(ax: Any, axis: str) -> tuple[Any, str, bool]:
    """``(real axes, its physical axis for the logical ``axis``, turned)``."""
    if isinstance(ax, TransposedAxes):
        return ax.real, "y" if axis == "x" else "x", True
    return ax, axis, False


def mask_nonpositive(ax: Any, axis: str) -> None:
    """NaN every value <= 0 in the drawn copy of ``ax``'s data lines along
    ``axis`` (see the module doc)."""
    ax, axis, turned = _real(ax, axis)
    dropped = 0
    for line in ax.lines:
        if line.get_transform() != ax.transData:
            continue
        v = np.asarray(line.get_xdata() if axis == "x" else line.get_ydata(), dtype=float)
        # as the canvas counts: data rows with a point to hide, never an error bar's cap, and
        # for a fitted connector its rows, not the samples of the path through them
        data = getattr(line, ROWS_ATTR, None)  # logical (x, y), whatever way the plot is turned
        if data is not None:
            i = int((axis == "y") != turned)
            at, other = (np.asarray(data[k], dtype=float) for k in (i, 1 - i))
        else:
            i = 0 if axis == "x" else 1
            at, other = v, np.asarray(line.get_ydata() if axis == "x" else line.get_xdata())
        shown = np.isfinite(other) if i == 0 else True  # a blank X still hides a Y
        caps = {id(c) for e in ax.containers if isinstance(e, ErrorbarContainer) for c in e[1]}
        rows = np.flatnonzero((at <= 0) & shown) if id(line) not in caps else at[:0]
        ax.figure.__dict__.setdefault(_HIDDEN, set()).update((id(line), int(r)) for r in rows)
        dropped += rows.size
        if v.size and np.any(v <= 0):
            if axis == "x":  # the canvas still reads these rows as finite (``scan_of``)
                line.__dict__[_XS] = v
            masked = np.where(v > 0, v, np.nan)
            line.set_xdata(masked) if axis == "x" else line.set_ydata(masked)
    if dropped:  # said, not swallowed: a log axis silently thinning a curve
        _note_hidden(ax.figure)


def _note_hidden(fig: Any) -> None:
    """The screen's own note (``lib/logAxisNotice.ts``): one count for the figure, a point
    hidden by both of its axes counted once."""
    n = len(fig.__dict__[_HIDDEN])
    set_keyed_figure_warning(
        fig, f"{n} non-positive point{'' if n == 1 else 's'} hidden on the log axis"
    )


def _drawn(xy: NDArray[np.float64]) -> NDArray[np.float64]:
    """The (x, y) rows that draw a point: both coordinates finite. A row with
    no x (a leading blank cell) draws nothing and ranges neither axis, as the
    canvas' ``fullXExtents`` / ``fullYExtents``."""
    return xy[np.isfinite(xy).all(axis=1)]


def _values(
    axes: list[Any], i: int, *, value_axis: bool = False, include_zero: bool = True
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Point coordinates and error-bar end coordinates (index ``i``: 0 = the
    real x coordinate) across ``axes``, finite only. For the VALUE (logical Y)
    axis, ``value_axis``, analysis overlays count only when no data series is
    drawn on these axes (:mod:`quantized.calc.figure_overlay_scale`, the
    canvas' ``lib/overlayAutoscale.ts``, which rules Y scales only)."""
    pts: list[NDArray[np.float64]] = []
    ends: list[NDArray[np.float64]] = []
    over: list[NDArray[np.float64]] = []
    data_drawn = False
    for a in axes:
        caps = {id(cap) for c in a.containers if isinstance(c, ErrorbarContainer) for cap in c[1]}
        for line in a.lines:
            if line.get_transform() == a.transData:
                xy = np.asarray(line.get_xydata(), dtype=float)
                if id(line) in caps:
                    ends.append(xy[:, i])
                elif is_overlay(line):
                    over.append(_drawn(xy)[:, i])
                else:
                    pts.append(_drawn(xy)[:, i])
                    data_drawn = True
        # Bars drawn beside lines: each bar's VALUE-axis tip is data (a vertical bar's top,
        # a horizontal one's right end) -- never its zero baseline or its width, which the
        # screen does not range to either.
        for c in a.containers:
            if not isinstance(c, BarContainer):
                continue
            vertical = getattr(c, "orientation", "vertical") != "horizontal"
            if (i == 1) != vertical:
                continue
            tips = [
                r.get_y() + r.get_height() if vertical else r.get_x() + r.get_width()
                for r in c.patches
                if r.get_data_transform() == a.transData
            ]
            pts.append(np.asarray(tips, dtype=float))
            kind = getattr(c, XY_BARS_ATTR, None)
            if kind == "stack" or (kind == "zero" and (include_zero or zero_in_view(tips))):
                # An X-Y bar curve stands on zero: its foot is in view for a stack, for every bar
                # while the axis includes zero (its default), else only for bars whose values
                # spread (`zero_in_view`), as `lib/uplotBarReach.barReach`.
                pts.append(
                    np.asarray(
                        [r.get_y() if vertical else r.get_x() for r in c.patches
                         if r.get_data_transform() == a.transData],
                        dtype=float,
                    )
                )
            data_drawn = data_drawn or bool(tips)
        for c in a.collections:
            if isinstance(c, PathCollection):
                (over if is_overlay(c) else pts).append(
                    _drawn(np.asarray(c.get_offsets(), dtype=float).reshape(-1, 2))[:, i]
                )
                data_drawn = data_drawn or not is_overlay(c)
            elif isinstance(c, LineCollection) and c.get_transform() == a.transData:
                # Data-space segments only (error-bar ends). A rug tick lives in axes-fraction
                # coordinates on one side (0..length): not data, and must not range the axis.
                for seg in c.get_segments():
                    ends.append(np.asarray(seg, dtype=float).reshape(-1, 2)[:, i])

    for a in axes:
        for patch in getattr(a, "patches", ()):
            if getattr(patch, BAND_ATTR, False):  # a shaded error band ranges like error bars
                ends.append(np.asarray(patch.get_path().vertices, dtype=float)[:, i])

    def cat(parts: list[NDArray[np.float64]]) -> NDArray[np.float64]:
        v = np.concatenate(parts) if parts else np.empty(0)
        return np.asarray(v[np.isfinite(v)], dtype=float)

    # An overlay alone on its axes still ranges them, as on the canvas.
    return cat(pts if data_drawn and value_axis else pts + over), cat(ends)


_OURS = "_qz_autoscaled"
_HIDDEN = "_qz_log_hidden"
_XS = "_qz_x_before_mask"
#: Marks the patch of a shaded error band (``figure_errorbars``).
BAND_ATTR = "_qz_error_band"


def _remember(ax: Any, axis: str, lim: Any) -> None:
    """Note the limits this module just set on ``ax`` (and so on every axes sharing ``axis``:
    setting a limit turns autoscale off on all of them), so a later panel of the group can tell
    them from limits the user typed."""
    for a in _axes_of(ax, axis):
        getattr(a, "__dict__", {}).setdefault(_OURS, {})[axis] = tuple(float(v) for v in lim)


def _still_ours(ax: Any, axis: str, lim: Any) -> bool:
    """Are ``ax``'s limits still exactly what :func:`shared_autoscale` last set (not typed since)?
    A group's panels are drawn one after another; the first one's autoscale switches autoscale off
    for all, and without this the later panels' data would never widen the shared range."""
    now = tuple(float(v) for v in lim)
    return any(getattr(a, _OURS, {}).get(axis) == now for a in _axes_of(ax, axis))


def scan_of(ax: Any, axis: str) -> bool:
    """Does the canvas range ``ax``'s logical ``axis`` by the full scan of its x? Read BEFORE
    :func:`mask_nonpositive`, which blanks values <= 0 on a log axis: the canvas sees those as
    finite, so a masked row must not read as a blank x or a blank end row."""
    logical, (real, phys, turned) = axis, _real(ax, axis)
    x_axes = _axes_of(real, phys) if logical == "x" else _axes_of(real, "y" if turned else "x")
    return _x_scanned(x_axes, turned)


def shared_autoscale(
    ax: Any, axis: str, scale: str, include_zero: bool = True, scanned: bool | None = None
) -> None:
    """Apply the screen's autoscale rule to ``ax``'s ``axis`` (module doc).
    Call after every series and error bar is drawn and before typed limits;
    an axis whose limits are already set (a break panel's x) is left alone. ``include_zero``
    (``AxisFormat.includeZero``, default on): a plain bar curve brings zero into the range.
    ``scanned`` is :func:`scan_of` read before a log axis' values <= 0 were blanked."""
    logical, (ax, axis, turned) = axis, _real(ax, axis)  # `axis` is now the physical one
    get_lim = ax.get_xlim if axis == "x" else ax.get_ylim
    if not (ax.get_autoscalex_on() if axis == "x" else ax.get_autoscaley_on()) and not _still_ours(
        ax, axis, get_lim()
    ):
        return
    axes = _axes_of(ax, axis)
    if any(not (a.lines or a.collections or _xy_bars(a)) for a in axes):
        return  # a shared panel not drawn yet: its own call (the last) rules all
    pts, ends = _values(
        axes, 0 if axis == "x" else 1, value_axis=logical == "y", include_zero=include_zero
    )
    set_lim = ax.set_xlim if axis == "x" else ax.set_ylim
    if scale in ("log", "reciprocal"):
        pts = pts[pts > 0]
        if not pts.size:
            return
        floor = float(pts.min()) / 100
        ends = ends[ends > floor]
        both = np.concatenate([pts, ends])
        d_lo, d_hi = float(both.min()), float(both.max())
        x_axes = axes if logical == "x" else _axes_of(ax, "y" if turned else "x")
        if scanned is None:
            scanned = _x_scanned(x_axes, turned)
        # A scanned x (not ascending, a blank end row) takes the canvas' full-scan view on a log
        # axis too: 10 % each side as a ratio (`padXDomain` / `fullYExtents`), not `rangeLog`'s
        # decades.
        ratio = (d_lo / 1.1, d_hi * 1.1)
        if scale == "log":
            lim = ratio if scanned and d_lo < d_hi else log_auto_range(d_lo, d_hi)
            lim = pad_for_bubbles(axes, ax, axis, *lim, log=True)  # size-by bubbles and markers fit
        else:  # reciprocal: an ascending x is exactly the data, as uPlot; y and a scanned x pad
            lim = (d_lo, d_hi) if logical == "x" and not scanned and d_lo < d_hi else ratio
            lim = pad_for_bubbles(axes, ax, axis, *lim, reciprocal=True)  # marker room in 1/x
        set_lim(*lim)
        _remember(ax, axis, get_lim())
    elif scale == "linear":
        both = np.concatenate([pts, ends])
        if not both.size:
            return
        lo, hi = get_lim()
        flip = lo > hi
        d_lo, d_hi = float(both.min()), float(both.max())
        x_axes = axes if logical == "x" else _axes_of(ax, "y" if turned else "x")
        if _x_scanned(x_axes, turned):
            new_lo, new_hi = _scan_range(d_lo, d_hi, logical)
        elif logical == "x":
            new_lo, new_hi = flat_auto_range(d_lo, d_hi) or (d_lo, d_hi)
        else:
            new_lo, new_hi = range_num(d_lo, d_hi)
        if new_hi > new_lo:
            new_lo, new_hi = pad_for_bubbles(axes, ax, axis, new_lo, new_hi)  # bubbles, markers fit
            set_lim(*((new_hi, new_lo) if flip else (new_lo, new_hi)))
            _remember(ax, axis, get_lim())
