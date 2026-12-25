"""Credible bands for the nuclear, magnetic and angle profiles of a tilted or spin-flip fit.

Pure calc layer, used by :func:`quantized.calc.refl_dream_bands.posterior_bands`. The per-spin
SLD bands of a polarised model hide the part of the magnetisation across the guide field, so a
model that needs the spin matrix engine also gets the three curves of
``calc.refl_magnetic_profile`` as percentile bands over the posterior draws: ``nuclear``,
``magnetic`` and ``angle`` (degrees from the guide field), each ``{lo95, lo68, median, hi68,
hi95}`` on one depth grid per (sample, stack).

The sign of an angle is not fixed by the data (a stack and its mirror image give the same
intensities, ``calc.refl_domain``), so each draw is shown as the mirror image whose first
tilted layer has a positive angle: without that, a posterior that visits both signs would
average to a band around zero that no draw has. The angle band is the percentile over the
draws in which the layer at that depth is magnetic; ``None`` where none of them is.
"""

from __future__ import annotations

import warnings
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_magnetic_profile import profile_curves
from quantized.calc.refl_model import ReflChannel, ReflParams

__all__ = ["MagneticBands", "angle_table_notes"]

_KEYS = ("lo95", "lo68", "median", "hi68", "hi95")
_PERCENTILES = (2.5, 16.0, 50.0, 84.0, 97.5)
# When a column's draws are moved across the +-180 cut (:func:`_one_turn`): their mean unit
# vector is at least this long. Within 2 degrees of 180 the positive side is taken.
_CLUSTERED, _AT_CUT = 0.5, 178.0


def _fold(angle: NDArray[np.float64]) -> NDArray[np.float64]:
    """The mirror image of a stack's angles with the first tilted one positive (NaN = none)."""
    wrapped = 180.0 - (180.0 - angle) % 360.0  # (-180, 180]: antiparallel stays 180
    tilted = np.flatnonzero(np.isfinite(wrapped) & (wrapped % 180.0 != 0.0))
    if tilted.size and wrapped[tilted[0]] < 0:
        return np.asarray(-wrapped, dtype=float)
    return np.asarray(wrapped, dtype=float)


def _one_turn(angles: NDArray[np.float64]) -> NDArray[np.float64]:
    """Each depth's draws within half a turn of their circular mean, so percentiles can be taken:
    draws at 178 and -178 are 4 degrees apart, not 356. A column is touched only if it spans
    more than half a turn AND is clustered (mean resultant length at least ``_CLUSTERED``),
    whatever angle it clusters about; a band can then reach past +-180. A column spread too
    widely to have a centre is left as it is.

    Two modes count as one cluster when their mean vector is that long: equal modes at +-c with
    c above 120 are one cluster about 180 (the band spans both, and the median can fall between
    them, where no draw lies), while with c from 90 to 120 they are left on their two sides."""
    out = angles.copy()
    for j in range(out.shape[1]):
        col = out[:, j]
        have = col[np.isfinite(col)]
        if not have.size or np.ptp(have) <= 180.0:
            continue
        mean = np.mean(np.exp(1j * np.radians(have)))
        centre = float(np.degrees(np.angle(mean)))
        if abs(mean) < _CLUSTERED:
            continue
        if centre < -_AT_CUT:  # +-180 itself: the positive side, the same at every depth
            centre += 360.0
        out[:, j] = col - 360.0 * np.round((col - centre) / 360.0)
    return out


def angle_table_notes(names: list[str], draws: NDArray[np.float64]) -> list[str]:
    """A warning naming the angle parameters (columns of ``draws``) whose draws wrap past the
    +-180 cut: the table's plain percentiles then mix the two ends of the range."""
    wrapped = []
    for name, col in zip(names, draws.T, strict=True):
        if not name.endswith((".mangle", "mix.moment_angle")):
            continue
        turned = _one_turn(col[:, None])
        # Degrees; a stray draw moves a width far less. The central 68% too: draws opposite
        # the cluster (a stuck chain) turn to both ends of it and keep the 95% width.
        if any(np.ptp(np.percentile(col, q)) - np.ptp(np.percentile(turned, q)) > 1.0
               for q in ((2.5, 97.5), (16.0, 84.0))):
            wrapped.append(name)
    if not wrapped:
        return []
    return ["the draws wrap past +-180 degrees, so the table's median and intervals mix the two "
            "ends of the range (set bounds that keep the angle away from their ends, 0 to 360 "
            "near 180, and sample again) for: " + ", ".join(wrapped)]


def _rows(draws: list[NDArray[np.float64]], grid: NDArray[np.float64], z: list[NDArray[np.float64]],
          *, step: bool) -> list[NDArray[np.float64]]:
    out = []
    for zi, yi in zip(z, draws, strict=True):
        if step:  # an angle belongs to its layer: no blending across an interface
            idx = np.clip(np.searchsorted(zi, grid, side="right") - 1, 0, zi.size - 1)
            out.append(yi[idx])
        else:
            out.append(np.interp(grid, zi, yi))
    return out


class MagneticBands:
    """Accumulates the profiles of the draws; :meth:`result` is the response field."""

    def __init__(self) -> None:
        self._draws: dict[tuple[str, int], list[dict[str, Any]]] = {}
        self._names: dict[tuple[str, int], str | None] = {}

    def add(self, stack: ReflStack, params: ReflParams, v: NDArray[np.float64],
            chans: list[ReflChannel], n_points: int) -> None:
        if not stack.matrix:
            return
        for sample in sorted({c.sample for c in chans if c.spin}):
            for k, p in enumerate(profile_curves(stack, params, v, sample, n_points=n_points)):
                self._draws.setdefault((sample, k), []).append(p)
                self._names[(sample, k)] = (None if "stack" not in p else f"stack {k + 1}")

    def result(self) -> list[dict[str, Any]]:
        out = []
        for key in sorted(self._draws):
            draws = self._draws[key]
            zs = [np.asarray(d["z"], dtype=float) for d in draws]
            grid = np.linspace(min(float(z[0]) for z in zs), max(float(z[-1]) for z in zs),
                               max(z.size for z in zs))
            band: dict[str, Any] = {"set": key[0], "z": grid.tolist()}
            if self._names[key]:
                band["stack"] = self._names[key]
            for field in ("nuclear", "magnetic"):
                rows = _rows([np.asarray(d[field], dtype=float) for d in draws], grid, zs,
                             step=False)
                pct = np.percentile(np.vstack(rows), _PERCENTILES, axis=0)
                band[field] = {k: r.tolist() for k, r in zip(_KEYS, pct, strict=True)}
            # The sign is fixed by the layer nearest the AMBIENT (the top of the stack), the far end
            # of the substrate axis the profiles are drawn on.
            ang = []
            for d in draws:
                raw = np.array([np.nan if a is None else a for a in d["angle"]], dtype=float)
                ang.append(_fold(raw[::-1])[::-1])
            stacked = _one_turn(np.vstack(_rows(ang, grid, zs, step=True)))
            with warnings.catch_warnings():  # a column with no magnetic draw is all-NaN: None
                warnings.simplefilter("ignore", RuntimeWarning)
                pct = np.nanpercentile(stacked, _PERCENTILES, axis=0)
            band["angle"] = {k: [None if not np.isfinite(x) else float(x) for x in r]
                             for k, r in zip(_KEYS, pct, strict=True)}
            out.append(band)
        return out
