r"""Convergence diagnostics of MCMC chains: split R-hat, bulk and tail effective sample size.

Pure calc layer (numpy and scipy.special). The rank-normalised, split versions of Vehtari,
Gelman, Simpson, Carpenter and Burkner, *Rank-normalization, folding, and localization: an
improved R-hat for assessing convergence of MCMC*, Bayesian Analysis 16, 667 (2021), and the
effective sample size of Geyer's initial monotone positive sequence of autocorrelation pairs
(as Stan). Chains are ``(n_chains, n_draws)`` arrays (or ``(n_chains, n_draws, n_params)``,
the diagnostics then per parameter). They are what any claim of convergence has to rest on:
R-hat under 1.01 and bulk and tail ESS above 400 are the usual bars (``R_HAT_OK``, ``ESS_OK``).
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray
from scipy.special import ndtri

__all__ = ["ESS_OK", "R_HAT_OK", "ess_bulk", "ess_mean", "ess_tail", "split_rhat", "summary"]

F64 = NDArray[np.float64]
R_HAT_OK = 1.01
ESS_OK = 400.0


def _split(x: F64) -> F64:
    n = x.shape[1] // 2
    return np.concatenate([x[:, :n], x[:, x.shape[1] - n:]], axis=0)


def _rank_normal(x: F64) -> F64:
    flat = x.ravel()
    ranks = np.empty(flat.size)
    ranks[np.argsort(flat, kind="stable")] = np.arange(1, flat.size + 1)
    # ties share the mean rank
    order = np.argsort(flat, kind="stable")
    sv = flat[order]
    starts = np.flatnonzero(np.concatenate([[True], sv[1:] != sv[:-1]]))
    ends = np.concatenate([starts[1:], [flat.size]])
    for a, b in zip(starts, ends, strict=True):
        if b - a > 1:
            ranks[order[a:b]] = 0.5 * (a + 1 + b)
    return np.asarray(ndtri((ranks - 0.375) / (flat.size + 0.25)).reshape(x.shape), dtype=float)


def _rhat(x: F64) -> float:
    m, n = x.shape
    if m < 2 or n < 4:
        return float("nan")
    w = float(np.mean(np.var(x, axis=1, ddof=1)))
    b = n * float(np.var(np.mean(x, axis=1), ddof=1))
    if w <= 0:
        return float("nan")
    return float(np.sqrt(((n - 1) / n * w + b / n) / w))


def _ess(x: F64) -> float:
    m, n = x.shape
    if n < 4:
        return float("nan")
    xc = x - x.mean(axis=1, keepdims=True)
    size = 1 << (2 * n - 1).bit_length()
    f = np.fft.rfft(xc, size, axis=1)
    acov = np.fft.irfft(f * np.conj(f), size, axis=1)[:, :n] / n
    acov = acov * n / (n - 1)  # the variance with ddof 1 at lag 0
    w = float(np.mean(acov[:, 0]))
    b = n * float(np.var(x.mean(axis=1), ddof=1)) if m > 1 else 0.0
    var_plus = (n - 1) / n * w + b / n
    if var_plus <= 0:
        return float("nan")
    rho = 1.0 - (w - np.mean(acov, axis=0)) / var_plus
    rho[0] = 1.0
    pairs = rho[:-1:2] + rho[1::2]
    k = int(np.argmax(pairs < 0)) if np.any(pairs < 0) else pairs.size
    pairs = np.minimum.accumulate(pairs[:k]) if k else pairs[:1]
    tau = -1.0 + 2.0 * float(np.sum(pairs))
    return float(m * n / max(tau, 1.0 / np.log10(max(m * n, 10))))


def split_rhat(chains: F64) -> F64:
    """Rank-normalised split R-hat (the larger of the bulk and the folded one), per parameter."""
    c = np.asarray(chains, dtype=float)
    if c.ndim == 2:
        c = c[:, :, None]
    out = np.empty(c.shape[2])
    for j in range(c.shape[2]):
        x = _split(c[:, :, j])
        bulk = _rhat(_rank_normal(x))
        folded = _rhat(_rank_normal(np.abs(x - np.median(x))))
        out[j] = np.nanmax([bulk, folded]) if not (np.isnan(bulk) and np.isnan(folded)) else np.nan
    return out


def ess_bulk(chains: F64) -> F64:
    """Bulk effective sample size (rank-normalised, split chains), per parameter."""
    c = np.asarray(chains, dtype=float)
    if c.ndim == 2:
        c = c[:, :, None]
    return np.array([_ess(_rank_normal(_split(c[:, :, j]))) for j in range(c.shape[2])])


def ess_mean(chains: F64) -> F64:
    """Effective sample size of the plain mean of split chains (of an indicator: of the
    probability it estimates), per parameter; ``nan`` for a constant one."""
    c = np.asarray(chains, dtype=float)
    if c.ndim == 2:
        c = c[:, :, None]
    return np.array([_ess(_split(c[:, :, j])) if c[:, :, j].std() > 0 else np.nan
                     for j in range(c.shape[2])])


def ess_tail(chains: F64) -> F64:
    """Tail effective sample size: the smaller of those of the 5 % and 95 % quantile indicators."""
    c = np.asarray(chains, dtype=float)
    if c.ndim == 2:
        c = c[:, :, None]
    out = np.empty(c.shape[2])
    for j in range(c.shape[2]):
        x = _split(c[:, :, j])
        vals = []
        for q in (0.05, 0.95):
            ind = (x <= np.quantile(x, q)).astype(float)
            vals.append(_ess(ind) if ind.std() > 0 else float("nan"))
        out[j] = np.nanmin(vals) if not np.all(np.isnan(vals)) else float("nan")
    return out


def summary(chains: F64) -> dict[str, F64]:
    """``rhat``, ``ess_bulk`` and ``ess_tail`` per parameter."""
    return {"rhat": split_rhat(chains), "ess_bulk": ess_bulk(chains), "ess_tail": ess_tail(chains)}
