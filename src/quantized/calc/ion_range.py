"""Ion-implant projected range (LSS theory), split out of
:mod:`quantized.calc.thin_film` to keep that module under the repo's
500-line god-module ceiling (headroom for :func:`quantized.calc.thin_film.sauerbrey`).
A cohesive, self-contained unit — ZBL/LSS stopping theory is a distinct
topic from the surrounding deposition/growth/metrology cards.

Re-exported by :mod:`quantized.calc.thin_film` — import it from there
(``from quantized.calc.thin_film import projected_range``); this module's
own path also works.
"""

from __future__ import annotations

import math
from typing import Any

from scipy.integrate import quad

from quantized.calc import element_data
from quantized.calc.constants import constants

__all__ = ["projected_range"]

_A_SCREEN = 0.4685  # 0.8854 a0 (Å)
_E2_EV_A = 14.3996  # e^2 / (4 pi eps0) in eV Å

# Where the estimate has been compared with SRIM-order range tables (B, P, As,
# Sb, Ar and Ga in Si). Outside it the result carries a different warning.
_E_MIN_KEV, _E_MAX_KEV = 10.0, 200.0
_MIN_ION_MASS = 10.0  # boron; H, He, Li, Be travel nearly straight
_MIN_MASS_RATIO = 1.0 / 3.0  # M1/M2, for the 1 + M2/(3 M1) projection
_MIN_TARGET_MASS = 20.0  # lighter targets (Be, C, O ...) are unchecked


def _range_problems(m1: float, m2: float, energy: float) -> list[str]:
    """Why this input is outside the checked range (empty when inside it)."""
    problems = []
    if not _E_MIN_KEV <= energy <= _E_MAX_KEV:
        problems.append(f"energy outside {_E_MIN_KEV:g}-{_E_MAX_KEV:g} keV")
    if m1 < _MIN_ION_MASS:
        problems.append("ion lighter than boron")
    elif m1 / m2 < _MIN_MASS_RATIO:
        problems.append("ion much lighter than the target atom")
    if m2 < _MIN_TARGET_MASS:
        problems.append("light target")
    return problems


def projected_range(ion: str, target: str, energy: float) -> dict[str, Any]:
    """Ion projected range + straggle via simplified LSS theory.

    Nuclear stopping (Kr-C/WHB analytic fit with Lindhard screening, as used
    by Yamamura) plus Lindhard-Scharff electronic stopping, integrated from
    ``energy`` down to zero to give the path length, then converted to the
    projected range with ``Rp = R/(1 + M2/(3 M1))``. Straggle is the Lindhard
    estimate ``ΔRp ≈ (2/3)·Rp·√(M1·M2)/(M1+M2)``. Target atomic density comes
    from ``element_data``; elements with no density fall back to 5 g/cm³.

    Validity: roughly ±30 % for ions from boron up (and M1 >= M2/3) at
    10-200 keV, as checked in silicon; use SRIM/TRIM for precise work. Outside
    that it can be wrong by several times or more (a light ion slows mostly on
    electrons and travels nearly straight, so the projection factor is far too
    large: H at 100 keV in Si comes out about 7x short). Such inputs are not
    refused, but ``inRange`` is false and ``warning`` says why.

    Deliberately differs from MATLAB ``projectedRange.m``, whose stopping
    cross-sections had unit errors (Ar 100 keV in Si gave 2e-5 nm, not ~100 nm).

    Args:
        ion: incident-ion symbol (e.g. 'Ar').
        target: target-material symbol (e.g. 'Si').
        energy: ion energy (keV), > 0.

    Returns ``Rp`` and ``deltaRp`` (nm), ``inRange`` and a ``warning`` string.
    """
    if energy <= 0:
        raise ValueError("energy must be positive")

    el_ion = element_data.by_symbol(ion)
    el_target = element_data.by_symbol(target)
    z1 = float(el_ion["Z"])
    m1 = float(el_ion["mass"])
    z2 = float(el_target["Z"])
    m2 = float(el_target["mass"])

    c = constants()
    rho_target = el_target.get("density")
    if rho_target is None or rho_target <= 0:
        rho_target = 5.0  # fallback (g/cm^3)
    n = float(rho_target) * c["NA"] / m2  # atoms/cm^3

    z_screen = z1 ** (2 / 3) + z2 ** (2 / 3)
    a = _A_SCREEN / math.sqrt(z_screen)  # Lindhard screening length (Å)
    eps_per_kev = 32.53 * m2 / (z1 * z2 * (m1 + m2) * math.sqrt(z_screen))
    # reduced -> physical stopping cross-section, eV cm^2 per atom
    # (4π a Z1 Z2 e² M1/(M1+M2); 1 Å² = 1e-16 cm²).
    to_ev_cm2 = 4 * math.pi * a * z1 * z2 * _E2_EV_A * (m1 / (m1 + m2)) * 1e-16
    # Lindhard-Scharff electronic coefficient: s_e(eps) = k sqrt(eps).
    k_e = (
        0.0793
        * z1 ** (2 / 3)
        * math.sqrt(z2)
        * (m1 + m2) ** 1.5
        / (m1**1.5 * math.sqrt(m2) * z_screen**0.75)
    )

    def path_integrand(u: float) -> float:
        # E = u^2 (keV) removes the integrable 1/sqrt(E) singularity at E = 0.
        root = math.sqrt(eps_per_kev) * u
        eps = root * root
        s_n = (3.441 * root * math.log(eps + 2.718)) / (
            1 + 6.355 * root + eps * (6.882 * root - 1.708)
        )
        return float(2 * u * 1e3 / (n * to_ev_cm2 * (s_n + k_e * root)))  # cm per unit u

    path_cm = float(quad(path_integrand, 0.0, math.sqrt(energy))[0])
    rp = path_cm / (1 + m2 / (3 * m1)) * 1e7  # projected range, nm
    delta_rp = (2.0 / 3.0) * rp * math.sqrt(m1 * m2) / (m1 + m2)

    problems = _range_problems(m1, m2, energy)
    warning = "Approximate (±20-30%). Use SRIM for precise work."
    if problems:
        warning = (
            f"OUT OF RANGE ({'; '.join(problems)}): may be wrong by several times or more. "
            "Use SRIM."
        )

    return {
        "Rp": rp,
        "deltaRp": delta_rp,
        "ion": ion,
        "target": target,
        "energy": energy,
        "inRange": not problems,
        "warning": warning,
    }
