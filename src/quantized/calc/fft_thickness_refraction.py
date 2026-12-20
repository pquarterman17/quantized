"""Refraction and the Max thickness limit for the XRD film-thickness fringe fit.

Fringes of a film seen at low Q (reflectivity) are equally spaced in sqrt(Q^2 - Qc^2), not in Q
(``calc.refl_fft_refraction``), so a plain fit reads the film high (by up to
about 10 % when the fringes start near the critical edge). This module decides,
for ``fft_thickness``, whether that can be corrected and says what was done:

- Around a Bragg peak (the fringes the fit used lie above ``LOW_Q``) nothing changes: no
  correction, no remark.
- With the fringes at low Q and a total-reflection plateau and critical edge in the scan
  (``estimate_critical_q``), the fit is repeated on x = sqrt(Q^2 - Qc^2) and that is the thickness;
  the number without the correction is reported next to it. The edge is the DENSEST layer's: under
  a film lighter than its substrate it over-corrects (about -2 %), and the note says the thickness
  then lies between the two numbers.
- With the fringes at low Q and no edge to be found, the plain number stands, flagged as
  uncorrected and high, with Reflectivity FFT named (it takes a critical Q you enter).

It also finds out whether a refusal is only the "Max thickness" limit (:func:`limit_hint`).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.interpolate import PchipInterpolator

from quantized.calc import refl_fft_refraction as refr
from quantized.calc.fft_axis import thickness_limits_nm
from quantized.calc.fft_flanks import Outcome, flank_thickness

__all__ = ["LOW_Q", "Resolved", "flank_on_grid", "limit_hint", "resolve"]

_F = NDArray[np.float64]

LOW_Q = 0.5  # 1/Angstrom. Fringes used above this (2-theta above ~7 deg, Cu) are Bragg-region ones.
# A critical edge is at Q = 4 sqrt(pi rho): 0.03 (Si, X-ray) to 0.08 (the densest metals). A plateau
# "edge" beyond this is not a total-reflection edge.
MAX_QC = 0.15


@dataclass
class Resolved:
    out: Outcome  # the outcome whose thickness (or refusal) is reported
    q: _F  # the sorted axis it was fitted on (Q, or sqrt(Q^2 - Qc^2) when corrected)
    refraction: dict[str, Any]


def flank_on_grid(q_sorted: _F, i_sorted: _F, max_thickness_nm: float) -> Outcome:
    """Pchip onto a uniform axis, then the flank fit."""
    n = q_sorted.size
    q_uniform = np.linspace(float(q_sorted[0]), float(q_sorted[-1]), n)
    i_uniform = np.asarray(PchipInterpolator(q_sorted, i_sorted)(q_uniform), dtype=float)
    return flank_thickness(q_uniform, i_uniform, max_thickness_nm)


def _reported(o: Outcome) -> bool:
    return not o.why and math.isfinite(o.thickness_nm)


def _low_q(o: Outcome) -> bool:
    """True when every stretch the thickness rests on lies at low Q."""
    ok = [f for f in o.fits if f.ok]
    return bool(ok) and all(f.q_hi <= LOW_Q for f in ok)


def _plain_refraction() -> dict[str, Any]:
    return {
        "low_q": False,
        "applied": False,
        "critical_q": None,
        "uncorrected_nm": None,
        "corrected_nm": None,
        "note": "",
    }


def resolve(q_sorted: _F, i_sorted: _F, max_thickness_nm: float) -> Resolved:
    plain = flank_on_grid(q_sorted, i_sorted, max_thickness_nm)
    ref = _plain_refraction()
    qc, found = refr.estimate_critical_q(q_sorted, i_sorted)
    if qc is not None and not 0.0 < qc <= MAX_QC:
        qc, found = None, f"the plateau edge at Q = {qc:.3g} 1/Angstrom is not a critical edge"
    corrected: Outcome | None = None
    x = np.zeros(0)
    if qc is not None:
        x, rr = refr.apply(q_sorted, i_sorted, qc)
        if x.size >= 10 and np.all(np.diff(x) > 0):
            corrected = flank_on_grid(x, rr, max_thickness_nm)
    if corrected is not None and _reported(corrected) and _low_q(corrected):
        ref.update(
            low_q=True,
            applied=True,
            critical_q=qc,
            corrected_nm=corrected.thickness_nm,
            uncorrected_nm=plain.thickness_nm if _reported(plain) else None,
            note=(
                f"Corrected for refraction: the total-reflection plateau ends at Q = {qc:.4f} "
                f"1/Angstrom, so the fringes are equally spaced in sqrt(Q^2 - Qc^2). "
                + (
                    f"Without the correction they give {plain.thickness_nm:.3g} nm "
                    f"({100.0 * (plain.thickness_nm / corrected.thickness_nm - 1.0):+.1f} %). "
                    "The edge is taken as the film's own; if the substrate is denser than the "
                    "film, the edge is the substrate's and the thickness lies between the two."
                    if _reported(plain)
                    else "Without the correction no certain thickness was found."
                )
            ),
        )
        return Resolved(corrected, x, ref)
    if _reported(plain) and _low_q(plain):
        ref.update(low_q=True, uncorrected_nm=plain.thickness_nm, critical_q=qc)
        if qc is not None:
            why = (
                f"A critical edge was found at Q = {qc:.4f} 1/Angstrom, but the fringes after the "
                "correction were not certain."
            )
        else:
            why = f"No critical edge could be found ({found})."
        ref["note"] = (
            f"{why} The thickness is NOT corrected for refraction and reads high at low Q "
            "(up to about 10 % when the fringes start near the critical edge). Reflectivity FFT "
            "corrects it, and takes a critical Q you enter."
        )
        return Resolved(plain, q_sorted, ref)
    return Resolved(plain, q_sorted, ref)


def limit_hint(
    r: Resolved, q_sorted: _F, i_sorted: _F, max_thickness_nm: float
) -> str:
    """When the refusal may only be the Max thickness limit, one sentence saying so; else "".

    Only when the same fit with a higher limit reports a clear thickness ABOVE the limit.
    """
    if _reported(r.out):
        return ""
    hi = thickness_limits_nm(q_sorted)[1]
    if not math.isfinite(hi) or hi <= max_thickness_nm * 1.2:
        return ""
    for limit in (2.0 * max_thickness_nm, min(hi, 5.0 * max_thickness_nm)):
        if limit <= max_thickness_nm * 1.2:
            continue
        again = resolve(q_sorted, i_sorted, min(limit, hi))
        if _reported(again.out) and again.out.thickness_nm > max_thickness_nm:
            t = again.out.thickness_nm
            return (
                f"Max thickness ({max_thickness_nm:g} nm) may be the reason: with the limit at "
                f"{min(limit, hi):.0f} nm the fringes give a clear period of {t:.3g} nm"
                f"{' (corrected for refraction)' if again.refraction['applied'] else ''}. "
                "Raise Max thickness to use it."
            )
    return ""
