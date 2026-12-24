r"""Film thickness from Kiessig fringes, with the refraction correction.

Re-exported by ``calc.thin_film`` (split out for the module-size ceiling).

Derivation. In vacuum the wavevector transfer is ``Q = 2·k0·sin θ`` (k0 = 2π/λ).
Parallel momentum is conserved and the film's potential lowers the
perpendicular component to ``k_film² = k_z² − 4π·SLD``. With ``k_z = Q/2`` the
transfer inside the film is ``Q' = √(Q² − Qc²)``, ``Qc² = 16π·SLD`` (Q in Å⁻¹,
SLD in Å⁻²). Waves from the two film faces differ in phase by ``Q'·d``, so
like fringes obey ``Q'_m·d = 2π·m + const``. Subtracting two of them cancels
the constant: ``d = 2π·(m2 − m1) / (Q'_2 − Q'_1)``. Assumes incidence from
vacuum/air and negligible absorption.
"""

from __future__ import annotations

import math
from typing import Any

__all__ = ["kiessig_thickness"]


def kiessig_thickness(
    delta_q: float | None = None,
    *,
    sld: float | None = None,
    qc: float | None = None,
    q1: float | None = None,
    q2: float | None = None,
    delta_m: int = 1,
) -> dict[str, Any]:
    """Film thickness from Kiessig fringes (``kiessigThickness.m``).

    Give either ``delta_q`` or the two positions ``q1``, ``q2``.

    * Spacing only: the kinematic limit ``t = 2π/ΔQ``, which neglects
      refraction and so is accurate well above the critical edge.
    * Positions: ``t = 2π·Δm/(√(Q2² − Qc²) − √(Q1² − Qc²))`` (derivation in
      the module docstring), with Qc from ``sld`` or ``qc``.

    Departure from MATLAB, which returns ``2π/√(ΔQ² − 4Qc²)``: that is not a
    refraction correction (near the edge it is several times too thick).

    Args:
        delta_q: Q-spacing of adjacent fringes (Å⁻¹), > 0.
        sld: film SLD (Å⁻²); may be negative (neutrons) with positions. With
            ``delta_q`` alone it only adds the "not corrected" ``note``.
        qc: critical-edge Q (Å⁻¹); alternative to ``sld``.
        q1: position of the lower fringe (Å⁻¹), above Qc.
        q2: position of the higher fringe of the same kind (Å⁻¹), > q1.
        delta_m: fringe orders between them, ``m2 − m1``, >= 1.

    Returns ``thickness`` (Å), ``thickness_nm``, ``thickness_raw`` (uncorrected),
    ``deltaQ``, ``Qc`` (NaN when uncorrected, or for a negative SLD) and
    ``note``. With positions also ``correction`` (thickness − raw, Å) and
    ``correction_percent`` (of raw).

    >>> round(kiessig_thickness(0.0628)["thickness"], 2)
    100.05
    >>> round(kiessig_thickness(q1=0.1, q2=0.16, qc=0.03)["thickness"], 2)
    101.72
    """
    if delta_m < 1 or delta_m != int(delta_m):
        raise ValueError("delta_m must be a whole number of at least 1")
    if q1 is not None or q2 is not None:
        if q1 is None or q2 is None:
            raise ValueError("give both Q1 and Q2")
        if delta_q is not None:
            raise ValueError("give either deltaQ or Q1 and Q2, not both")
        return _from_positions(q1, q2, int(delta_m), sld, qc)

    if delta_q is None:
        raise ValueError("give deltaQ, or Q1 and Q2")
    if delta_m != 1:
        raise ValueError("delta_m needs Q1 and Q2 (deltaQ is the adjacent-fringe spacing)")
    if delta_q <= 0:
        raise ValueError("deltaQ must be positive")

    edge_given = (sld is not None and sld > 0) or (qc is not None and qc > 0)
    note = (
        "No refraction correction applied: it needs the two fringe positions (Q1, Q2) "
        "and the number of fringes between them, not only the spacing. Thickness is "
        "2*pi/deltaQ, valid well above the critical edge."
        if edge_given
        else ""
    )
    thickness = 2 * math.pi / delta_q
    return {
        "thickness": thickness,
        "thickness_nm": thickness * 0.1,
        "deltaQ": delta_q,
        "Qc": float("nan"),
        "thickness_raw": thickness,
        "note": note,
    }


def _from_positions(
    q1: float, q2: float, delta_m: int, sld: float | None, qc: float | None
) -> dict[str, Any]:
    """Refraction-corrected thickness from two fringe positions."""
    if (sld is None) == (qc is None):
        raise ValueError("Q1 and Q2 need exactly one of SLD or Qc")
    if qc is not None:
        if not (math.isfinite(qc) and qc >= 0):
            raise ValueError("Qc must be finite and not negative")
        qc2_sign, edge = 1.0, qc
    else:
        assert sld is not None
        if not math.isfinite(sld):
            raise ValueError("SLD must be finite")
        qc2_sign, edge = math.copysign(1.0, sld), math.sqrt(16 * math.pi * abs(sld))

    if not (math.isfinite(q1) and math.isfinite(q2) and q1 > 0):
        raise ValueError("Q1 and Q2 must be positive and finite")
    if q2 <= q1:
        raise ValueError("Q2 must be greater than Q1")

    if qc2_sign > 0:
        if q1 <= edge:
            raise ValueError(f"Q1 and Q2 must be above the critical edge Qc = {edge:.6g} 1/A")
        # Factored so that q**2 cannot overflow.
        inside1 = math.sqrt(q1 - edge) * math.sqrt(q1 + edge)
        inside2 = math.sqrt(q2 - edge) * math.sqrt(q2 + edge)
    else:  # negative SLD: Qc^2 < 0, no critical edge
        inside1, inside2 = math.hypot(q1, edge), math.hypot(q2, edge)

    if not inside2 > inside1:
        raise ValueError("Q1 and Q2 are too close to resolve a thickness")
    thickness = 2 * math.pi * delta_m / (inside2 - inside1)
    raw = 2 * math.pi * delta_m / (q2 - q1)
    if not (math.isfinite(thickness) and math.isfinite(raw) and raw > 0):
        raise ValueError("inputs are out of numerical range")
    return {
        "thickness": thickness,
        "thickness_nm": thickness * 0.1,
        "deltaQ": (q2 - q1) / delta_m,
        "Qc": edge if qc2_sign > 0 else float("nan"),
        "thickness_raw": raw,
        "correction": thickness - raw,
        "correction_percent": 100 * (thickness - raw) / raw,
        "note": "",
    }
