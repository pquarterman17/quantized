"""A noisier END of a scan: the one global noise sigma is wrong there (S18).

``estimate_noise`` is one number for the whole scan, taken where most samples are. An
infrared absorbance spectrum whose detector loses light at the low-wavenumber end is ten
times noisier over its last 100 cm^-1 than in the bulk, and every noise maximum there then
scores SNR 44 to 300 against the bulk's sigma and is listed as a peak.

The rule is deliberately narrow, so that it cannot cost a real peak elsewhere or change a
scan whose noise is merely uneven:

* the scan has at least ``MIN_SAMPLES`` samples (see there);
* the scan is cut in blocks and each block's noise is measured as ``estimate_noise`` does
  (MAD of second differences, so a peak or two in a block does not move it);
* the reference is the MEDIAN block: the bulk of the scan;
* a block counts as noisy only when it is ``EDGE_RATIO`` times the reference, and only a run
  of such blocks that starts AT A SCAN END counts (a detector or source that gives out, not a
  band or water vapour lines in the middle, which are structure and not noise);
* the run must stay under ``MAX_EDGE_SHARE`` of the scan: a scan noisy over its first half has
  no "bulk" to compare to, and is left alone.

The return value is a per-sample multiplier (>= 1, exactly 1 outside the run) that
``find_peaks_robust`` puts on its noise thresholds, the same way it does for counting noise.
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray

__all__ = ["EDGE_RATIO", "MAX_EDGE_SHARE", "MIN_SAMPLES", "edge_noise_scale"]

#: A block this many times the median block's noise is "clearly noisier".
EDGE_RATIO = 3.0
#: A run of noisy blocks longer than this share of the scan is not an edge.
MAX_EDGE_SHARE = 0.35
_BLOCKS = 16
#: Under this many samples (300 per block) nothing is changed. A second difference measures
#: NOISE only where a band spans many samples; on a coarsely sampled spectrum (1000 to 2000
#: points, a band of 4 to 8 samples) the second difference of the bands themselves is as large
#: as a noisy end's, and a crowded fingerprint region would read as "noise" and lose real
#: peaks (measured on two such scans, S18).
MIN_SAMPLES = 300 * _BLOCKS


def _block_sigma(seg: NDArray[np.float64]) -> float:
    """Lag-1 MAD of second differences / sqrt 6.

    NOT ``estimate_noise``'s longer lags: on a block of a real spectrum they read the bands
    themselves (a fingerprint region came out 13x its neighbour)."""
    d2 = seg[2:] - 2 * seg[1:-1] + seg[:-2]
    return 1.4826 * float(np.median(np.abs(d2 - np.median(d2)))) / math.sqrt(6.0)


def edge_noise_scale(y: NDArray[np.float64]) -> NDArray[np.float64] | None:
    """Per-sample noise multiplier for a noisy scan end, or ``None`` when no end is noisier."""
    n = y.size
    if n < MIN_SAMPLES:
        return None
    edges = np.linspace(0, n, _BLOCKS + 1).astype(int)
    sig = np.array([_block_sigma(y[a:b]) for a, b in zip(edges[:-1], edges[1:], strict=True)])
    ref = float(np.median(sig))
    if not ref > 0:
        return None
    ratio = sig / ref
    noisy = ratio >= EDGE_RATIO
    ramp = np.ones(_BLOCKS)
    for ends in (range(_BLOCKS), range(_BLOCKS - 1, -1, -1)):
        run = []
        for b in ends:
            if not noisy[b]:
                break
            run.append(b)
        if run and len(run) / _BLOCKS <= MAX_EDGE_SHARE:
            ramp[run] = ratio[run]
    if not np.any(ramp > 1.0):
        return None
    centres = (edges[:-1] + edges[1:] - 1) / 2.0
    return np.asarray(np.interp(np.arange(n), centres, ramp), dtype=float)
