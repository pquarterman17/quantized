"""Two truth models for the film-thickness fringe tests (independent of the app).

Model A: an N-plane film (optionally with a spread of a few cells in thickness) next to a
Lorentzian substrate rod ``S`` times as strong, added incoherently or coherently.
Model B: Laue film on a semi-infinite absorbing substrate, summed coherently.
Both add a flat background and Poisson noise.
"""

from __future__ import annotations

import math

import numpy as np

LAM = 1.5406


def _film_amp(q: np.ndarray, c: float, n: int) -> np.ndarray:
    x = q * c
    with np.errstate(all="ignore"):
        a = (1 - np.exp(1j * x * n)) / (1 - np.exp(1j * x))
    return np.asarray(np.where(np.abs(1 - np.exp(1j * x)) < 1e-9, n, a) / n)


def scan(
    t_nm: float,
    c: float,
    c_sub: float,
    lo: float,
    hi: float,
    *,
    step: float = 0.01,
    peak: float = 1e5,
    bg: float = 5.0,
    s: float = 10.0,
    coherent: bool = False,
    spread: float = 0.0,
    model: str = "A",
    seed: int = 1,
) -> tuple[np.ndarray, np.ndarray, float]:
    """(2theta, Poisson counts, true thickness in nm); ``t_nm <= 0`` is no film."""
    tt = np.arange(lo, hi, step)
    q = 4 * math.pi * np.sin(np.radians(tt / 2)) / LAM
    n = max(int(round(abs(t_nm) * 10 / c)), 1)
    off = 0.0 if t_nm > 0 else 1.0
    if model == "A":
        g = 0.0012
        q0 = 2 * math.pi / c_sub * round(float(q.mean()) * c_sub / (2 * math.pi))
        a_sub = math.sqrt(s) * g / (g - 1j * (q - q0))
        ks = np.arange(-3, 4) * spread / 1.5 if spread else [0.0]
        amps = [_film_amp(q, c, max(1, int(round(n + k)))) * (1 - off) for k in ks]
        if coherent:
            i0 = np.mean([np.abs(a + a_sub) ** 2 for a in amps], axis=0)
        else:
            i0 = np.mean([np.abs(a) ** 2 for a in amps], axis=0) + np.abs(a_sub) ** 2
    else:
        z = np.exp(-1j * q * c_sub - 0.0006)
        a_sub = math.sqrt(s) * 0.0006 * z / (1 - z)
        a = _film_amp(q, c, n) * (1 - off)
        i0 = np.abs(a + a_sub) ** 2 if coherent else np.abs(a) ** 2 + np.abs(a_sub) ** 2
    counts = np.random.default_rng(seed).poisson(i0 * peak + bg).astype(float)
    return tt, counts, n * c / 10.0


def superlattice(
    n_rep: int,
    m: int,
    n: int,
    a: float,
    b: float,
    fb: float,
    lo: float,
    hi: float,
    *,
    step: float = 0.01,
    peak: float = 1e5,
    bg: float = 5.0,
    s: float = 0.0,
    coherent: bool = False,
    seed: int = 1,
) -> tuple[np.ndarray, np.ndarray, float, float]:
    """(A m planes of spacing a + B n planes of spacing b) x n_rep, with B ``fb`` times as strong
    as A. Returns 2theta, counts, the total thickness and the bilayer period (nm); the satellites
    sit 2*pi over the period either side of the main peak."""
    tt = np.arange(lo, hi, step)
    q = 4 * math.pi * np.sin(np.radians(tt / 2)) / LAM
    period = m * a + n * b

    def geo(r: float, k: int) -> np.ndarray:
        x = q * r
        with np.errstate(all="ignore"):
            g = (1 - np.exp(1j * x * k)) / (1 - np.exp(1j * x))
        return np.asarray(np.where(np.abs(1 - np.exp(1j * x)) < 1e-9, k, g))

    cell = geo(a, m) + fb * np.exp(1j * q * a * m) * geo(b, n)
    amp = cell * geo(period, n_rep) / (m + fb * n) / n_rep
    i0 = np.abs(amp) ** 2
    if s > 0:
        g0 = 0.0012
        q0 = 2 * math.pi / 3.905 * round(float(q.mean()) * 3.905 / (2 * math.pi))
        a_sub = math.sqrt(s) * g0 / (g0 - 1j * (q - q0))
        i0 = np.abs(amp + a_sub) ** 2 if coherent else i0 + np.abs(a_sub) ** 2
    counts = np.random.default_rng(seed).poisson(i0 * peak + bg).astype(float)
    return tt, counts, n_rep * period / 10.0, period / 10.0
