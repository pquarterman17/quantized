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

__all__ = ["PEAK_SPECS", "attach_peak_range_notes", "peak_note", "peak_notes_from_names"]

CENTRE = "peak-centre-outside-range"
WIDTH = "peak-wider-than-range"
_TAIL = (
    "The data do not contain this peak, so these parameters describe an extrapolated tail, "
    "not a measured peak."
)
_FWHM_PER_SIGMA = 2.0 * math.sqrt(2.0 * math.log(2.0))  # 2.3548
_FWHM_PER_W = math.sqrt(math.log(4.0))  # 1.1774: an Origin "w" of 2 sigma (Gauss, Composite)
# Registry peak models whose centre (and full width) can be judged:
# model -> (centre parameter, {width parameter: factor to the FWHM}). Checked against each
# model's own definition in calc/fit_models*.py and fit_models_origin_peak*.py, never by name:
#   Gaussian sigma; Lorentzian gamma = HWHM (2 gamma); Pseudo-Voigt w is a sigma (FWHM =
#   2.3548 w, see _pseudo_voigt); Origin Gauss / Composite w = 2 sigma; GaussAmp w = sigma;
#   Lorentz / PsdVoigt1 / PsdVoigt2 / Voigt / Gaussian (Origin) widths are FWHMs (Voigt is
#   judged on the larger of wG, wL, which can only under-flag).
# Not listed (skewed, or a width that is not a plain FWHM): the centre is not judged either
# except for the symmetric / max-at-xc ones below, which have no width entry. Steps, sigmoids,
# waves and growth curves are not peaks and are never judged.
PEAK_SPECS: dict[str, tuple[str, dict[str, float]]] = {
    "Gaussian": ("\u03bc", {"\u03c3": _FWHM_PER_SIGMA}),
    "Lorentzian": ("x\u2080", {"\u03b3": 2.0}),
    "Pseudo-Voigt": ("x\u2080", {"w": _FWHM_PER_SIGMA}),
    "Gauss": ("xc", {"w": _FWHM_PER_W}),
    "Composite": ("xc", {"w": _FWHM_PER_W}),
    "GaussAmp": ("xc", {"w": _FWHM_PER_SIGMA}),
    "Lorentz": ("xc", {"w": 1.0}),
    "Gaussian (Origin)": ("xc", {"w": 1.0}),
    "Voigt": ("xc", {"wG": 1.0, "wL": 1.0}),
    "PsdVoigt1": ("xc", {"w": 1.0}),
    "PsdVoigt2": ("xc", {"wG": 1.0, "wL": 1.0}),
    "PearsonVII": ("xc", {}),
    "AsymmetricGaussian": ("xc", {}),
}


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
    names: Sequence[str], params: Sequence[float], lo: float, hi: float, *,
    model: str | None = None, peak: str | None = None,
) -> list[dict[str, Any]]:
    """Notes for a single-peak registry model (empty for a model that is not a judged peak)."""
    spec = PEAK_SPECS.get(model) if model else None
    if spec is None or len(params) != len(names) or spec[0] not in names:
        return []
    widths = [(i, abs(float(params[i])) * spec[1][n]) for i, n in enumerate(names) if n in spec[1]]
    wide = max(widths, key=lambda t: t[1]) if widths else None
    return peak_note(
        float(params[list(names).index(spec[0])]), wide[1] if wide else None, lo, hi, peak=peak,
        centre_param=spec[0], width_param=names[wide[0]] if wide else "width",
    )


def attach_peak_range_notes(model: str, result: dict[str, Any], x: ArrayLike) -> dict[str, Any]:
    """``result`` with ``peakRangeNotes`` set (only when there is something to say)."""
    spec = FIT_MODELS.get(model)
    xs = np.asarray(x, dtype=float)
    xs = xs[np.isfinite(xs)]
    if spec is None or xs.size < 2:
        return result
    notes = peak_notes_from_names(
        list(spec["paramNames"]), [float(v) for v in result.get("params", [])],
        float(xs.min()), float(xs.max()), model=model,
    )
    if notes:
        result["peakRangeNotes"] = notes
    return result
