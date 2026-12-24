"""Peaks set aside before phase matching: substrate, K-alpha2 copies, user-marked.

Pure calc layer, used by :mod:`quantized.calc.phase_match`. A peak set aside is
never scored, always listed with its reason, and its position HIDES reference lines:
a phase is not blamed for a line that a substrate peak covers.

SUBSTRATE. A named substrate (:mod:`quantized.calc.substrates`, e.g. ``"Si(100)"``)
shows only the orders of its surface plane: ``d = d(hkl) / n`` for every order its
lattice centering allows. Where the substrate record has no centering, the one of its
crystal structure is stated here (``_CENTERING``); with neither, the substrate is
refused rather than given reflections a centred lattice cannot have. Orders a glide or
basis forbids are kept on purpose: Si (200) at 33 deg is forbidden, yet a single crystal
shows it by multiple diffraction. At each
position the strongest peak in the window is set aside (the nearest one when there
are no intensities), ONE per line, so a film peak that sits close to a substrate peak
is still scored. With intensities the weak copies that the same reflection makes at the
source's other lines (K-beta, tungsten L, lambda/2: ``xray_sources.satellite_lines``) are
set aside too, but only below ``SATELLITE_MAX`` of the substrate peak and within half the
window (their position is known from the substrate peak's).

K-ALPHA2. With the K-alpha2 wavelength given, a peak at the computed K-alpha2 position
of another peak is set aside when it is between a quarter and nine tenths of that
peak's intensity (the expected ratio is one half). It needs intensities: position alone
cannot tell a doublet from two lattices.
"""

from __future__ import annotations

import math
import re
from collections.abc import Sequence
from typing import Any

import numpy as np

from quantized.calc.peak_ka2 import Ka2Spec, ka2_center
from quantized.calc.powder_pattern import CENTERING_RULES, hkl_label, reciprocal_metric
from quantized.calc.substrates import get_substrate
from quantized.calc.xray_sources import satellite_lines

__all__ = ["SATELLITE_MAX", "screen_peaks", "substrate_lines"]

#: A satellite of a substrate peak is at most this share of it.
SATELLITE_MAX = 0.05
_KA2_LOW, _KA2_HIGH = 0.25, 0.9
_KA2_WINDOW_DEG = 0.03  # least position window for a K-alpha2 copy, deg 2theta
#: Centering of the substrates whose record has none (no phase-database twin to borrow it from).
_CENTERING = {
    "YSZ": "F",  # cubic fluorite, Fm-3m (No. 225)
    "MgAl2O4": "F",  # spinel, Fd-3m (No. 227)
    "LSAT": "P",  # the 3.868 A pseudocubic perovskite cell the record holds
}


def _surface_plane(orientation: str) -> list[int] | None:
    """'(100)' -> [1, 0, 0]; '(11-20)' -> [1, 1, 0]; 'amorphous' -> None."""
    idx = [int(t) for t in re.findall(r"-?\d", orientation)]
    if len(idx) == 4:
        idx = [idx[0], idx[1], idx[3]]
    return idx if len(idx) == 3 and any(idx) else None


def substrate_lines(name: str, wavelength: float, lo: float, hi: float) -> list[dict[str, Any]]:
    """``{"two_theta", "label", "d"}`` of a substrate's surface-plane orders in the range.

    >>> [r["label"] for r in substrate_lines("Si(100)", 1.5406, 20, 120)]
    ['Si (200)', 'Si (400)', 'Si (600)']
    """
    row = get_substrate(name)
    plane = _surface_plane(str(row["orientation"]))
    if plane is None or row["a"] is None:
        return []
    centering = row["material"].get("centering") or _CENTERING.get(str(row["formula"]))
    if not centering:
        raise ValueError(
            f"substrate {name}: its lattice centering is unknown, so its reflections cannot "
            "be listed; mark its peaks by hand instead"
        )
    metric = reciprocal_metric(row)
    hkl = np.asarray(plane, dtype=np.int64)
    d1 = 1.0 / math.sqrt(float(hkl @ metric @ hkl))
    rule = CENTERING_RULES[str(centering)]
    out: list[dict[str, Any]] = []
    for n in range(1, math.floor(2.0 * d1 / wavelength) + 1):
        plane_n = n * hkl
        if not bool(rule(plane_n[:1], plane_n[1:2], plane_n[2:])[0]):
            continue
        s = n * wavelength / (2.0 * d1)
        if s >= 1.0:
            break
        tt = 2.0 * math.degrees(math.asin(s))
        if lo <= tt <= hi:
            label = f"{row['formula']} {hkl_label(plane_n.tolist())}"
            out.append({"two_theta": tt, "label": label, "d": d1 / n})
    return out


