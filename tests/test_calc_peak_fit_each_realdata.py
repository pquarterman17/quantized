"""Real-data regression for "Fit each" on the La2NiO4 XRD scan (23 detected peaks).

Before the bounded fit, one peak walked onto its neighbour (58.09 -> 57.70, on
top of the 57.68 peak), a 68.35/68.82 pair merged into one 0.87-wide peak and
one fit was dropped without a trace.  Windows follow ``lib/peakFitReview.ts``
(+-3 FWHM, cut at the midpoint to the neighbouring centre).
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.peak_fit import fit_single_peak
from quantized.calc.peaks import find_peaks_robust
from quantized.io.registry import import_auto

pytestmark = pytest.mark.realdata


def _windows(c: np.ndarray, w: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    lo, hi = c - 3 * w, c + 3 * w
    order = np.argsort(c)
    for k, i in enumerate(order):
        if k > 0:
            lo[i] = max(lo[i], (c[order[k - 1]] + c[i]) / 2)
        if k < len(order) - 1:
            hi[i] = min(hi[i], (c[i] + c[order[k + 1]]) / 2)
    return lo, hi


def test_fit_each_stays_in_window_and_keeps_every_peak(corpus_dir):
    path = corpus_dir / "panalytical" / "xrd" / "La2NiO4_1.xrdml"
    if not path.is_file():
        pytest.skip("La2NiO4_1.xrdml not in the corpus")
    d = import_auto(path)
    x = np.asarray(d.time, float)
    y = np.asarray(d.values, float)
    y = y[:, 0] if y.ndim == 2 else y
    peaks, _ = find_peaks_robust(x, y, strict_prominence=True)
    assert len(peaks) == 23
    c = np.array([p["center"] for p in peaks])
    w = np.array([p["fwhm"] for p in peaks])
    lo, hi = _windows(c, w)
    fits = [
        fit_single_peak(x, y, lo[i], hi[i], seed_center=c[i], seed_fwhm=w[i], bounded=True)
        for i in range(len(peaks))
    ]
    assert all(f["success"] for f in fits), "no peak may be dropped"
    fc = np.array([f["center"] for f in fits])
    assert all(lo[i] <= fc[i] <= hi[i] for i in range(len(fits)))
    assert np.all(np.diff(fc) > 0.1), "fits changed order or collapsed onto one position"
    # 58.09 is a weak shoulder on the 57.62 peak: it stays in its own window,
    # pinned to the edge, and says so (the UI turns that into a review flag).
    shoulder = int(np.argmin(np.abs(c - 58.09)))
    assert fits[shoulder]["center_at_bound"] and fc[shoulder] >= lo[shoulder]
    assert all(f["converged"] for f in fits)
    # The 68.35 / 68.82 pair stays two peaks, neither as wide as the old merged 0.87.
    pair = [f for f, cc in zip(fits, c, strict=True) if 68.0 < cc < 69.0]
    assert len(pair) == 2 and max(f["fwhm"] for f in pair) < 0.6
