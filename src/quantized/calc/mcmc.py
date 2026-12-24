r"""MCMC posterior sampling for nonlinear-fit uncertainty (``fitting.mcmcSample``).

Pure calc layer. A single-chain random-walk Metropolis sampler with a Gaussian
proposal — the same scaffold as the MATLAB original (the production target is an
affine-invariant ensemble sampler; not yet implemented on either side).

The algorithm, per step ``k``:

.. math::

    p' = p_{k-1} + \sigma \odot \mathcal{N}(0, I), \qquad
    \text{accept if } \log u < \log P(p') - \log P(p_{k-1}), \; u \sim U(0,1)

where :math:`\sigma` is the proposal scale (``step_size``): one number for every
dimension, one per dimension, or a ``[P x P]`` factor ``L`` (then
:math:`p' = p_{k-1} + L \mathcal{N}(0, I)`, for correlated parameters).
Post burn-in the chain is thinned, and an effective sample size is estimated from
the integrated autocorrelation time (Sokal 1997) via a single batched FFT.

Because the sampler is RNG-driven it is **not** golden-frozen against MATLAB
(NumPy and MATLAB use different generators); it is verified by invariants —
posterior-mean recovery, an acceptance rate in the target band, correct output
shapes, and seeded reproducibility (see ``tests/test_calc_mcmc.py``), mirroring
how ``tests/fitting/test_mcmcSample.m`` tests the MATLAB scaffold.

References
----------
Goodman, J. & Weare, J., *Ensemble samplers with affine invariance*,
Commun. Appl. Math. Comput. Sci. **5**, 65 (2010).
Foreman-Mackey, D. et al., *emcee: the MCMC Hammer*, PASP **125**, 306 (2013).
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["mcmc_sample"]

LogPosterior = Callable[[NDArray[np.float64]], float]


def mcmc_sample(
    log_posterior: LogPosterior,
    initial_params: float | list[float] | NDArray[np.float64],
    *,
    num_steps: int = 10000,
    burn_in: int = 1000,
    thin: int = 1,
    step_size: float | NDArray[np.float64] = 0.05,
    seed: int | None = None,
) -> dict[str, Any]:
    r"""Random-walk Metropolis MCMC over a log-posterior.

    Parameters
    ----------
    log_posterior
        Callable taking a 1-D parameter vector and returning a scalar
        log-posterior (log-likelihood + log-prior). Return ``-inf`` for
        out-of-prior parameters.
    initial_params
        Starting parameter vector (scalar or length-``P`` sequence).
    num_steps
        Total MCMC steps (``> 0``).
    burn_in
        Leading steps to discard (``>= 0``).
    thin
        Keep every ``thin``-th post-burn-in sample (``> 0``).
    step_size
        Gaussian proposal scale (``> 0``): a scalar, a length-``P`` vector, or
        a ``[P x P]`` factor of the proposal covariance.
    seed
        RNG seed for reproducibility; ``None`` for a fresh generator.

    Returns
    -------
    dict
        ``samples`` ``[N × P]`` post-burn-in thinned draws, ``log_posterior``
        ``[N]`` at each, ``accept_rate`` (target 0.2–0.5), and ``diagnostic``
        (``n_steps``, ``n_accepted``, ``ess`` per dimension, ``r_hat`` = split
        Gelman-Rubin per dimension, NaN when under 4 draws, ``sampler``).
    """
    if num_steps < 1:
        raise ValueError("num_steps must be a positive integer")
    if burn_in < 0:
        raise ValueError("burn_in must be non-negative")
    if thin < 1:
        raise ValueError("thin must be a positive integer")
    step = np.asarray(step_size, dtype=float)
    if step.ndim < 2 and not bool(np.all(step > 0)):
        raise ValueError("step_size must be positive")

    rng = np.random.default_rng(seed)
    p0 = np.atleast_1d(np.asarray(initial_params, dtype=float)).ravel()
    if p0.size == 0:
        raise ValueError("initial_params must be non-empty")
    n_params = int(p0.size)
    n = int(num_steps)

    chain = np.zeros((n, n_params), dtype=float)
    log_post = np.zeros(n, dtype=float)
    chain[0] = p0
    log_post[0] = float(log_posterior(p0))

    # A scalar is uniform in every dimension. A fraction-of-|p| rule would
    # collapse when any initial parameter is near zero (MATLAB note).
    if step.ndim == 2 and step.shape != (n_params, n_params):
        raise ValueError("a step_size matrix must be [P x P]")
    prop_scale = step if step.ndim == 2 else step * np.ones(n_params, dtype=float)

    n_accepted = 0
    for kk in range(1, n):
        z = rng.standard_normal(n_params)
        prop = chain[kk - 1] + (prop_scale @ z if step.ndim == 2 else z * prop_scale)
        lp_prop = float(log_posterior(prop))
        log_ratio = lp_prop - log_post[kk - 1]
        if math.log(rng.random()) < log_ratio:
            chain[kk] = prop
            log_post[kk] = lp_prop
            n_accepted += 1
        else:
            chain[kk] = chain[kk - 1]
            log_post[kk] = log_post[kk - 1]

    # Burn-in + thinning. MATLAB (1-based) (BurnIn+1):Thin:N → 0-based
    # burn_in:thin:N.
    keep = np.arange(burn_in, n, thin)
    samples = chain[keep]
    lp_kept = log_post[keep]
    ess = _effective_sample_size(samples)

    accept_rate = n_accepted / (n - 1) if n > 1 else float("nan")
    return {
        "samples": samples,
        "log_posterior": lp_kept,
        "accept_rate": accept_rate,
        "diagnostic": {
            "n_steps": n,
            "n_accepted": n_accepted,
            "ess": ess,
            "r_hat": _split_r_hat(samples),
            "sampler": "random-walk-metropolis",
        },
    }


def _effective_sample_size(samples: NDArray[np.float64]) -> NDArray[np.float64]:
    r"""Per-dimension ESS from the integrated autocorrelation time.

    For each column the normalised autocorrelation ``ρ`` is the inverse FFT of
    ``|FFT(z)|²`` (``z`` = mean-centred chain), zero-padded to avoid circular
    wrap. ``τ`` comes from Geyer's (1992) initial monotone positive sequence:
    ``τ = -1 + 2·Σ Γ_m`` with ``Γ_m = ρ_2m + ρ_2m+1``, summed while positive
    and made non-increasing; ``ESS = N / max(τ, 1)``. Summing every lag above
    a fixed 0.05 (the MATLAB scaffold) picked up noise from all N lags:
    independent draws of N = 1000 reported ESS 285. All-constant columns get
    ``ESS = N`` directly.
    """
    n_kept, n_params = samples.shape
    ess = np.zeros(n_params, dtype=float)
    z = samples - samples.mean(axis=0)  # mean-centred [n_kept × P]

    zero_mask = np.all(z == 0.0, axis=0)
    ess[zero_mask] = n_kept
    active = ~zero_mask
    if not np.any(active):
        return ess

    z_active = z[:, active]
    nfft = 1 << _nextpow2(2 * n_kept - 1)  # zero-pad past the wrap point
    freq = np.fft.fft(z_active, n=nfft, axis=0)
    ac = np.real(np.fft.ifft(freq * np.conj(freq), axis=0))
    ac = np.asarray(ac / ac[0], dtype=float)  # normalise each column by lag-0
    n_pairs = n_kept // 2
    pairs = ac[0 : 2 * n_pairs : 2] + ac[1 : 2 * n_pairs : 2]  # [n_pairs × active]
    keep = np.logical_and.accumulate(pairs > 0, axis=0)
    pairs = np.minimum.accumulate(np.where(keep, pairs, 0.0), axis=0)
    tau = -1.0 + 2.0 * np.sum(pairs, axis=0)
    ess[active] = n_kept / np.maximum(tau, 1.0)
    return ess


def _split_r_hat(samples: NDArray[np.float64]) -> NDArray[np.float64]:
    """Split-chain Gelman-Rubin R-hat per dimension (Gelman et al., BDA3 s11.4).

    The single chain is cut into two equal halves treated as two chains; a
    drifting (unmixed) chain makes the halves disagree and R-hat exceed 1.
    Fails closed to NaN when fewer than 4 draws are kept (halves of <2).
    """
    n_kept, n_params = samples.shape
    half = n_kept // 2
    if half < 2:
        return np.full(n_params, np.nan)
    halves = np.stack([samples[:half], samples[half : 2 * half]])  # [2, half, P]
    within = halves.var(axis=1, ddof=1).mean(axis=0)
    between = half * halves.mean(axis=1).var(axis=0, ddof=1)
    var_plus = (half - 1) / half * within + between / half
    with np.errstate(divide="ignore", invalid="ignore"):
        r_hat = np.sqrt(var_plus / within)
    # Constant halves that agree (0/0) are trivially converged.
    r_hat[(within == 0.0) & (between == 0.0)] = 1.0
    return np.asarray(r_hat, dtype=float)


def _nextpow2(value: int) -> int:
    """Smallest integer ``p`` with ``2**p >= value`` (MATLAB ``nextpow2``)."""
    if value <= 1:
        return 0
    return int(math.ceil(math.log2(value)))
