"""Say so when a peak fit's peak is not where the data are.

Pure calc layer. A least-squares fit can converge on data it does not
describe: a Gaussian fitted to a straight line settles on a centre far outside
the x range (centre 343 for data spanning 0 to 10, R² near 1 because the tail of
a huge, wide Gaussian looks like a line). The numbers are an extrapolation, not a
measurement. (Fitting a tail whose centre is just outside the range can be
legitimate: this is a NOTE, never a failure.)

The fit itself is untouched: ``exitFlag``, ``warnings`` and the parameters stay
exactly as the optimiser left them. The note is its own machine-readable field,
``peakRangeNotes``: a list of ``{code, peak, param, value, lo, hi, text}`` where
``code`` is ``"peak-centre-outside-range"`` or ``"peak-wider-than-range"``,
``peak`` labels which peak of a multi-peak fit (``None`` for a single peak), and
``text`` is the sentence the UI shows. :func:`peak_notes_from_names` reads a
registry model's centre / width parameters by name; :func:`peak_note` judges one
centre and full width, for the paths that report peaks directly.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from .fit_models import FIT_MODELS

__all__ = ["attach_peak_range_notes", "peak_note", "peak_notes_from_names"]

CENTRE = "peak-centre-outside-range"
WIDTH = "peak-wider-than-range"
_CENTRES = ("μ", "x₀", "xc")
# parameter name -> factor to a full width (sigma -> FWHM, half-width gamma -> 2 gamma)
_WIDTHS = {"σ": 2.3548200450309493, "γ": 2.0, "w": 1.0, "wG": 1.0, "wL": 1.0}
_TAIL = (
    "The data do not contain this peak, so these parameters describe an extrapolated tail, "
    "not a measured peak."
)


def _g(v: float) -> str:
    return f"{v:.4g}"


def peak_note(
    centre: float, full_width: float | None, lo: float, hi: float, *, peak: str | None = None,
    centre_param: str = "centre", width_param: str = "width",
) -> list[dict[str, Any]]:
    """Notes for one peak against the fitted x range ``lo``..``hi`` (empty when fine)."""
    out: list[dict[str, Any]] = []
    if not (math.isfinite(lo) and math.isfinite(hi) and hi > lo):
        return out
    of = f" of peak {peak}" if peak else ""
    if math.isfinite(centre) and not lo <= centre <= hi:
        out.append({
            "code": CENTRE, "peak": peak, "param": centre_param, "value": float(centre),
            "lo": lo, "hi": hi,
            "text": f"The fitted peak centre ({_g(centre)}){of} is outside the fitted range "
                    f"({_g(lo)} to {_g(hi)}). {_TAIL}",
        })
    if full_width is not None and math.isfinite(full_width) and abs(full_width) > hi - lo:
        out.append({
            "code": WIDTH, "peak": peak, "param": width_param, "value": float(abs(full_width)),
            "lo": lo, "hi": hi,
            "text": f"The fitted peak width ({_g(abs(full_width))}, full width){of} is wider than "
                    f"the fitted range ({_g(hi - lo)}). The data cannot determine it, so the "
                    "peak parameters are not a measurement.",
        })
    return out


def peak_notes_from_names(
    names: Sequence[str], params: Sequence[float], lo: float, hi: float
) -> list[dict[str, Any]]:
    """Notes for a single-peak registry model whose centre / width parameters are named."""
    centres = [i for i, n in enumerate(names) if n in _CENTRES]
    if len(centres) != 1 or len(params) != len(names):
        return []
    widths = [(i, abs(float(params[i])) * _WIDTHS[n]) for i, n in enumerate(names) if n in _WIDTHS]
    wide = max(widths, key=lambda t: t[1]) if widths else None
    notes = peak_note(
        float(params[centres[0]]), wide[1] if wide else None, lo, hi,
        centre_param=names[centres[0]], width_param=names[wide[0]] if wide else "width",
    )
    return notes


def attach_peak_range_notes(model: str, result: dict[str, Any], x: ArrayLike) -> dict[str, Any]:
    """``result`` with ``peakRangeNotes`` set (only when there is something to say)."""
    spec = FIT_MODELS.get(model)
    xs = np.asarray(x, dtype=float)
    xs = xs[np.isfinite(xs)]
    if spec is None or xs.size < 2:
        return result
    notes = peak_notes_from_names(
        list(spec["paramNames"]), [float(v) for v in result.get("params", [])],
        float(xs.min()), float(xs.max()),
    )
    if notes:
        result["peakRangeNotes"] = notes
    return result
