"""Colour-bar ticks for a log colour scale (the export leg of
``mapColorbar.colorbarTicks``). Pure; split out of ``figure_map`` for its
500-line ceiling."""

from __future__ import annotations

import math

__all__ = ["log_decade_ticks"]


def _range_label(v: float) -> str:
    """A colour-range end as the canvas prints it (``mapColorbar.fmt``)."""
    if v != 0 and (abs(v) < 1e-3 or abs(v) >= 1e5):
        mant, _, exp = f"{v:.2e}".partition("e")
        return f"{mant}e{exp[0]}{exp[1:].lstrip('0') or '0'}"
    return format(float(f"{v:.4g}"), "g")


def log_decade_ticks(lo: float, hi: float) -> list[tuple[float, str]]:
    """Colour-bar ticks for a log10 range ``[lo, hi]`` (exponents): every
    decade inside, thinned evenly to at most six, each labelled with its
    VALUE -- ``1e{k}`` from ``|k| >= 3``, plain digits nearer 1. A range that
    holds no whole decade (a map whose cells all sit within one decade, e.g.
    small-angle detector counts) is labelled at its two ends instead, as the
    canvas does, so the bar is never left without a number. The canvas leg is
    ``mapColorbar.colorbarTicks``; both read
    ``tests/fixtures/wire/map_log_colorbar.json``."""
    k0 = math.ceil(lo)
    n = math.floor(hi) - k0 + 1
    if n <= 0:
        if not (math.isfinite(lo) and math.isfinite(hi) and hi > lo):
            return []
        return [(lo, _range_label(10.0**lo)), (hi, _range_label(10.0**hi))]
    step = max(1, math.ceil(n / 6))
    ks = [k0 + i * step for i in range(math.ceil(n / step))]
    return [(k, f"1e{k}" if abs(k) >= 3 else f"{10.0**k:g}") for k in ks]
