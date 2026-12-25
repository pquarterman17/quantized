"""RSM strain & relaxation analysis. Port of MATLAB ``fitting.rsmStrain``.

Given the reciprocal-space peak centres of a substrate and an epitaxial film
(from a reciprocal-space map — see ``io/xrdml`` 2D + ``calc/qspace``), compute
the in-plane / out-of-plane strain and the relaxation.

Theory (no Miller indices needed — the absolute scale cancels in the ratios):
for a fixed (hkl), ``|Q| = 2*pi/a`` so the real-space lattice parameter is
inversely proportional to Q. The in-plane lattice ``a_par ~ 1/Qx`` and the
out-of-plane ``a_perp ~ 1/Qz``, hence::

    eps_parallel = (a_film_par - a_sub_par) / a_sub_par = Qx_sub/Qx_film - 1
    eps_perp     = (a_film_perp - a_sub_perp) / a_sub_perp = Qz_sub/Qz_film - 1

Relaxation is the fraction of the in-plane lattice mismatch the film has
released, defined on LATTICE PARAMETERS (e.g. Birkholz, *Thin Film Analysis by
X-Ray Scattering*, 2006)::

    R = (a_film_par - a_sub_par) / (a_bulk_par - a_sub_par)   # 0 strained, 1 relaxed
      = (Qx_film - Qx_sub) / (Qx_bulk - Qx_sub) * Qx_bulk / Qx_film

The MATLAB function omits the last factor (linear in Qx), which agrees only at
the two end points.

The returned ``a_*_parallel`` / ``a_*_perp`` are ``2*pi/|Qx|`` and ``2*pi/|Qz|``,
NOT lattice parameters: a lattice parameter is ``|(h,k,l) component| * 2*pi/|Q|``
and needs the reflection's Miller indices, which this function does not have.
Only their ratios (the strains) are meaningful.

Pure calc layer — no fastapi/pydantic. Same outputs as the MATLAB function.
"""

from __future__ import annotations

import math
import sys
from typing import Any

__all__ = ["rsm_strain"]

# Machine epsilon floor for |Qx| (matches MATLAB's ``max(abs(Qx), eps)`` guard
# so a symmetric reflection with Qx == 0 gives a finite nominal lattice).
_EPS = sys.float_info.epsilon

# How far a peak must sit from the surface normal before its Qx means anything.
#
# A peak's tilt is atan(|Qx|/|Qz|). Two things put a peak a little off the
# normal without the reflection being asymmetric: a substrate offcut (mostly
# under 1 deg, vicinal wafers up to a few deg) and a sample that is not
# aligned to the normal. Both rotate the substrate AND the film peak by about
# the same angle, so Qx_sub/Qx_film then measures |Q_sub|/|Q_film|, not an
# in-plane strain. A genuinely asymmetric reflection is chosen to be far from
# the normal: perovskite (103) 18.4 deg, (113) 25.2, (104) 14.0, (105) 11.3,
# GaN (10-15) 20.6, Si (224) 35.3; the shallowest in common use, (1 0 10)
# of GaN, is 10.6 deg.
#
# Two limits follow from that:
#   - below _QX_DEGENERACY_RATIO = tan(0.5 deg) the in-plane strain is refused.
#     Checked against the real files: epytaxy_rsm.xrdml (symmetric (00L)) fits
#     0.005-0.01 deg, xrayutilities_rsm_pixcel.xrdml (symmetric, shared tilt of
#     0.27 deg on both peaks) printed a 2.45 % in-plane strain that was only a
#     0.02 deg difference of two peak centres. 0.5 deg is above both and still
#     below the 0.5-0.7 deg of the repo's synthetic asymmetric fixtures
#     (calc_rsm.json), which stay as they are.
#   - between 0.5 and _QX_TILT_RATIO = tan(3 deg) the number is returned but
#     flagged: a tilt of up to 1 deg from an offcut is common there and the
#     app cannot tell it from a real offset. Above 3 deg, three times the
#     usual offcut and well under any real asymmetric reflection, it is trusted.
_QX_DEGENERACY_RATIO = math.tan(math.radians(0.5))  # ~8.73e-3
_QX_TILT_RATIO = math.tan(math.radians(3.0))  # ~5.24e-2


def _qx_degenerate(qx: float, qz: float) -> bool:
    """True if ``qx`` is indistinguishable from zero relative to ``qz``."""
    return abs(qx) < _QX_DEGENERACY_RATIO * abs(qz)


