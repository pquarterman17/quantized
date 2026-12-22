"""Specular reflectivity (Parratt recursion). Port of fitting.parrattRefl.

Pure calc layer. Computes X-ray/neutron specular reflectivity R(Q) from a layer
stack via the Parratt recursion, with optional Névot-Croce roughness and Gaussian
resolution smearing. Internally complex (Fresnel); the returned R = |r|^2 is real.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.refl_edges import branch_points
from quantized.calc.refl_quad import smear
from quantized.calc.refl_quad_anchor import Edges

__all__ = ["SMEAR_SAMPLES", "SMEAR_SIGMAS", "gaussian_smear", "parratt_refl"]

# Resolution smearing. The default is ``calc.refl_quad``: the Gaussian average on a grid shared
# by the points, refined where the curve is not smooth, accurate to a few parts in 10^6 of the
# converged integral (tests/test_refl_quad.py). It replaced a fixed 21-sample sum over +-5 sigma
# per point (2026-12-22), which was 1.4 % off at the sharp critical edge of a nickelate film
# and 5 % off on a Nb/Au PNR sample (chi-squared +31 %, fitted values up to 9.9 sigma away).
#
# Passing ``smear_sigmas`` asks for the OLD fixed sum, ``SMEAR_SAMPLES`` samples over
# +-``smear_sigmas``: tests/golden/calc_parratt_res.json pins MATLAB's +-3 sigma version of it.
SMEAR_SAMPLES = 21
SMEAR_SIGMAS = 5.0
#: Points smeared together: a larger set is cut into runs of neighbouring Q (the grid and
#: its weights are kept per run).
RUN_POINTS = 4000


def relative_sld(lay: NDArray[np.float64]) -> NDArray[np.complex128]:
    """Complex SLD of every row of ``lay`` relative to the incident medium (row 0).

    Q is the wave vector transfer measured IN the incident medium, so the wave number of
    layer j is ``kz_j^2 = Q^2/4 - 4 pi (rho_j - rho_0)``: this is refl1d's rule
    (``refl1d/lib/c/reflectivity.cc``: ``kz_sq = kz*kz + pi4*rho[next]``). Absorption of the
    incident medium is ignored, as there (the beam is not attenuated before the sample). With
    an incident SLD of 0 (air, vacuum) this is the SLD itself, bit for bit."""
    sld = np.asarray(lay[:, 1] + 1j * lay[:, 2], dtype=complex)
    rho0 = float(lay[0, 1])
    if rho0 != 0.0 or sld[0].imag != 0.0:
        sld = sld - rho0
        sld[0] = 0.0
    return sld


def _fixed_smear(
    q2: NDArray[np.float64],
    dq: NDArray[np.float64],
    evaluate: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    n_sigma: float,
) -> NDArray[np.float64]:
    n = q2.size
    n_over = SMEAR_SAMPLES
    offsets = np.linspace(-n_sigma, n_sigma, n_over)
    zero_res = dq <= 0
    dq_safe = dq.copy()
    dq_safe[zero_res] = 1.0
    q_full = np.maximum(q2[:, None] + dq_safe[:, None] * offsets[None, :], 1e-6)
    r_flat = np.asarray(evaluate(q_full.ravel()), dtype=float)
    r_mat = r_flat.reshape(*r_flat.shape[:-1], n, n_over)
    w = np.exp(-0.5 * ((q_full - q2[:, None]) / dq_safe[:, None]) ** 2)
    r_out = np.sum(w * r_mat, axis=-1) / np.sum(w, axis=-1)
    if np.any(zero_res):
        r_out[..., zero_res] = r_mat[..., zero_res, n_over // 2]
    return np.asarray(r_out, dtype=float)


def gaussian_smear(
    q: NDArray[np.float64],
    resolution: ArrayLike | None,
    evaluate: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    *,
    smear_sigmas: float | None = None,
    span: float = 0.0,
    edges: Edges | None = None,
) -> NDArray[np.float64] | None:
    """Gaussian-weighted resolution mean of ``evaluate`` at the points ``q``.

    ``resolution`` is None, a scalar dQ/Q, or a per-point sigma_Q vector; None (or all zeros)
    means no smearing and the result is None, so the caller computes the sharp curve itself.
    ``evaluate`` takes a flat Q vector and returns an array whose LAST axis runs over it (a
    scalar curve, or one row per cross section), so one smearing serves every engine.
    ``span`` is the stack's total thickness in Angstrom (the fringes it makes decide how fine
    the grid must be); ``edges`` the Q of its critical edges (``calc.refl_edges``), where the grid
    is refined; without them the refinement follows the curve. ``smear_sigmas`` selects the old
    fixed-sample sum (see above).
    """
    if resolution is None or not np.any(np.asarray(resolution, dtype=float) > 0):
        return None
    q2 = np.asarray(q, dtype=float).ravel()
    n = q2.size
    res = np.asarray(resolution, dtype=float)
    if res.size == 1:
        dq = q2 * float(res)
    elif res.size == n:
        dq = res.ravel()
    else:
        raise ValueError("resolution must be empty, a scalar dQ/Q, or an N-vector sigma_Q")
    if smear_sigmas is not None or not (np.all(np.isfinite(q2)) and np.all(np.isfinite(dq))):
        return _fixed_smear(q2, dq, evaluate, SMEAR_SIGMAS if smear_sigmas is None
                            else float(smear_sigmas))
    if n <= RUN_POINTS:
        return smear(q2, dq, evaluate, span, edges)
    order = np.argsort(q2, kind="stable")
    out: NDArray[np.float64] | None = None
    for lo in range(0, n, RUN_POINTS):
        idx = order[lo:lo + RUN_POINTS]
        part = smear(q2[idx], dq[idx], evaluate, span, edges)
        if part is None:
            part = np.asarray(evaluate(q2[idx]), dtype=float)
        if out is None:
            out = np.empty((*part.shape[:-1], n))
        out[..., idx] = part
    return out


def parratt_refl(
    q: ArrayLike,
    layers: ArrayLike,
    *,
    roughness: bool = True,
    scale: float = 1.0,
    background: float = 0.0,
    resolution: ArrayLike | None = None,
    smear_sigmas: float | None = None,
) -> NDArray[np.float64]:
    """Specular reflectivity R(Q) from a layer stack. Port of parrattRefl.

    ``layers`` is (M, 4): [thickness Å, SLD_real Å⁻², SLD_imag Å⁻², roughness Å],
    layer 0 = incident medium, last = substrate. ``resolution`` is None, a scalar
    dQ/Q, or a per-point σ_Q vector (Gaussian-smeared on a grid refined to the curve,
    ``calc.refl_quad``; ``smear_sigmas`` asks for the old fixed sum of ``SMEAR_SAMPLES``
    samples over ±``smear_sigmas`` σ).
    """
    lay = np.asarray(layers, dtype=float)
    n_layers = lay.shape[0]
    if n_layers < 2:
        raise ValueError("need at least 2 layers (incident medium + substrate)")
    q2 = np.asarray(q, dtype=float).ravel()
    n = q2.size

    smeared = gaussian_smear(
        q2, resolution,
        lambda qf: parratt_refl(qf, lay, roughness=roughness, scale=scale, background=background),
        smear_sigmas=smear_sigmas,
        span=float(lay[1:-1, 0].sum()),
        edges=branch_points(lay),
    )
    if smeared is not None:
        return smeared

    d = lay[:, 0]
    sigma = lay[:, 3]
    sld = relative_sld(lay)
    kz = np.sqrt((q2[:, None] / 2) ** 2 - 4 * np.pi * sld[None, :])  # (N, M) complex
    r = np.zeros(n, dtype=complex)
    for j in range(n_layers - 1, 0, -1):
        kz_above = kz[:, j - 1]
        kz_below = kz[:, j]
        fj = (kz_above - kz_below) / (kz_above + kz_below)
        if roughness and sigma[j] > 0:
            fj = fj * np.exp(-2 * kz_above * kz_below * sigma[j] ** 2)
        if j < n_layers - 1 and d[j] > 0:
            phase = np.exp(2j * kz_below * d[j])
        else:
            phase = np.ones(n, dtype=complex)
        r = (fj + r * phase) / (1 + fj * r * phase)

    refl = scale * np.abs(r) ** 2 + background
    return np.asarray(np.maximum(refl, 0.0), dtype=float)