def _nearest(
    tts: Sequence[float], weights: Sequence[float | None], pool: Sequence[int],
    at: float, tols: Sequence[float], extra: float,
) -> int | None:  # fmt: skip
    near = [i for i in pool if abs(tts[i] - at) <= tols[i] + extra]
    if not near:
        return None
    if all(weights[i] is not None for i in near):
        return max(near, key=lambda i: (weights[i] or 0.0, -abs(tts[i] - at)))
    return min(near, key=lambda i: (abs(tts[i] - at), tts[i]))


def screen_peaks(
    tts: Sequence[float],
    weights: Sequence[float | None],
    tols: Sequence[float],
    *,
    wavelength: float,
    lo: float,
    hi: float,
    substrates: Sequence[str] = (),
    marked: Sequence[int] = (),
    ka2_wavelength: float | None = None,
    extra: float = 0.0,
) -> dict[int, str]:
    """``{peak index: reason}`` of every in-range peak that must not be scored.

    ``tols`` is the per-peak window; ``extra`` widens the substrate windows by the
    zero/displacement shift the caller allows.
    """
    pool = [i for i, t in enumerate(tts) if lo <= t <= hi]
    out: dict[int, str] = {}
    for i in marked:
        if not 0 <= i < len(tts):
            raise ValueError(f"excluded peak index {i} is not in the peak list")
        out[i] = "marked by the user"
    if ka2_wavelength is not None:
        spec = Ka2Spec.make(wavelength, ka2_wavelength)
        if spec is None:
            raise ValueError("the K-alpha2 wavelength must be a little longer than the main one")
        by_height = sorted((i for i in pool if weights[i]), key=lambda i: -(weights[i] or 0.0))
        for i in by_height:
            if i in out:
                continue
            at = ka2_center(tts[i], spec)
            for j in by_height:
                ratio = (weights[j] or 0.0) / (weights[i] or 1.0)
                window = max(_KA2_WINDOW_DEG, 0.15 * abs(at - tts[i]))
                if (
                    j not in out and j != i and _KA2_LOW <= ratio <= _KA2_HIGH
                    and abs(tts[j] - at) <= window
                ):  # fmt: skip
                    out[j] = f"Kα2 copy of the peak at {tts[i]:.3f}°"
    for name in substrates:
        parents: list[tuple[int, dict[str, Any]]] = []
        for line in substrate_lines(name, wavelength, lo, hi):
            hit = _nearest(
                tts, weights, [i for i in pool if i not in out], line["two_theta"], tols, extra
            )
            if hit is not None:
                out[hit] = f"substrate {line['label']}"
                parents.append((hit, line))
        for hit, line in parents:
            top = weights[hit]
            if not top:
                continue
            for tag, lam in satellite_lines(wavelength):
                s = lam / (2.0 * line["d"])
                if s >= 1.0:
                    continue
                at = 2.0 * math.degrees(math.asin(s))
                if any(abs(at - other["two_theta"]) <= tols[hit] for _h, other in parents):
                    continue  # lambda/2 of (200) falls on (100): that peak is taken already
                limit = SATELLITE_MAX * top
                weak = [i for i in pool if i not in out and (weights[i] or 0.0) <= limit]
                sat = _nearest(tts, weights, weak, at, [0.5 * t for t in tols], 0.0)
                if sat is not None:
                    out[sat] = f"substrate {line['label']}, {tag}"
    return out
