"""An offset and a factor per curve, in X and in Y -- the export half of Origin's Offset tab.

Pure calc layer. Curve ``i`` is drawn at ``x * x_factor + x_offset`` and
``y * y_factor + y_offset``; ``dataset`` on the wire keeps the true values. The
entries arrive RESOLVED by the client (``frontend/src/lib/curveOffsets.ts``):
on a log axis the user's offset is a number of decades, so the client has
already folded it into the factor (``f * 10**decades``) and sent a shift of
zero. Both renderers therefore apply one affine map and never need to know the
axis scale.

* Y: the values of the curve are mapped; its Y error spans scale by ``|y_factor|``
  (a negative factor flips the curve, so its plus and minus halves change places).
* X: every series shares one x array, so a per-curve X is laid out the way the
  canvas lays it out (``calc.plot_waterfall_x``): one x block per curve holding
  ``x * f + o``. Its X error spans scale by ``|x_factor|`` the same way.

A missing, non-finite or (for a factor) zero entry is the identity, so an export
degrades and never 500s on a malformed hint; an absent list or an all-identity
list passes everything through unchanged (the same objects), and a figure whose
curves carry no offset renders byte-identically to before the field existed.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from .plot_waterfall_x import apply_waterfall_x_offsets

__all__ = ["apply_curve_offsets", "resolve_curve_offsets"]

Spans = Sequence[Mapping[str, Any] | None] | None
Styles = list[dict[str, Any] | None] | None
# (x_factor, x_offset, y_factor, y_offset) of one curve
Resolved = tuple[float, float, float, float]


def _num(entry: Mapping[str, Any], key: str, default: float, *, nonzero: bool = False) -> float:
    v = entry.get(key)
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return default
    f = float(v)
    if not math.isfinite(f) or (nonzero and f == 0.0):
        return default
    return f


def resolve_curve_offsets(
    offsets: Sequence[Mapping[str, Any] | None] | None, n: int
) -> list[Resolved] | None:
    """One ``(x_factor, x_offset, y_factor, y_offset)`` per series, or ``None`` when
    every curve is the identity."""
    if not offsets:
        return None
    out: list[Resolved] = []
    for i in range(n):
        e = offsets[i] if i < len(offsets) else None
        e = e if isinstance(e, Mapping) else {}
        out.append((
            _num(e, "x_factor", 1.0, nonzero=True), _num(e, "x_offset", 0.0),
            _num(e, "y_factor", 1.0, nonzero=True), _num(e, "y_offset", 0.0),
        ))
    return out if any(r != (1.0, 0.0, 1.0, 0.0) for r in out) else None


def _scale_half(half: Any, factor: float) -> Any:
    """One error half (``{"plus": [...], "minus": [...]}``) scaled by ``|factor|``; a negative
    factor swaps the two (a flipped curve). Anything that is not a plain list passes through."""
    if not isinstance(half, Mapping) or factor == 1.0:
        return half
    m = abs(factor)

    def mags(raw: Any) -> Any:
        if not isinstance(raw, (list, tuple)):
            return raw
        return [v * m if isinstance(v, (int, float)) and math.isfinite(v) else v for v in raw]

    swap = {"plus": "minus", "minus": "plus"} if factor < 0 else {}
    return {
        swap.get(k, k): mags(v) if k in ("plus", "minus") else v for k, v in half.items()
    }


def _scale_spans(spans: Spans, resolved: list[Resolved]) -> Spans:
    if not spans:
        return spans
    out: list[Mapping[str, Any] | None] = []
    for i, span in enumerate(spans):
        if not isinstance(span, Mapping) or i >= len(resolved):
            out.append(span)
            continue
        xf, _xo, yf, _yo = resolved[i]
        scaled = dict(span)
        for axis, f in (("x", xf), ("y", yf)):
            if axis in span:
                scaled[axis] = _scale_half(span[axis], f)
        out.append(scaled)
    return out


def apply_curve_offsets(
    x: NDArray[np.float64],
    series: Sequence[tuple[str, Any]],
    styles: Styles,
    spans: Spans,
    offsets: Sequence[Mapping[str, Any] | None] | None,
    *,
    x_blocks: bool = True,
) -> tuple[NDArray[np.float64], list[tuple[str, Any]], Styles, Spans]:
    """Map each series by its own offsets and factors (see the module doc).

    ``x_blocks`` is False when the request already carries a waterfall X step (the
    client never sends both): the X half is then left alone. The inputs come back
    unchanged when no curve is offset."""
    resolved = resolve_curve_offsets(offsets, len(series))
    if resolved is None:
        return x, list(series), styles, spans
    out_series: list[tuple[str, Any]] = []
    for (label, values), (_xf, _xo, yf, yo) in zip(series, resolved, strict=False):
        arr = np.asarray(values, dtype=float)
        if yf != 1.0 or yo != 0.0:
            arr = np.asarray(arr * yf + yo, dtype=float)
        out_series.append((label, arr))
    out_series.extend(series[len(out_series):])
    out_spans = _scale_spans(spans, resolved)
    if not x_blocks or all(r[0] == 1.0 and r[1] == 0.0 for r in resolved):
        return x, out_series, styles, out_spans
    return apply_waterfall_x_offsets(
        x, out_series, styles, out_spans, [r[1] for r in resolved], [r[0] for r in resolved]
    )
