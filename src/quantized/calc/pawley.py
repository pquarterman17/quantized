r"""Pawley whole-pattern refinement for powder XRD (``fitting.pawleyRefine``).

Pure calc layer. Pawley refinement fits **integrated peak intensities freely** —
it does not require a structural model (that is Rietveld). This is the same
scaffold as the MATLAB original: lattice parameters + an overall scale are
refined by an adaptive grid search around the initial cell, while at each trial
the peak intensities and a linear background are solved by linear least-squares.

Pipeline
--------
1. For a trial cell, enumerate allowed reflections via
   :func:`quantized.calc.crystallography.plane_spacings` (centering rules only —
   glide/screw absences are not applied, matching the MATLAB scaffold), keeping
   ``0 < 2θ <= max_two_theta``.
2. Build a fixed-width pseudo-Voigt (50–50 Gaussian/Lorentzian) basis, one column
   per peak, plus a linear background basis ``[1, 2θ]``; solve
   ``[peaks | bg] · x = I_obs`` by least-squares with peak intensities ``≥ 0``.
3. ``χ² = Σ (model − obs)²`` scores the trial cell. An adaptive grid search steps
   each free axis ``± 0.02·a₀`` (halving on stalls), tying axes by crystal system
   (cubic ``a=b=c``; tetragonal ``a=b≠c``; else all three free).
4. Report the refined cell, the fitted model/background/residual, per-peak
   intensities, and the weighted-profile R-factor
   ``R_wp = sqrt( Σ w·resid² / Σ w·obs² )`` with Poisson-like weights
   ``w = 1/max(I, 1)``.

Verified by invariants (cell recovery on a synthetic pattern, output-field
presence, size-mismatch rejection) rather than golden values — mirroring
``tests/fitting/test_pawleyRefine.m``, since the adaptive grid search + LAPACK
least-squares can branch differently from MATLAB at the last significant digit.

References
----------
Pawley, G.S., *Unit-cell refinement from powder diffraction scans*,
J. Appl. Cryst. **14**, 357 (1981).
Cagliotti, G. et al., Nucl. Instrum. **3**, 223 (1958) — U/V/W profile.
"""

from __future__ import annotations

import math
from functools import partial
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import nnls

from quantized.calc.crystallography import plane_spacings
from quantized.calc.pawley_search import descend, start_search
from quantized.calc.plane_spacings import _centering_allowed
from quantized.calc.xrd_index import conventional_hkl

__all__ = ["pawley_refine"]

_REQUIRED_FIELDS = ("a", "b", "c", "symmetry")
_BACKGROUNDS = ("linear", "polynomial", "cheby")
_TIES = ("abc", "ab", "none")
_BROADENING = (6.0,)  # profile-width multiples of the start search, coarse to fine


