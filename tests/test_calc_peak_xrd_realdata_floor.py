"""Real scans where the generic thresholds lost strong, real peaks (S5 sweep).

Each anchor is a peak the search must list: a 1.6e5-count line with 2 samples above
half height on a 1.3-count background (``test_scan``) with its thickness fringes,
a 0.008 deg line measured at 0.0004 deg steps, and the 1e7-count YIG peak of a
7-decade scan whose noise sits below 1e-6 of its maximum.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.io.registry import import_auto

pytestmark = pytest.mark.realdata


def _xy(corpus_dir, rel):
    path = corpus_dir / rel
    if not path.is_file():
        pytest.skip(f"{rel} not in the corpus")
    d = import_auto(path)
    y = np.asarray(d.values, float)
    return np.asarray(d.time, float), (y[:, 0] if y.ndim == 2 else y)


def _has(peaks, c, tol=0.06):
    return any(abs(p["center"] - c) <= tol for p in peaks)


@pytest.mark.parametrize("name", ["test_scan_panalytical.xrdml", "xrdtools_2theta-omega_point.xrdml"])
def test_the_strong_sharp_line_and_its_fringes_are_listed(corpus_dir, name):
    x, y = _xy(corpus_dir, f"panalytical/xrd/{name}")
    peaks, _, rej = find_xrd_peaks(x, y)
    for c in (22.51, 19.47, 21.05, 24.13, 25.71):
        assert _has(peaks, c), (c, [p["center"] for p in peaks])
    # nothing at 5-30 sigma may leave silently: what is not listed says why
    assert all(r["reason"] for r in rej)


def test_a_line_narrower_than_the_old_width_floor_is_listed(corpus_dir):
    x, y = _xy(corpus_dir, "panalytical/xrd/xrayutilities_omega2theta_proportional_v2.2.xrdml")
    peaks, _, _ = find_xrd_peaks(x, y)
    assert peaks, "a 0.008 deg line at 0.0004 deg steps"
    assert min(p["fwhm"] for p in peaks) < 0.01


def test_the_seven_decade_scan_lists_its_strongest_peak(corpus_dir):
    x, y = _xy(corpus_dir, "rigaku/xrd/YIG_Py_S3.raw")
    peaks, _, _ = find_xrd_peaks(x, y)
    top = max(peaks, key=lambda p: p["height"])
    assert top["height"] > 5e6 and abs(top["center"] - 69.17) < 0.05
