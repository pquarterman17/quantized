"""Seeded generators for the wave-24 oracle cases (wtdenoise sigma probe,
interp3 grid, fit-function value probes).

Same contract as ``oracle_inputs``: a ``numpy.random.Generator`` in, an
``InputSpec`` out. Planted truth is computed without Origin or quantized.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
from oracle_model import Column, InputSpec


def denoise_probe(n: int) -> Callable[[np.random.Generator], InputSpec]:
    """``n`` samples, columns x and five Y columns built to separate noise-sigma
    estimators: ``unit`` is N(0, 1), ``small`` and ``big`` are the SAME draw
    scaled by 0.1 and 10 (a data-scale estimator moves with them, a fixed
    sigma does not), ``offset`` is the unit draw plus 5 (std(y) moves, a
    detail-based estimator does not) and ``tone`` is a large sine plus 0.1 of
    the draw (std(y) is dominated by the tone, the details stay at 0.1)."""

    def gen(rng: np.random.Generator) -> InputSpec:
        t = np.arange(n, dtype=float)
        z = rng.normal(0.0, 1.0, n)
        tone = 3.0 * np.sin(2.0 * np.pi * 3.0 * t / n)
        cols = {
            "unit": z,
            "small": 0.1 * z,
            "big": 10.0 * z,
            "offset": z + 5.0,
            "tone": tone + 0.1 * z,
        }
        return InputSpec(
            (Column("t", "X", t), *(Column(k, "Y", v) for k, v in cols.items())),
            {"n": n, "noise_draw": z, "tone_amp": 3.0, "levels": 3},
        )

    return gen


def denoise_ramp(
    n: int, wavelet: str, level: int, lo: float, hi: float
) -> Callable[[np.random.Generator], InputSpec]:
    """A signal whose Origin-periodic detail coefficients are chosen, not drawn:
    magnitudes evenly spaced over ``[lo, hi]`` in a random order with random signs,
    so which ones a threshold zeroes reads the threshold to the ramp's spacing.
    Columns: ``ramp`` (the coefficients above, approximation 0), ``outlier`` (the
    same plus one coefficient of 500 in place of the smallest ramp value) and
    ``offset`` (the same with every approximation coefficient 100)."""

    def gen(rng: np.random.Generator) -> InputSpec:
        import pywt

        from quantized.calc.wavelet_origin import origin_waverec

        sizes = [n >> k for k in range(level, 0, -1)]  # cD_level .. cD_1
        total = sum(sizes)
        mags = np.linspace(lo, hi, total)
        mags = mags[rng.permutation(total)]
        sign = np.where(rng.random(total) < 0.5, -1.0, 1.0)
        flat = mags * sign
        det = np.split(flat, np.cumsum(sizes)[:-1])
        approx = np.zeros(n >> level)

        def synth(a: np.ndarray, d: list[np.ndarray]) -> np.ndarray:
            return np.asarray(origin_waverec(pywt, [a, *d], wavelet), dtype=float)

        smallest = int(np.argmin(np.abs(flat)))
        out_flat = flat.copy()
        out_flat[smallest] = 500.0
        out_det = np.split(out_flat, np.cumsum(sizes)[:-1])
        cols = {
            "ramp": synth(approx, det),
            "outlier": synth(approx, out_det),
            "offset": synth(np.full_like(approx, 100.0), det),
        }
        t = np.arange(n, dtype=float)
        return InputSpec(
            (Column("t", "X", t), *(Column(k, "Y", v) for k, v in cols.items())),
            {"n": n, "wavelet": wavelet, "level": level, "ramp_lo": lo, "ramp_hi": hi,
             "detail_coefficients": flat, "outlier_index": smallest},
        )

    return gen
