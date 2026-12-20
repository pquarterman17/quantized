"""Per-path adapters for the peak-range note (``calc.fit_peak_range``).

Each fit path reports its peaks in its own shape; these helpers turn that shape into the same
``peakRangeNotes`` list and judge every peak against THAT fit's x range (a window fit: its
window; a global fit: each dataset's own range). Nothing here touches ``exitFlag``,
``warnings`` or a parameter: the notes are additive.

Not judged, by design: custom equations (no named centre), models outside
``fit_peak_range.PEAK_SPECS`` (steps, sigmoids, waves, skewed peaks) and any fit that did not
produce finite parameters.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from .fit_models import FIT_MODELS
from .fit_peak_range import peak_note, peak_notes_from_names

__all__ = [
    "data_range",
    "dataset_notes",
    "global_peak_notes",
    "model_fit_notes",
    "multi_peak_notes",
    "single_peak_notes",
]


def data_range(
    x: ArrayLike, lo: float | None = None, hi: float | None = None
) -> tuple[float, float] | None:
    """The finite x extent of the points inside ``lo``..``hi`` (``None`` when fewer than two)."""
    xs = np.asarray(x, dtype=float).ravel()
    xs = xs[np.isfinite(xs)]
    if lo is not None:
        xs = xs[xs >= lo]
    if hi is not None:
        xs = xs[xs <= hi]
    return (float(xs.min()), float(xs.max())) if xs.size >= 2 else None


def single_peak_notes(
    result: Mapping[str, Any], x: ArrayLike, x_lo: float, x_hi: float
) -> list[dict[str, Any]]:
    """Notes for ``fit_single_peak``: the peak against the points of its fitted window."""
    rng = data_range(x, min(x_lo, x_hi), max(x_lo, x_hi))
    if rng is None or not result.get("success"):
        return []
    return peak_note(
        float(result["center"]),
        _num(result.get("fwhm")),
        *rng,
        centre_param="center",
        width_param="fwhm",
    )


def multi_peak_notes(result: Mapping[str, Any], x: ArrayLike) -> list[dict[str, Any]]:
    """Notes for ``fit_multi_peak``: each peak ("1", "2", ...) against the fitted data range."""
    rng = data_range(x)
    out: list[dict[str, Any]] = []
    if rng is None:
        return out
    for i, p in enumerate(result.get("peaks", [])):
        c = _num(p.get("center"))
        if c is not None:
            out += peak_note(
                c,
                _num(p.get("fwhm")),
                *rng,
                peak=str(i + 1),
                centre_param="center",
                width_param="fwhm",
            )
    return out


def model_fit_notes(result: Mapping[str, Any]) -> list[dict[str, Any]]:
    """Notes for ``fit_peak_model``: each derived peak (by id) against the fitted ``x_range``."""
    xr = result.get("x_range")
    if not xr or len(xr) != 2:
        return []
    out: list[dict[str, Any]] = []
    for p in result.get("peaks", []):
        c = _num(p.get("center"))
        if c is not None:
            out += peak_note(
                c,
                _num(p.get("fwhm")),
                float(xr[0]),
                float(xr[1]),
                peak=str(p.get("id")),
                centre_param="center",
                width_param="fwhm",
            )
    return out


def dataset_notes(
    model: str | None,
    names: Sequence[str],
    params: Sequence[float] | None,
    x: ArrayLike,
) -> list[dict[str, Any]]:
    """Notes for one dataset's fitted parameters of a registry model against its own x range."""
    rng = data_range(x)
    if not model or model not in FIT_MODELS or params is None or rng is None:
        return []
    own = list(FIT_MODELS[model]["paramNames"])
    if len(params) != len(names):
        return []
    by_name = {n: math.nan if v is None else float(v) for n, v in zip(names, params, strict=True)}
    if any(n not in by_name for n in own):
        return []
    return peak_notes_from_names(own, [by_name[n] for n in own], *rng, model=model)


def global_peak_notes(
    models: Sequence[str | None],
    names: Sequence[str],
    rows: Sequence[Sequence[float] | None],
    series: Sequence[tuple[Sequence[float], Sequence[float]]],
) -> list[dict[str, Any]]:
    """One flat list for a global fit: each dataset judged on its OWN resolved parameters (shared
    or local) and its OWN x range; every note carries ``dataset`` (0-based) and says which."""
    out: list[dict[str, Any]] = []
    for i, ((x, _y), model, row) in enumerate(zip(series, models, rows, strict=False)):
        for n in dataset_notes(model, names, row, x):
            out.append({**n, "dataset": i, "text": f"Dataset {i + 1}: {n['text']}"})
    return out


def _num(v: Any) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None
