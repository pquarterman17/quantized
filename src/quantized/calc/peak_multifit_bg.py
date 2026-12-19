r"""The background degree of a joint peak fit, chosen from the data. Pure calc layer.

WHY. A line (degree 1) cannot follow the falling low-angle background of La2NiO4: the fit then
uses a stray wide peak as background (v0.56.0, R^2 0.984 but a wrong peak) or, with the peaks held
in their windows, cannot converge at all. The user rarely knows the degree to ask for.

THE RULE. Each candidate degree is fitted (variable projection, ``peak_multifit_vp``, warm-started
from the previous degree's peaks) and scored ``ln(SS) + 0.049 * degree``: an extra degree must cut
the residual sum of squares by at least 5 % (``ln 1.05``) to be kept. This is an information
criterion whose per-parameter penalty is set by the fit's OWN misfit, not by the counting noise: on
real scans the residual is dominated by peak-shape misfit, so a noise-based AICc/BIC
(``N ln(SS/N) + k ln N``) kept buying degrees up to the limit (6 on La2NiO4, BT86 and nist), each
"worth" hundreds of times its penalty. On the six corpus scans tried the 5 % rule lands on 1-4:
La2NiO4 4, BT86 3, nist 3, Cu3Au 2, pynx 2 (``tests/test_calc_peak_multifit_vp.py``). A degree
the user typed is never overridden: this runs only when asked (``bg_auto``).
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.peak_ka2 import Ka2Spec
from quantized.calc.peak_multifit_vp import vp_fit
from quantized.heavy_import import heavy_imports

__all__ = ["MAX_AUTO_DEGREE", "MIN_GAIN", "choose_degree"]

MAX_AUTO_DEGREE = 6
#: An extra background degree must reduce the residual sum of squares by at least this factor.
MIN_GAIN = 1.05
_PENALTY = math.log(MIN_GAIN)
_CANDIDATE_NFEV = 60
#: Longest one candidate may take: a degree too low to follow the data converges slowly and
#: loses on cost anyway, so its unfinished fit is scored as it stands.
_CANDIDATE_S = 0.35

Build = Callable[
    [int], tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]
]


def choose_degree(
    shape: Any,
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    wt: NDArray[np.float64] | None,
    *,
    n_peaks: int,
    n_per_peak: int,
    build: Build,
    ka2: Ka2Spec | None,
    deadline_s: float | None,
    start: int = 1,
) -> tuple[int, list[tuple[int, float]]]:
    """``(degree, [(degree, sum of squares), ...])``. ``build(d)`` returns
    ``(p_free0, emap, lo, hi)`` for degree ``d``. Degrees run up from ``start``, stopping once two
    in a row fail the gain test against the best so far (or the budget is gone)."""
    t_end = None if deadline_s is None else time.monotonic() + deadline_s
    table: list[tuple[int, float]] = []
    prev: NDArray[np.float64] | None = None
    best_score, best_deg, misses = math.inf, start, 0
    for d in range(start, MAX_AUTO_DEGREE + 1):
        if table and t_end is not None and time.monotonic() >= t_end:
            break
        p0, emap, lo, hi = build(d)
        n_bg = d + 1
        if (
            prev is not None
        ):  # warm start: the previous degree's peaks (the background entries are linear)
            n_pk = prev.size - d  # the previous degree had d background coefficients
            p0 = np.concatenate([prev[:n_pk], p0[n_pk:]])
        left = (
            _CANDIDATE_S
            if t_end is None
            else min(_CANDIDATE_S, max(t_end - time.monotonic(), 0.05))
        )
        pf, ss, _ok = vp_fit(
            shape,
            x,
            y,
            wt,
            n_peaks=n_peaks,
            n_per_peak=n_per_peak,
            n_bg=n_bg,
            emap=emap,
            p_free0=p0,
            lo=lo,
            hi=hi,
            ka2=ka2,
            deadline_s=left,
            max_nfev=_CANDIDATE_NFEV,
        )
        table.append((d, ss))
        prev = pf
        score = math.log(max(ss, 1e-300)) + _PENALTY * d
        if score < best_score:
            best_score, best_deg, misses = score, d, 0
        else:
            misses += 1
            if misses >= 2:
                break
    return best_deg, table


def auto_degree(
    xv: NDArray[np.float64],
    yv: NDArray[np.float64],
    wt: NDArray[np.float64] | None,
    peaks: list[dict[str, Any]],
    *,
    model: str,
    link_mode: str,
    constrain: bool,
    ka2: Ka2Spec | None,
    deadline_s: float | None,
) -> int:
    """The degree :func:`choose_degree` picks for this fit's own seeds, model, links and bounds."""
    with heavy_imports("quantized.calc.peak_multifit", "quantized.calc.peak_multifit_polish"):
        from quantized.calc.peak_multifit import _build_composite_model, _shape, build_linked_packer
        from quantized.calc.peak_multifit_polish import free_bounds, linear_map

    n_peaks = len(peaks)
    seed_fwhm = np.array([float(pk["fwhm"]) for pk in peaks])
    x_span = float(np.max(xv) - np.min(xv))

    def build(
        d: int,
    ) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
        p0, npp, ci, centres = _build_composite_model(xv, yv, peaks, model, d, faithful=False)
        pf, expand, _ = build_linked_packer(p0, n_peaks, npp, link_mode, ci)
        window = None
        if constrain and n_peaks > 1:
            window = np.array(
                [max(3.0 * abs(p0[k * npp + 2]), x_span * 0.02) for k in range(n_peaks)]
            )
        emap = linear_map(expand, pf.size)
        lo, hi = free_bounds(emap, n_peaks, npp, xv, centres, window, seed_fwhm)
        return pf, emap, lo, hi

    npp = 4 if model == "Pseudo-Voigt" else 3

    def shape(
        x: NDArray[np.float64], h: float, c: float, w: float, e: float
    ) -> NDArray[np.float64]:
        return _shape(model, x, h, c, w, e)

    return choose_degree(
        shape,
        xv,
        yv,
        wt,
        n_peaks=n_peaks,
        n_per_peak=npp,
        build=build,
        ka2=ka2,
        deadline_s=deadline_s,
    )[0]
