"""Export side of ``SeriesStyle.bars`` (an Origin column / bar graph drawn
as bars from zero at each X — frontend ``lib/uplotBars.ts``).

The bar width follows the screen's rule: 60% of the smallest gap between
neighbouring X values (a lone point gets a width of 1 in data units). Every
other series keeps the ordinary ``ax.plot`` line.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.figure_bar_kinds import (
    SLOT_ATTR,
    XY_BARS_ATTR,
    bar_slot,
    percent_on,
    percent_shares,
    side_by_side,
    side_geometry,
)
from quantized.calc.figure_bar_look import apply_look, bar_fraction, read_look
from quantized.calc.figure_bar_values import VALUES_ATTR, read_bar_value, values_of
from quantized.calc.figure_hist import resolve_hist
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["BAR_FRACTION", "draw_series", "floating_series", "mark_isolated", "stacked_series"]

BAR_FRACTION = 0.6


def _bar_width(xv: NDArray[np.float64], share: float = BAR_FRACTION) -> float:
    finite = np.unique(xv[np.isfinite(xv)])
    gaps = np.diff(finite)
    return float(gaps.min()) * share if gaps.size else 1.0


def floating_series(
    series: Sequence[tuple[str, Any]],
    series_styles: Sequence[Mapping[str, Any] | None] | None,
) -> Sequence[Mapping[str, Any] | None] | None:
    """Resolve ``float`` (frontend ``lib/uplotStack.floatLowColumn``): a bar
    series flagged ``"high"`` that directly follows one flagged ``"low"`` draws
    its bars from the low series' value to its own (Origin's floating column).
    The high style gains ``stack_base`` (the low values: where a bar starts)
    and the low style is marked ``float_low`` and given ``bars`` so it draws
    nothing of its own. An unpaired flag is left as an ordinary series."""
    if not series_styles or not any(s and s.get("float") for s in series_styles):
        return series_styles
    styles: list[Mapping[str, Any] | None] = list(series_styles)
    for i in range(1, min(len(series), len(styles))):
        hi, lo = styles[i], styles[i - 1]
        if not (hi and lo and hi.get("float") == "high" and lo.get("float") == "low"):
            continue
        if not hi.get("bars"):
            continue
        low = np.asarray(series[i - 1][1], dtype=float)
        if low.shape != np.asarray(series[i][1], dtype=float).shape:
            raise ValueError("A floating column's two series must have one value per X row.")
        styles[i] = {**hi, "stack_base": low}
        styles[i - 1] = {**lo, "bars": lo.get("bars") or True, "float_low": True}
    return styles


def signed_stack(spec: Mapping[str, Any]) -> bool:
    """A BAR stack that keeps its negatives apart from its positives (``stack_signed``, frontend
    ``uplotStack.stackSignedOf``): positives climb from zero up, negatives from zero down, each on
    its own running total. Pinned by ``tests/fixtures/wire/bar_signed_stack.json``."""
    return bool(spec.get("bars")) and spec.get("stack_signed") is True


def stacked_series(
    xv: NDArray[np.float64],
    series: Sequence[tuple[str, Any]],
    series_styles: Sequence[Mapping[str, Any] | None] | None,
    *,
    percent_ok: bool = True,
) -> tuple[Sequence[tuple[str, Any]], Sequence[Mapping[str, Any] | None] | None]:
    """Resolve ``stack`` (frontend ``lib/uplotStack.ts``): a stacked series sits
    on the running total of the stacked series before it (a missing value adds
    nothing). Its y becomes the NEW total (so the line, the error bars and the
    autoscale follow it) and its style gains ``stack_base`` (the total below),
    where a bar starts and a fill-under begins. Without ``stack`` the inputs
    come back untouched. A floating column (:func:`floating_series`) is
    resolved first. ``stack_percent`` (``figure_bar_kinds``) turns the stack into shares of its
    sum, 0 to 100 (``stack_true`` keeps the true running total for the total labels);
    ``percent_ok`` False (a log axis) draws it plain and says so. A bar series flagged
    ``stack_signed`` (:func:`signed_stack`) sits on the total of its own side of zero,
    not on the net total."""
    series_styles = resolve_hist(series, floating_series(series, series_styles))
    series_styles = side_by_side(series, series_styles)
    if not series_styles or not any(s and s.get("stack") for s in series_styles):
        return series, series_styles
    shares = None
    if percent_on(series_styles):
        if percent_ok:
            shares = percent_shares(series, series_styles, len(xv))
        else:
            note_figure_warning(
                "A 100 % stack needs a linear axis; this one is drawn as a plain stack "
                "in true values."
            )
    total = np.zeros(len(xv))
    pos = np.zeros(len(xv))  # a signed stack's two running totals (below), from zero up and down
    neg = np.zeros(len(xv))
    out: list[tuple[str, Any]] = []
    styles: list[Mapping[str, Any] | None] = []
    for i, (label, y) in enumerate(series):
        spec = series_styles[i] if i < len(series_styles) else None
        if not spec or not spec.get("stack"):
            out.append((label, y))
            styles.append(spec)
            continue
        yv = np.asarray(y, dtype=float)
        if yv.shape != total.shape:
            raise ValueError("A stacked series must have one value per X row.")
        if shares is not None:
            whole, valid = shares
            with np.errstate(divide="ignore", invalid="ignore"):
                top = np.where(valid, 100.0 * (total + yv) / whole, np.nan)
                low = np.where(valid, 100.0 * total / whole, np.nan)
            out.append((label, top))
            styles.append({**spec, "stack_base": low, "stack_true": total + yv, "stack_own": yv})
        elif signed_stack(spec):
            with np.errstate(invalid="ignore"):
                base = np.where(yv < 0, neg, pos)  # a negative value stands on the negatives
            out.append((label, base + yv))
            styles.append({**spec, "stack_base": base})
        else:
            out.append((label, total + yv))  # NaN where this series has no value
            styles.append({**spec, "stack_base": total.copy()})
        with np.errstate(invalid="ignore"):
            pos = pos + np.where(np.isfinite(yv) & (yv >= 0), yv, 0.0)
            neg = neg + np.where(np.isfinite(yv) & (yv < 0), yv, 0.0)
        total = total + np.where(np.isfinite(yv), yv, 0.0)
    return out, styles


def mark_isolated(ax: Any, line: Any, xv: NDArray[np.float64], yv: NDArray[np.float64]) -> None:
    """Dot the finite points a line cannot reach: both row-neighbours missing
    (a one-row file, an Inf/NaN-bracketed value, a lone reading between gaps).
    ``ax.plot`` draws nothing for them, so a markerless series lost them
    entirely; the screen marks them too (frontend ``isolatedPoints``). A series
    that already has markers is untouched, and the dots stay out of the legend."""
    if line.get_marker() not in ("None", "", None):
        return
    x, y = np.asarray(xv, dtype=float), np.asarray(yv, dtype=float)
    n = min(len(x), len(y))
    ok = np.isfinite(x[:n]) & np.isfinite(y[:n])
    prev = np.concatenate(([False], ok[:-1]))
    nxt = np.concatenate((ok[1:], [False]))
    lone = ok & ~prev & ~nxt
    if lone.any():
        ax.plot(
            x[:n][lone],
            y[:n][lone],
            linestyle="none",
            marker="o",
            markersize=4,
            color=line.get_color(),
            zorder=line.get_zorder(),
            label="_nolegend_",
        )


def draw_series(
    ax: Any,
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    label: str,
    kw: dict[str, Any],
    spec: Mapping[str, Any] | None,
) -> tuple[Any, Any]:
    """``(artist, colour)`` for one series: ``ax.bar`` when its style asks for
    bars, else the usual ``ax.plot`` line."""
    if spec and spec.get("float_low"):  # a floating column's low end: the high series' bar spans it
        (line,) = ax.plot(xv, yv, label=label, **{**kw, "linestyle": "none", "marker": "none"})
        return line, line.get_color()
    if spec and spec.get("bars"):
        base = spec.get("stack_base")  # stacked: yv is the new total; floating: the low values
        floor = np.zeros(len(xv)) if base is None else np.asarray(base, dtype=float)
        keep = np.isfinite(xv) & np.isfinite(yv) & np.isfinite(floor)
        valued = read_bar_value(spec)  # wave 52: the value written on each bar (figure_bar_values)
        look = read_look(spec)  # wave 50: fill, pattern, border, bar width (figure_bar_look)
        slot = bar_slot(xv)
        side = side_geometry(spec, slot or 1.0)  # side by side: narrower, off the X by its place
        width, shift = side or (_bar_width(xv, bar_fraction(spec, BAR_FRACTION)), 0.0)
        bars = ax.bar(
            xv[keep] + shift,
            (yv - floor)[keep],
            width=width,
            label=label,
            color=kw.get("color"),
            alpha=None if look else 0.7,
            bottom=floor[keep],
        )
        if valued:
            length = yv - floor  # a stacked bar's own segment, a floating bar's length, a share
            own = np.asarray(spec["stack_own"], dtype=float) if "stack_own" in spec else length
            share = length if "stack_true" in spec else None
            both = values_of(own[keep], None if share is None else share[keep], valued)
            setattr(bars, VALUES_ATTR, (valued, both))
        if slot is not None:
            setattr(bars, SLOT_ATTR, slot)  # figure_bar_kinds.bar_room
        if not spec.get("float_low") and spec.get("float") is None:  # not a floating column
            # Zero in an automatic range (figure_autoscale): a stack always, a plain bar if spread.
            setattr(bars, XY_BARS_ATTR, "stack" if base is not None else "zero")
        if look:
            line_pt = float(kw.get("linewidth", 1.5))
            apply_look(bars.patches, kw.get("color"), look, alpha=0.7, line_pt=line_pt)
        color = bars.patches[0].get_facecolor() if bars.patches else kw.get("color")
        return bars, color
    (line,) = ax.plot(xv, yv, label=label, **kw)
    mark_isolated(ax, line, xv, yv)
    return line, line.get_color()