def pawley_refine(
    two_theta: NDArray[np.float64] | list[float],
    intensity: NDArray[np.float64] | list[float],
    phase_info: dict[str, Any],
    *,
    wavelength: float = 1.5406,
    max_two_theta: float = 120.0,
    min_two_theta: float = 0.0,
    background: str = "linear",
    profile_fwhm: float = 0.05,
    refine_cell: bool = True,
    max_iter: int = 100,
    start_search_on: bool = True,
    max_reflections: int | None = None,
    max_design_size: int | None = None,
) -> dict[str, Any]:
    r"""Pawley refine a powder pattern against a phase's lattice.

    Parameters
    ----------
    two_theta, intensity
        Observed scan (``2θ`` in degrees, counts/intensity). Same length.
    phase_info
        Dict with ``a``, ``b``, ``c`` (Å) and ``symmetry`` (Bravais letter /
        centering, e.g. ``'F'``); optional ``alpha``/``beta``/``gamma`` (deg,
        default 90), ``hklMax`` (default 6), and ``tie`` — which lattice axes
        the grid search moves together: ``'abc'`` (cubic), ``'ab'``
        (tetragonal/hexagonal), ``'none'`` (all free). Absent → inferred from
        the initial cell's equalities (the MATLAB scaffold's rule), which
        makes a cubic start that differs in the 4th decimal refine as
        orthorhombic — callers with a known crystal system should pass it.
    wavelength
        X-ray wavelength (Å); CuKα1 by default.
    max_two_theta
        Upper ``2θ`` cut-off (deg).
    min_two_theta
        Lower ``2θ`` cut-off (deg); reflections below it are neither fit nor
        counted. ``0`` (default) keeps the scaffold's behaviour.
    background
        ``'linear'`` (only linear is implemented, matching the scaffold).
    profile_fwhm
        Fixed pseudo-Voigt FWHM per peak (deg).
    refine_cell
        Refine the lattice parameters (else keep the initial cell).
    max_iter
        Outer grid-search iterations (100 settles the real patterns tried; a
        search that runs out reports ``converged=False``).
    start_search_on
        Also search from a few scaled cells on a broadened profile and keep
        that result only when it fits better than the plain search (a start
        1-2 % off settled in a wrong neighbouring cell before).
    max_reflections, max_design_size
        Optional work caps: refuse (``ValueError``) when the initial cell has
        more reflections in range, or more ``points × reflections`` design
        cells, than this. Each grid-search trial solves that least-squares
        problem, so these bound the run time. ``None`` (default) = no cap.

    Returns
    -------
    dict
        ``cell`` / ``cell_initial`` ``[a b c α β γ]``, ``scale`` (NaN — folded
        into per-peak intensity), ``peaks`` (list of ``hkl``/``two_theta``/``d``/
        ``multiplicity``/``intensity``), ``background``/``model``/``residual``
        ``[N]``, ``rwp``, ``n_peaks``; plus ``rwp_initial`` (R_wp of the
        initial cell — a refinement that ends ABOVE it went the wrong way),
        ``converged`` (the grid step shrank below tolerance rather than
        running out of iterations; always True when ``refine_cell`` is off),
        ``rwp_background`` (R_wp of the linear background alone — a model
        that barely beats it has explained little) and ``tie``.

    Raises
    ------
    ValueError
        No allowed reflection lies in ``(min_two_theta, max_two_theta]`` at
        the initial cell, or the scan has no more points than free parameters
        (peaks + 2 background + refined axes) — both return a fake-perfect
        R_wp from the linear background alone otherwise.
    """
    tt = np.asarray(two_theta, dtype=float).ravel()
    obs = np.asarray(intensity, dtype=float).ravel()
    if tt.size == 0 or obs.size == 0:
        raise ValueError("two_theta and intensity must be non-empty")
    if tt.size != obs.size:
        raise ValueError(
            f"two_theta ({tt.size}) and intensity ({obs.size}) must have the same length."
        )
    if background not in _BACKGROUNDS:
        raise ValueError(f"background must be one of {_BACKGROUNDS}, got {background!r}")

    for field in _REQUIRED_FIELDS:
        if field not in phase_info:
            raise ValueError(f'phase_info is missing required field "{field}".')
    alpha = float(phase_info.get("alpha", 90.0))
    beta = float(phase_info.get("beta", 90.0))
    gamma = float(phase_info.get("gamma", 90.0))
    hkl_max = int(phase_info.get("hklMax", 6))
    symmetry = str(phase_info["symmetry"])
    tie_raw = phase_info.get("tie")
    if tie_raw is not None and tie_raw not in _TIES:
        raise ValueError(f"tie must be one of {_TIES}, got {tie_raw!r}")
    if not min_two_theta < max_two_theta:
        raise ValueError("min_two_theta must be below max_two_theta")
    cell0 = [
        float(phase_info["a"]),
        float(phase_info["b"]),
        float(phase_info["c"]),
        alpha,
        beta,
        gamma,
    ]

    def compute_peaks(cell: list[float]) -> list[dict[str, Any]]:
        ps = plane_spacings(
            cell[0],
            b=cell[1],
            c=cell[2],
            alpha=cell[3],
            beta=cell[4],
            gamma=cell[5],
            centering=symmetry,
            max_hkl=hkl_max,
            lambda_=wavelength,
        )
        peaks: list[dict[str, Any]] = []
        for hkl, d, tth, mult in zip(
            ps["hkl"], ps["d"], ps["two_theta"], ps["multiplicity"], strict=True
        ):
            if math.isnan(tth) or tth > max_two_theta or tth <= 0 or tth < min_two_theta:
                continue
            peaks.append(
                {"hkl": hkl, "two_theta": tth, "d": d, "multiplicity": mult, "intensity": 0.0}
            )
        return peaks

    def trial_chi2(cell: list[float], fwhm: float = profile_fwhm) -> float:
        peaks = compute_peaks(cell)
        if not peaks:
            return math.inf
        model_y, _bg, _peak_i = _build_model(peaks, tt, obs, fwhm)
        resid = model_y - obs
        return float(np.sum(resid**2))

    if tie_raw is None:
        tol_eq = 1e-4
        if abs(cell0[0] - cell0[1]) < tol_eq:
            tie = "abc" if abs(cell0[1] - cell0[2]) < tol_eq else "ab"
        else:
            tie = "none"
    else:
        tie = str(tie_raw)
    # A tied axis starts equal to a, whatever the caller typed for it.
    if tie in ("abc", "ab"):
        cell0[1] = cell0[0]
    if tie == "abc":
        cell0[2] = cell0[0]

    peaks0 = compute_peaks(cell0)
    if not peaks0:
        raise ValueError(
            f"No allowed reflections between {min_two_theta:g} and {max_two_theta:g} deg 2theta "
            "for this cell, centering and wavelength."
        )
    if max_reflections is not None and len(peaks0) > max_reflections:
        raise ValueError(
            f"{len(peaks0)} reflections in range exceeds the limit of {max_reflections}; "
            "refine over a narrower 2theta range."
        )
    if max_design_size is not None and tt.size * len(peaks0) > max_design_size:
        raise ValueError(
            f"{tt.size} points x {len(peaks0)} reflections is too large to refine "
            f"(limit {max_design_size}); use a narrower 2theta range or a coarser scan."
        )
    n_free = 0 if not refine_cell else {"abc": 1, "ab": 2, "none": 3}[tie]
    n_params = len(peaks0) + 2 + n_free
    if tt.size <= n_params:
        raise ValueError(
            f"The scan has {tt.size} points but the fit has {n_params} free parameters "
            f"({len(peaks0)} reflections + 2 background + {n_free} cell); "
            "use a finer or wider scan."
        )

    # ── Adaptive grid search around the initial cell ────────────────────────
    cell_refined = list(cell0)
    converged = True
    iterations = 0
    start_searched = False
    if refine_cell:
        cell_fine, converged, iterations = descend(trial_chi2, cell0, tie, max_iter)
        cell_refined = cell_fine
        if start_search_on:
            seed = start_search(
                [partial(trial_chi2, fwhm=m * profile_fwhm) for m in _BROADENING],
                cell0,
                tie,
                max_iter,
            )
            cell_alt, conv_alt, it_alt = descend(trial_chi2, seed, tie, max_iter)
            # Never worse than the plain search from the given start.
            if trial_chi2(cell_alt) < trial_chi2(cell_fine) * (1.0 - 1e-6):
                cell_refined, converged, iterations = cell_alt, conv_alt, it_alt
                start_searched = True

    # ── Final model on the refined cell ─────────────────────────────────────
    peaks = compute_peaks(cell_refined)
    model_y, bg, peak_i = _build_model(peaks, tt, obs, profile_fwhm)
    residual = obs - model_y

    rwp = _rwp(obs, residual)
    if refine_cell:
        model0, _bg0, _pi0 = _build_model(peaks0, tt, obs, profile_fwhm)
        rwp_initial = _rwp(obs, obs - model0)
    else:
        rwp_initial = rwp
    bg_only, _bg, _none = _build_model([], tt, obs, profile_fwhm)
    rwp_background = _rwp(obs, obs - bg_only)

    for k, pk in enumerate(peaks):
        pk["intensity"] = float(peak_i[k]) if k < peak_i.size else 0.0

    return {
        "cell": cell_refined,
        "cell_initial": cell0,
        "scale": float("nan"),  # folded into per-peak intensity (scaffold)
        "peaks": [{**p, "hkl": _textbook_hkl(p["hkl"], cell_refined, symmetry)} for p in peaks],
        "background": bg,
        "model": model_y,
        "residual": residual,
        "rwp": rwp,
        "rwp_initial": rwp_initial,
        "rwp_background": rwp_background,
        "converged": converged,
        "iterations": iterations,
        "start_searched": start_searched,
        "tie": tie,
        "n_peaks": len(peaks),
    }