def rsm_strain(
    q_sub: tuple[float, float],
    q_film: tuple[float, float],
    *,
    bulk: tuple[float, float] | None = None,
) -> dict[str, Any]:
    """Strain + relaxation from a substrate/film peak pair in an RSM.

    Args:
        q_sub: substrate peak centre ``(Qx, Qz)`` in reciprocal space (Ang^-1).
        q_film: film peak centre ``(Qx, Qz)`` (Ang^-1).
        bulk: optional bulk (relaxed) film position ``(Qx, Qz)``; enables the
            relaxation calculation. When omitted, ``relaxation`` is NaN.

    Returns a dict with ``eps_parallel``, ``eps_perp``, ``a_sub_parallel``,
    ``a_sub_perp``, ``a_film_parallel``, ``a_film_perp``, ``relaxation``,
    ``warnings``.

    ``eps_parallel`` is NaN whenever either peak is less than 0.5 deg from
    the surface normal (``|Qx|/|Qz|`` below ``_QX_DEGENERACY_RATIO``, see its
    comment for the limit and the data behind it), and carries a warning when
    either is between 0.5 and 3 deg, where a substrate offcut or sample tilt
    looks the same as a real offset. This covers the exact-symmetric case (``Qx == 0``) and,
    critically, the far more common *near*-symmetric case: a fitted peak
    whose ``Qx`` is nonzero only because of fit-centroid noise, not because
    the reflection is genuinely asymmetric. ``eps_parallel = Qx_sub/Qx_film -
    1`` computed from two such noise-dominated numbers is not a physical
    strain (it can read as tens of percent -- past any real material's
    fracture limit -- from Qx values each barely above the noise floor).
    When degenerate, a human-readable reason is appended to ``warnings`` so
    callers (the RSM panel) can say *why*, not just print a blank.
    ``relaxation`` is built from the same Qx values and is NaN with it; it is
    also NaN (with a warning) for a ``bulk`` position within 0.5 deg of the
    surface normal.
    ``eps_perp`` is unaffected -- it depends only on ``Qz``, which is
    well-conditioned for any real reflection. Raises ``ValueError`` if
    either ``Qz`` is zero.
    """
    qx_sub, qz_sub = float(q_sub[0]), float(q_sub[1])
    qx_film, qz_film = float(q_film[0]), float(q_film[1])

    if qz_sub == 0 or qz_film == 0:
        raise ValueError(
            f"Qz must be non-zero for both peaks (got sub={qz_sub:.4g}, film={qz_film:.4g})"
        )

    warnings: list[str] = []

    # Strain via Q ratios (no Miller indices required). eps_parallel needs a
    # genuinely asymmetric reflection for BOTH peaks -- either one being
    # degenerate makes the ratio noise/noise or genuine/noise, neither of
    # which is a measurement (see _QX_DEGENERACY_RATIO docstring above).
    if _qx_degenerate(qx_sub, qz_sub) or _qx_degenerate(qx_film, qz_film):
        eps_par = math.nan
        warnings.append(
            "eps_parallel: substrate/film reflection is symmetric or near-symmetric "
            f"(|Qx|/|Qz| below tan(0.5 deg) ~= {_QX_DEGENERACY_RATIO:.2e} for at least "
            "one peak) -- in-plane strain is not measurable from this reflection. "
            "Use a genuinely asymmetric reflection (substantial Qx) for eps_parallel."
        )
    else:
        eps_par = qx_sub / qx_film - 1
        tilt = min(abs(qx_sub / qz_sub), abs(qx_film / qz_film))
        if tilt < _QX_TILT_RATIO:
            warnings.append(
                "eps_parallel: a peak is only "
                f"{math.degrees(math.atan(tilt)):.2f} deg from the surface normal, within the "
                "tilt a substrate offcut or sample misalignment gives both peaks; the "
                "in-plane strain may be that tilt. Use a reflection more than 3 deg off the "
                "normal."
            )
    eps_perp = qz_sub / qz_film - 1

    # 2*pi/|Qx| and 2*pi/|Qz| -- not lattice parameters (that needs hkl); ratios only.
    two_pi = 2.0 * math.pi
    a_sub_par = two_pi / max(abs(qx_sub), _EPS)
    a_sub_perp = two_pi / abs(qz_sub)
    a_film_par = two_pi / max(abs(qx_film), _EPS)
    a_film_perp = two_pi / abs(qz_film)

    # Relaxation (only when a bulk position is supplied).
    relaxation = math.nan
    if bulk is not None and not math.isnan(eps_par):  # same Qx, same degeneracy
        # R = (a_film - a_sub)/(a_bulk - a_sub) with a_par ~ 1/Qx.
        qx_bulk = float(bulk[0])
        denom = qx_bulk - qx_sub
        if qx_bulk == 0 or _qx_degenerate(qx_bulk, float(bulk[1])):
            warnings.append(
                "relaxation: the bulk position is symmetric or near-symmetric, so it "
                "has no in-plane lattice parameter."
            )
        elif denom != 0:
            # Two ratios, not two products: Q*Q can overflow or underflow.
            relaxation = (qx_film - qx_sub) / denom * (qx_bulk / qx_film)

    return {
        "eps_parallel": eps_par,
        "eps_perp": eps_perp,
        "a_sub_parallel": a_sub_par,
        "a_sub_perp": a_sub_perp,
        "a_film_parallel": a_film_par,
        "a_film_perp": a_film_perp,
        "relaxation": relaxation,
        "warnings": warnings,
    }
