"""Starting values for the SANS form-factor models, from the data.

Pure calc layer. A radius started at a fixed 50 Å can land in a wrong minimum for a
particle of 20 or 200 Å, so the start comes from a Guinier line through the low-Q
end of the data: the sphere radius is sqrt(5/3) Rg, a cylinder's radius comes from a
rod Guinier at higher Q and its length from what is left of Rg, and the scale is set so the model's
Q = 0 intensity equals the fitted I(0). The background is the level of the high-Q tail
when that tail is flat enough to be background. Q is in 1/Å (the models' unit).
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import ArrayLike

from .sans_form_factors import cylinder_intensity, shell_intensity, sphere_intensity
from .sans_guinier import guinier_fit

__all__ = ["SANS_MODELS", "sans_guess"]

SANS_MODELS = ("SANS sphere", "SANS spherical shell", "SANS cylinder")
_Q0 = np.array([1e-9])


def _background(q: np.ndarray, i: np.ndarray) -> float:
    """Level of the high-Q tail when well below the curve (else 0: that tail is still signal)."""
    k = max(3, q.size // 10)
    tail = float(np.median(i[-k:]))
    return tail if 0 < tail < 0.2 * float(np.max(i)) else 0.0


def _guinier(q: np.ndarray, i: np.ndarray, form: str) -> tuple[float, float] | None:
    try:
        r = guinier_fit(q, i, None, form, auto=True)
    except ValueError:
        return None
    return (r["size"], r["i0"]) if r["size"] == r["size"] else None


def _refine_sphere_radius(
    q: np.ndarray, i: np.ndarray, bg: float, r0: float, contrast: float
) -> float:
    """Best radius on a grid around the Guinier estimate (relative misfit, scale solved each time).

    A Guinier radius from a few low-Q points can be 20 % off, and the sphere's fringes then
    trap a fit in a neighbouring minimum; a scan over 0.6 to 1.5 times the estimate is cheap."""
    net = i - bg
    best, best_cost = r0, math.inf
    for r in r0 * np.geomspace(0.6, 1.5, 61):
        m = sphere_intensity(q, 1.0, float(r), contrast, 0.0, 0.0)
        w = 1.0 / np.maximum(i, 1e-300) ** 2
        s = float(np.sum(w * m * net) / np.sum(w * m * m))
        if s <= 0:
            continue
        cost = float(np.sum(w * (s * m + bg - i) ** 2))
        if cost < best_cost:
            best, best_cost = float(r), cost
    return best


def sans_guess(model: str, x: ArrayLike, y: ArrayLike, p0: list[float]) -> list[float]:
    """``p0`` with the size, scale and background replaced by estimates from ``(x, y)``."""
    q = np.asarray(x, dtype=float).ravel()
    i = np.asarray(y, dtype=float).ravel()
    order = np.argsort(q)
    q, i = q[order], i[order]
    ok = np.isfinite(q) & np.isfinite(i) & (q > 0)
    q, i = q[ok], i[ok]
    if q.size < 8:
        return p0
    out = list(p0)
    bg = _background(q, i)
    net = i - bg
    pos = net > 0
    low = _guinier(q[pos], net[pos], "sphere") if pos.sum() >= 8 else None
    if low is None:
        out[-1] = bg
        return out
    rg, i0 = low
    out[-1] = bg
    if model == "SANS sphere":
        out[1] = _refine_sphere_radius(q, i, bg, math.sqrt(5.0 / 3.0) * rg, p0[2])
        unit = float(sphere_intensity(_Q0, 1.0, out[1], p0[2], 0.0, 0.0)[0])
    elif model == "SANS spherical shell":
        total = math.sqrt(5.0 / 3.0) * rg
        out[2] = 0.25 * total
        out[1] = total - out[2]
        unit = float(shell_intensity(_Q0, 1.0, out[1], out[2], p0[3], p0[4], 0.0)[0])
    else:
        rod = _guinier(q[pos], net[pos] * 1.0, "rod")
        radius = math.sqrt(2.0) * rod[0] if rod is not None else 0.5 * rg
        radius = min(radius, math.sqrt(2.0) * rg)
        out[1] = radius
        out[2] = math.sqrt(max(12.0 * (rg * rg - 0.5 * radius * radius), (2.0 * radius) ** 2))
        unit = float(cylinder_intensity(_Q0, 1.0, out[1], out[2], p0[3], 0.0)[0])
    if unit > 0 and i0 > 0:
        out[0] = i0 / unit
    return out