def _rwp(obs: NDArray[np.float64], residual: NDArray[np.float64]) -> float:
    """``R_wp = sqrt(Σ w·resid² / Σ w·obs²)`` with Poisson-like ``w = 1/max(I, 1)``."""
    weights = 1.0 / np.maximum(obs, 1.0)
    num = float(np.sum(weights * residual**2))
    den = float(np.sum(weights * obs**2))
    return math.sqrt(num / den) if den > 0 else float("nan")


def _textbook_hkl(hkl: list[int], cell: list[float], centering: str) -> list[int]:
    """(2 0 0), not the equivalent (0 0 2), where the refined cell is cubic or hexagonal."""
    a, b, c, al, be, ga = cell
    same_ab = math.isclose(a, b, rel_tol=1e-9)
    if al != 90.0 or be != 90.0 or not same_ab:
        return hkl
    cen = centering.upper()
    if ga == 90.0 and math.isclose(a, c, rel_tol=1e-9):
        return conventional_hkl(hkl, "cubic", None)
    if ga == 120.0:
        return conventional_hkl(
            hkl, "hexagonal", lambda h, k, ll: _centering_allowed(h, k, ll, cen)
        )
    return hkl


def _build_model(
    peaks: list[dict[str, Any]],
    two_theta: NDArray[np.float64],
    intensity: NDArray[np.float64],
    profile_fwhm: float,
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    """Fit peak intensities + a linear background by least-squares (``buildModel``).

    Each peak is a fixed-FWHM 50–50 pseudo-Voigt column; the background basis is
    ``[1, 2θ]``. Solves ``[peaks | bg] · x = I`` with peak intensities ``≥ 0``.
    """
    n_pk = len(peaks)
    bg_basis = np.column_stack([np.ones_like(two_theta), two_theta])
    if n_pk == 0:
        bg_coeff, *_ = np.linalg.lstsq(bg_basis, intensity, rcond=None)
        bg_only = np.asarray(bg_basis @ bg_coeff, dtype=float)
        return bg_only, bg_only, np.zeros(0, dtype=float)

    w = profile_fwhm / 2.0
    basis = np.zeros((two_theta.size, n_pk), dtype=float)
    for k, pk in enumerate(peaks):
        dx = two_theta - pk["two_theta"]
        lorentz = 1.0 / (1.0 + (dx / w) ** 2)
        gauss = np.exp(-0.5 * (dx / (w / math.sqrt(2.0 * math.log(2.0)))) ** 2)
        basis[:, k] = 0.5 * lorentz + 0.5 * gauss

    design = np.column_stack([basis, bg_basis])
    coeffs, *_ = np.linalg.lstsq(design, intensity, rcond=None)
    if np.any(coeffs[:n_pk] < 0.0):
        coeffs = _solve_nonnegative(basis, bg_basis, intensity)

    peak_intensity = np.asarray(coeffs[:n_pk], dtype=float)
    bg_coeff = coeffs[n_pk:]
    bg = np.asarray(bg_basis @ bg_coeff, dtype=float)
    model_y = np.asarray(basis @ peak_intensity + bg, dtype=float)
    return model_y, bg, peak_intensity


def _solve_nonnegative(
    basis: NDArray[np.float64],
    bg_basis: NDArray[np.float64],
    intensity: NDArray[np.float64],
) -> NDArray[np.float64]:
    """Least squares with peak intensities ``>= 0`` and a free background.

    Clamping the unconstrained solution is not the same thing: two peaks a
    fraction of a width apart (pseudo-cubic tetragonal cells) solve to a huge
    positive/negative pair, and zeroing only the negative one left the positive
    one in the model (R_wp in the thousands). With the background columns first
    in the QR, the constrained problem splits: NNLS on the lower-right block
    for the peaks, then back-substitution for the background.
    """
    n_bg = bg_basis.shape[1]
    q, r = np.linalg.qr(np.column_stack([bg_basis, basis]))
    z = np.asarray(q.T @ intensity, dtype=float)
    peaks, _norm = nnls(r[n_bg:, n_bg:], z[n_bg:], maxiter=50 * basis.shape[1])
    bg_coeff = np.linalg.solve(r[:n_bg, :n_bg], z[:n_bg] - r[:n_bg, n_bg:] @ peaks)
    return np.asarray(np.concatenate([peaks, bg_coeff]), dtype=float)
