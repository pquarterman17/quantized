"""The transition-temperature methods, each a named recipe on one smoothed branch.

Pure calc layer. ``Analyzer`` holds one branch (T ascending, M) and its smoothing
operators; ``Analyzer.locate`` runs one named method on a curve ``y`` (the data, or a
noisy copy of it during the error bootstrap) and returns either a ``Point`` or a
``Fail`` that says in words why there is no number.

Methods (the names the field uses):
  steepest     extreme of dM/dT: ferromagnet Tc, midpoint-like for a superconductor
  chi_peak     maximum of the susceptibility (antiferromagnet T_N)
  fisher       maximum of d(chi T)/dT (Fisher 1962; T_N, a little below the chi maximum)
  two_tangent  onset: the tangent at the steepest point meets the line fitted to the
               high-temperature (normal or paramagnetic) side
  sc_step      superconducting step: onset, 50 % midpoint, 10-90 % width, taken against
               the normal-state line above and the shielding plateau below
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray

from quantized.calc.transition_features import Pick, pick_feature, refine_near
from quantized.calc.transition_smoother import (
    MIN_WINDOW_POINTS,
    Operators,
    build_operators,
    median_spacing,
)

__all__ = ["Analyzer", "Fail", "METHOD_LABELS", "Point"]

Method = Literal["steepest", "chi_peak", "fisher", "two_tangent", "sc_step"]
METHOD_LABELS: dict[str, str] = {
    "steepest": "Steepest slope (extreme of dM/dT)",
    "chi_peak": "Peak of the susceptibility",
    "fisher": "Peak of d(χT)/dT (Fisher)",
    "two_tangent": "Onset (two tangents)",
    "sc_step": "Superconducting step",
}
_MIN_BASELINE_POINTS = 8


@dataclass
class Point:
    t: float
    extras: dict[str, float] = field(default_factory=dict)
    sign: int = 0
    fwhm: float = float("nan")
    snr: float = 0.0


@dataclass
class Fail:
    code: str
    reason: str
    rivals: list[tuple[float, float]] = field(default_factory=list)


@dataclass
class _Near:
    """Where the nominal result sat: the bootstrap searches only around it."""

    t: float
    sign: int
    fwhm: float


def _row_norm(a: Any) -> NDArray[np.float64]:
    """Euclidean norm of every row of a sparse matrix: the noise gain of that row's operator."""
    sums = np.asarray(a.multiply(a).sum(axis=1), dtype=float).ravel()
    return np.asarray(np.sqrt(sums), dtype=float)


#: a point this many noise sigmas off the line through its neighbours is isolated
_SPIKE_SIGMAS = 8.0


