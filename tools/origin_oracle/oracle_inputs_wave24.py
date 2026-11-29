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


# The 23 built-in functions Origin cannot start an nlbegin fit for, with the formula text
# of each shipped FDF (``C:\Program Files\OriginLab\Origin2026b\FitFunc``), written in the
# function's own parameter names and ``x``. ``FDF_NOTES`` records where the file's text
# needed a reading (a renamed variable, an elided term).
FDF_FORMULAS: dict[str, str] = {
    "AsymmetricGaussian": "(x < xc) * (y0 + A*exp(-0.5*((x-xc)/w1)^2)) "
    "+ (x >= xc) * (y0 + A*exp(-0.5*((x-xc)/w2)^2))",
    "Asymptotic2": "a - b*exp(-k*x)",
    "Asymptotic3": "a*(1 - exp(-k*(x-xc)))",
    "Asymptotic4": "a + (I-a)*b^x",
    "Asymptotic5": "a + (I-a)*exp(-k*x)",
    "Asymptotic6": "a - exp(-(b+k*x))",
    "Asymptotic7": "I + b*(1 - exp(-k*x))",
    "BentHyperblSmp": "a*(1 + b*(x+c) - (1 + (b*(x+c))^d)^(1/d))",
    "Composite": "y0 + (A/(w*sqrt(pi/2)))*exp(-2*((x-xc)/w)^2)",
    "ExpGrow": "y0 + A1*exp((x-x0)/t1) + A2*exp((x-x0)/t2)",
    "ExpGrowth": "exp(k*(x-x0))",
    "Freundlich": "a*x^b",
    "Freundlich3P": "a + b*x^c",
    "Freundlich3PMod": "a + b*x^(1/k)",
    "FreundlichMod1": "a*x^(1/b)",
    "Lanczos3": "b1*exp(-b2*x) + b3*exp(-b4*x) + b5*exp(-b6*x)",
    "MWChang": "Vmax*(k1*x/(1+k1*x) + ((L*(1+k1*x)/(1+k2*x))^q)*k2*x/(1+k2*x)) "
    "/ (((L*(1+k1*x)/(1+k2*x))^q) + 1)",
    "PolyCtr5": "y0 + p1*(x-x0) + p2*(x-x0)^2 + p3*(x-x0)^3 + p4*(x-x0)^4 + p5*(x-x0)^5",
    "Pulse1": "(x >= x0) * A*(1 - exp(-(x-x0)/t1))^P * exp(-(x-x0)/t2)",
    "Reich": "a1*exp(-b1*x) + a2*exp(-b2*x)",
    "Richards": "a*(1 + exp(-(l+k*x)/d))^d",
    "SLogistic4": "b + (a-b)/(1 + exp(-k*(x-xc)))",
    "TimePow": "a*x^b",
}
FDF_NOTES: dict[str, str] = {
    "Pulse1": "the file's text writes xc and p where the parameters are x0 and P, and y = 0 "
    "below x0 (an if/else, written here as a 0/1 mask)",
    "PolyCtr5": "the file's text elides the middle terms (p1*(x-x0) + ... + p5*(x-x0)^5); "
    "written out in full",
    "MWChang": "the file defines L1 on a second line; substituted in place",
    "AsymmetricGaussian": "the file's if/else, written as 0/1 masks (x >= xc takes w2)",
    "ExpGrow": "the file is shared with ExpGrow2 (the same formula)",
}


def fit_values_grid(rng: np.random.Generator) -> InputSpec:
    """40 x values per function (its planted domain) as 23 X columns, ``x_<name>``;
    the parameter values are the planted ones, written into the LabTalk steps."""
    from oracle_fit_planted import PLANTED

    cols: list[Column] = []
    truth: dict[str, object] = {"functions": list(FDF_FORMULAS)}
    for name in FDF_FORMULAS:
        x0, x1, params = PLANTED[name]
        cols.append(Column(f"x_{name}", "X", np.linspace(x0, x1, 40)))
        truth[name] = {"params": list(params), "formula": FDF_FORMULAS[name]}
    # The grid and parameters are fixed; a last column of seeded filler (never read) makes the
    # input depend on the seed, as the harness requires of every case.
    cols.append(Column("unused", "Y", rng.uniform(0.0, 1.0, 3)))
    truth["unused"] = "seeded filler, not read"
    return InputSpec(tuple(cols), truth)


def interp3_cloud(kind: str) -> Callable[[np.random.Generator], InputSpec]:
    """150 scattered points in [0.1, 0.9]^3 and a value ``f`` at each. ``linear``:
    ``f = 1 + 2x - 3y + 0.5z`` (any interpolant that reproduces a plane returns it exactly);
    ``quadratic``: ``f = 1 + xy - 2z^2 + 0.5x^2 + yz`` (only a scheme that reproduces quadratics
    returns it exactly); ``smooth``: ``f = sin(2x) + y*z + 0.5*x``."""

    def gen(rng: np.random.Generator) -> InputSpec:
        p = rng.uniform(0.1, 0.9, (150, 3))
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        if kind == "linear":
            f = 1 + 2 * x - 3 * y + 0.5 * z
        elif kind == "quadratic":
            f = 1 + x * y - 2 * z**2 + 0.5 * x**2 + y * z
        else:
            f = np.sin(2 * x) + y * z + 0.5 * x
        return InputSpec(
            (Column("x", "X", x), Column("y", "Y", y), Column("z", "Y", z), Column("f", "Y", f)),
            {"kind": kind, "n": 150, "lower": 0.1, "upper": 0.9},
        )

    return gen
