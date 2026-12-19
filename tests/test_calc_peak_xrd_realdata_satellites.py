"""Real scans where a satellite and a film peak could be told apart only by their profile.

Quartz: a Cu K-beta copy (0.3-0.5 % of the 26.6 deg line) was listed once the residual
search found it. YIG_Py_S3: two sharp film peaks sit near the K-beta / W L-alpha1 positions
of a 0.84 deg wide parent, which the position tolerance alone called satellites. The
gadolinium-garnet scan: a smooth rise to a detector plateau at the W L-alpha1 position of
the 41.2 deg line was labelled a satellite of it.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.peak_ka2 import Ka2Spec
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.xray_sources import ANODES
from quantized.io.registry import import_auto

pytestmark = pytest.mark.realdata


def _search(corpus_dir, rel):
    path = corpus_dir / rel
    if not path.is_file():
        pytest.skip(f"{rel} not in the corpus")
    d = import_auto(path)
    y = np.asarray(d.values, float)
    a = ANODES["Cu"]
    return find_xrd_peaks(
        np.asarray(d.time, float), y[:, 0] if y.ndim == 2 else y,
        ka2=Ka2Spec.make(a.ka1, a.ka2, a.ratio),
    )


def _has(peaks, c, tol=0.06):
    return any(abs(p["center"] - c) <= tol for p in peaks)


def test_the_quartz_k_beta_copy_found_in_the_residual_is_not_listed(corpus_dir):
    peaks, _, rej = _search(corpus_dir, "panalytical/xrd/pynxtools_gonio_pixcel1d.xrdml")
    assert not _has(peaks, 23.905, 0.08) and not _has(peaks, 23.938, 0.08)
    kb = [r for r in rej if r["kind"] == "satellite" and abs(r["center"] - 23.92) < 0.08]
    assert kb and all("Kβ" in r["reason"] for r in kb)
    assert _has(peaks, 26.617) and _has(peaks, 30.359)  # the broad faint line stays listed


def test_sharp_film_peaks_beside_a_broad_parent_are_not_satellites(corpus_dir):
    peaks, _, rej = _search(corpus_dir, "rigaku/xrd/YIG_Py_S3.raw")
    assert len(peaks) == 7 and _has(peaks, 35.491) and _has(peaks, 37.477)
    assert not any(r["kind"] == "satellite" and 35.0 < r["center"] < 38.0 for r in rej)


def test_a_flank_bend_on_a_detector_plateau_is_not_called_a_satellite(corpus_dir):
    _, _, rej = _search(corpus_dir, "rigaku/xrd/s18_ggg_pt_yig.raw")
    bend = [r for r in rej if abs(r["center"] - 39.474) < 0.01]
    assert len(bend) == 1 and bend[0]["kind"] == "dropped"
    assert "bend in a flank" in bend[0]["reason"]
