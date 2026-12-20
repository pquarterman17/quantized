"""The two branches of a loop give a size and a shift, not a mean of absolute values.

Pure calc layer. For a quantity read on both branches (the crossings of M = 0 for the
coercivity, of H = 0 for the remanence, the two saturation levels), the size is HALF THE
DISTANCE between the two values and the shift is their MIDPOINT. The mean of the absolute
values equals the size only while the two have opposite signs; once a loop is shifted by
more than its coercivity (exchange bias) both crossings sit on one side and the "mean"
becomes the shift itself (+100 % at a shift of twice Hc).
"""

from __future__ import annotations

import math

__all__ = ["half_and_mid", "resolution_notes"]

_NAN = float("nan")


def _g(v: float) -> str:
    return f"{v:.0f}" if v >= 10 else f"{v:.2g}"


def half_and_mid(a: float, b: float) -> tuple[float, float]:
    """``(half the distance, midpoint)`` of two branch values; NaN unless both are finite."""
    if not (math.isfinite(a) and math.isfinite(b)):
        return _NAN, _NAN
    return abs(a - b) / 2.0, (a + b) / 2.0


def resolution_notes(
    hc_half: float, spacing: tuple[float, float], unit: str = ""
) -> tuple[float, list[str]]:
    """Uncertainty of Hc from the field spacing at the two crossings, and a note when it matters.

    Each crossing is interpolated between two readings ``s`` apart, so it is known to about
    ``s / 2``; half the distance of two crossings is known to ``(s_a + s_d) / 4``. The note
    appears when that is a sizeable part of Hc itself.
    """
    finite = [s for s in spacing if math.isfinite(s)]
    if not finite or not math.isfinite(hc_half):
        return _NAN, []
    s_a, s_d = (spacing[0] if math.isfinite(spacing[0]) else 0.0, spacing[1] if math.isfinite(spacing[1]) else 0.0)  # noqa: E501
    err = (s_a + s_d) / 4.0
    wide = max(finite)
    unit_s = f" {unit}" if unit else ""
    notes: list[str] = []
    if wide > 0 and hc_half > 0 and err > 0.25 * hc_half:
        notes.append(
            f"The field readings at the crossing are about {_g(wide)}{unit_s} apart, "
            f"so Hc is only known to about {_g(err)}{unit_s} ({err / hc_half * 100:.0f}% of Hc)."
        )
    return err, notes