class Analyzer:
    def __init__(self, t: NDArray[np.float64], m: NDArray[np.float64], sigma: float) -> None:
        self.t, self.m, self.sigma = t, m, float(sigma)
        self.spacing = median_spacing(t)
        #: widens or narrows where the baseline lines are fitted (the error budget varies it)
        self.baseline_scale = 1.0
        self._ops: dict[float, tuple[Operators, dict[str, NDArray[np.float64]]]] = {}

    # -- operators ---------------------------------------------------------------------------------------------  # noqa: E501
    def operators(self, h: float) -> tuple[Operators, dict[str, NDArray[np.float64]]]:
        """Operators for derivative half-width ``h`` and the noise each puts on its curve."""
        key = round(h, 12)
        if key not in self._ops:
            step = min(self.spacing / 2.0, h / 6.0) if self.spacing > 0 else h / 6.0
            n = int(np.clip(np.ceil((self.t[-1] - self.t[0]) / max(step, 1e-12)) + 1, 200, 1500))
            ops = build_operators(self.t, h, np.linspace(self.t[0], self.t[-1], n))
            dz = ops.deriv.multiply(self.t[None, :])
            self._ops[key] = (
                ops,
                {
                    "value": self.sigma * _row_norm(ops.value),
                    "deriv": self.sigma * _row_norm(ops.deriv),
                    "fisher": self.sigma * _row_norm(dz),
                },
            )
        return self._ops[key]

    def narrowest_window(self, method: str, h_max: float, target: float = 12.0) -> float:
        """Narrowest window (K), up to ``h_max``, at which ``method`` still finds its feature.

        The cross-validated window serves the whole curve and is wide for a steep step or a
        sharp cusp: it blurs the feature and moves its position. Narrowing it until the
        feature is only just unambiguous trades that bias for noise. Falls back to ``h_max``.
        """
        h_min = max(self.spacing * (MIN_WINDOW_POINTS - 1) / 2.0, 1e-12)
        if h_max <= h_min:
            return h_max
        cands = np.geomspace(h_min, h_max, 9)
        lo, hi = 0, len(cands) - 1  # cands[hi] is the fallback; look for the first that passes
        while lo < hi:
            mid = (lo + hi) // 2
            r = self.locate(method, self.m, float(cands[mid]))
            if isinstance(r, Point) and r.snr >= target:
                hi = mid
            else:
                lo = mid + 1
        return float(cands[hi])

    # -- helpers -----------------------------------------------------------------------------------------------  # noqa: E501
    def _baseline(
        self, y: NDArray[np.float64], ts: float, fwhm: float, h: float, side: int
    ) -> tuple[float, float] | None:
        """(slope, value at ``ts``) of a line fitted to the flat side: +1 above the transition, -1 below."""  # noqa: E501
        gap = max(1.5 * fwhm, 2.0 * h) * self.baseline_scale
        length = max(3.0 * fwhm, 6.0 * self.spacing) * self.baseline_scale
        if side > 0:
            sel = (self.t >= ts + gap) & (self.t <= ts + gap + length)
            rest = self.t >= ts + gap
        else:
            sel = (self.t <= ts - gap) & (self.t >= ts - gap - length)
            rest = self.t <= ts - gap
        if sel.sum() < _MIN_BASELINE_POINTS:
            sel = rest
            if rest.sum() >= _MIN_BASELINE_POINTS:
                idx = np.flatnonzero(rest)
                sel = np.zeros_like(rest)
                chosen = (
                    idx[: _MIN_BASELINE_POINTS * 2]
                    if side > 0
                    else idx[-_MIN_BASELINE_POINTS * 2 :]
                )
                sel[chosen] = True
        if sel.sum() < _MIN_BASELINE_POINTS:
            return None
        slope, icpt = np.polyfit(self.t[sel] - ts, y[sel], 1)
        return float(slope), float(icpt)

    @staticmethod
    def _cross(
        grid: NDArray[np.float64], f: NDArray[np.float64], level: float, near: float
    ) -> float:
        g = f - level
        idx = np.flatnonzero(np.sign(g[:-1]) * np.sign(g[1:]) < 0)
        if idx.size == 0:
            return float("nan")
        cross = grid[idx] - g[idx] * (grid[idx + 1] - grid[idx]) / (g[idx + 1] - g[idx])
        return float(cross[np.argmin(np.abs(cross - near))])

    # -- the methods -------------------------------------------------------------------------------------------  # noqa: E501
    def _without_spikes(self, y: NDArray[np.float64]) -> NDArray[np.float64] | None:
        """``y`` with isolated points put back on the line through their neighbours, or ``None``
        when there are none. A point is isolated when it leaves that line by many times the
        noise and by more than either neighbour does."""
        if y.size < 5:
            return None
        frac = (self.t[1:-1] - self.t[:-2]) / (self.t[2:] - self.t[:-2])
        line = y[:-2] + frac * (y[2:] - y[:-2])
        res = np.abs(np.r_[0.0, y[1:-1] - line, 0.0])
        near = np.r_[0.0, np.maximum(res[:-2], res[2:]), 0.0]
        bad = (res > _SPIKE_SIGMAS * self.sigma) & (res > 1.5 * near)
        if not bad.any():
            return None
        out = y.copy()
        out[1:-1][bad[1:-1]] = line[bad[1:-1]]
        return out

    def locate(
        self, method: str, y: NDArray[np.float64], h: float, near: Point | None = None
    ) -> Point | Fail:
        """Run ``method`` on ``y``. With ``near`` (a bootstrap pass) only the neighbourhood of
        that result is searched. A susceptibility or Fisher peak must survive the removal of
        isolated points: one bad reading otherwise gave a confident Neel temperature."""
        found = self._locate(method, y, h, near)
        if near is None and method in ("chi_peak", "fisher") and isinstance(found, Point):
            cleaned = self._without_spikes(y)
            if cleaned is not None:
                other = self._locate(method, cleaned, h, None)
                if isinstance(other, Fail) or abs(other.t - found.t) > max(found.fwhm, h):
                    return Fail(
                        "none",
                        "The maximum comes from isolated points that depart from their "
                        "neighbours, not from the curve. No peak is reported.",
                    )
        return found

    def _locate(
        self, method: str, y: NDArray[np.float64], h: float, near: Point | None = None
    ) -> Point | Fail:
        """``locate`` without the isolated-point check."""
        ops, noise = self.operators(h)
        grid = ops.grid
        if method == "chi_peak":
            return self._peak(
                grid, ops.value @ y, noise["value"], h, near, "peak of the susceptibility", y, True
            )
        if method == "fisher":
            return self._peak(
                grid,
                ops.deriv @ (y * self.t),
                noise["fisher"],
                h,
                near,
                "peak of d(χT)/dT",
                y,
                False,
            )
        d = ops.deriv @ y
        if near is None:
            pick = pick_feature(grid, d, noise["deriv"], (1, -1), h)
            if not pick.ok:
                return Fail(pick.code, pick.reason, pick.rivals)
            pt = Point(pick.t, sign=pick.sign, fwhm=pick.fwhm, snr=pick.snr)
        else:
            ts = refine_near(grid, d, near.sign, near.t, max(2.0 * near.fwhm, 3.0 * h))
            if not np.isfinite(ts):
                return Fail("none", "The feature left the search window.")
            pt = Point(ts, sign=near.sign, fwhm=near.fwhm)
        if method == "steepest":
            return pt
        return self._tangent(method, y, ops, d, pt, h, noise["value"])

    def _peak(
        self,
        grid: NDArray[np.float64],
        curve: NDArray[np.float64],
        sig: NDArray[np.float64],
        h: float,
        near: Point | None,
        what: str,
        y: NDArray[np.float64],
        method_is_value: bool,
    ) -> Point | Fail:
        if near is not None:
            t = refine_near(grid, curve, 1, near.t, max(2.0 * near.fwhm, 3.0 * h))
            return (
                Point(t, sign=1, fwhm=near.fwhm)
                if np.isfinite(t)
                else Fail("none", "The peak left the search window.")
            )
        pick: Pick = pick_feature(grid, curve, sig, (1,), h, what=what)
        if not pick.ok:
            return Fail(pick.code, pick.reason, pick.rivals)
        if method_is_value and not self._raw_support(y, pick.t, max(pick.fwhm, 4.0 * self.spacing)):
            return Fail(
                "none",
                "The maximum of the smoothed curve is not there in the data themselves: above a steep step "  # noqa: E501
                "the smoothing overshoots. No peak is reported.",
            )
        return Point(pick.t, sign=1, fwhm=pick.fwhm, snr=pick.snr)

    def _raw_support(self, y: NDArray[np.float64], t0: float, w: float) -> bool:
        """Is the raw data higher at ``t0`` than on both flanks, by more than their averaged noise allows?"""  # noqa: E501
        centre = y[np.abs(self.t - t0) <= w / 2.0]
        left = y[(self.t >= t0 - 2.0 * w) & (self.t <= t0 - w)]
        right = y[(self.t >= t0 + w) & (self.t <= t0 + 2.0 * w)]
        if min(centre.size, left.size, right.size) < 3:
            return False
        gain = float(centre.mean() - max(left.mean(), right.mean()))
        noise = self.sigma * float(np.sqrt(1.0 / centre.size + 1.0 / min(left.size, right.size)))
        return gain > 4.0 * noise

    def _tangent(
        self,
        method: str,
        y: NDArray[np.float64],
        ops: Operators,
        d: NDArray[np.float64],
        pt: Point,
        h: float,
        sig_v: NDArray[np.float64],
    ) -> Point | Fail:
        grid = ops.grid
        ts, fw = pt.t, pt.fwhm
        v = ops.value @ y
        vs, ds = float(np.interp(ts, grid, v)), float(np.interp(ts, grid, d))
        upper = self._baseline(y, ts, fw, h, +1)
        if upper is None:
            return Fail(
                "baseline",
                "There is no flat stretch above the transition to draw the normal-state line through "  # noqa: E501
                "(fewer than 8 rows beyond it). Measure higher in temperature or use the steepest slope.",  # noqa: E501
            )
        a_n, b_n = upper
        if ds == a_n:
            return Fail(
                "baseline", "The tangent is parallel to the normal-state line, so they do not meet."
            )
        onset = ts + (b_n - vs) / (ds - a_n)
        if not (ts - 1e-9 <= onset <= ts + 8.0 * fw):
            return Fail(
                "baseline",
                "The tangent at the steepest point does not meet the line above the transition near it, "  # noqa: E501
                "so no onset is reported.",
            )
        if method == "two_tangent":
            return Point(onset, sign=pt.sign, fwhm=fw, snr=pt.snr)
        lower = self._baseline(y, ts, fw, h, -1)
        if lower is None:
            return Fail(
                "baseline",
                "There is no flat stretch below the transition for the shielding plateau "
                "(fewer than 8 rows under it). Measure lower in temperature.",
            )
        a_s, b_s = lower
        win = (grid >= ts - 4 * fw) & (grid <= ts + 4 * fw)
        g, vg = grid[win], v[win]
        mn = b_n + a_n * (g - ts)
        ms = b_s + a_s * (g - ts)
        den = ms - mn
        if np.any(np.sign(den) != np.sign(den[0])) or abs(
            float(np.interp(ts, g, den))
        ) < 6.0 * float(np.interp(ts, grid, sig_v)):
            return Fail(
                "none",
                "The step between the normal-state line and the plateau is within the noise.",
            )
        f = (vg - mn) / den
        t10, t50, t90 = (self._cross(g, f, lev, ts) for lev in (0.1, 0.5, 0.9))
        if not all(np.isfinite(x) for x in (t10, t50, t90)) or not (t90 <= t50 <= t10):
            return Fail(
                "none",
                "The step does not run cleanly from the normal state to the plateau, so no midpoint is reported.",  # noqa: E501
            )
        return Point(
            t50,
            {"onset": float(onset), "t10": t10, "t90": t90, "width": t10 - t90},
            sign=pt.sign,
            fwhm=fw,
            snr=pt.snr,
        )
