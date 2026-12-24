"""Difference steps for the fit Jacobian where ``eps^(1/3) |p|`` is the wrong length.

Pure calc layer (docs/fit_scaling_design.md, section 4). ``fit_covariance.
residual_jacobian`` takes steps proportional to ``|p|`` and grows them against
the norm of the data. That is wrong for a narrow line at a large position (the step
is wider than the line), a small signal on a large baseline (the step grows past
the signal) and x far from zero (columns that agree to 1e-10). :func:`step_rules`
says which of these a data set can have; :func:`careful_jacobian` handles them and
otherwise returns exactly what ``residual_jacobian`` does.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from .fit_covariance import _resolved_step
from .fit_scaling import centred_norm, far_offset

__all__ = ["Jacobian", "StepRules", "band_jacobian", "careful_covariance",
           "careful_jacobian", "finely_spaced", "step_rules", "too_wide"]

Arr = NDArray[np.float64]
_EPS = float(np.finfo(float).eps)
_BASELINE = 2.0**11
_FINE = 2.0**10  # |x| / point spacing
_CURVED = 2.0**-6  # second / first difference: a derivative error above 4e-5
_CURVED_FORWARD = 2.0**-9  # the same for a one-sided difference, whose error is half of it
_LINEAR = 1e-9
_TINY = 1e-7  # below it the band's 1e-10 step floor is over 0.1 % of the parameter
_NOISE = 1e5 * _EPS  # an effect this far above round-off gives a usable difference


@dataclass(frozen=True)
class StepRules:
    """``ref``: norm a step's effect is judged against. ``armed``: check curvature.
    ``wide``: x is far from zero, linear parameters get a wide step. ``unit_columns``:
    normalise the columns before the rank test."""

    ref: float
    full: float
    armed: bool
    wide: bool
    unit_columns: bool

    @property
    def active(self) -> bool:
        return self.armed or self.wide or self.unit_columns


@dataclass
class Jacobian:
    """``jac`` with the columns that proved linear and the steps that were reduced."""

    jac: Arr
    linear: list[bool] = field(default_factory=list)
    reduced: dict[int, float] = field(default_factory=dict)  # column -> step


def finely_spaced(x: Arr) -> bool:
    """x reaches more than 2^10 typical point spacings from zero."""
    gaps = np.diff(np.sort(x))
    gaps = gaps[gaps > 0]
    return bool(gaps.size and float(np.max(np.abs(x))) > _FINE * float(np.median(gaps)))


def step_rules(
    data: Sequence[tuple[Arr, Arr, Arr]], ordinary: bool, full: float, gain: float = 1.0
) -> StepRules:
    """Rules for data sets ``(x, y, w)`` whose residuals are multiplied by ``gain``;
    ``full`` is the norm of the weighted data, ``gain`` included."""
    centred = math.sqrt(sum(centred_norm(y, w) ** 2 for _, y, w in data)) * gain
    baseline = 0 < _BASELINE * centred < full
    ref = max(centred, _NOISE / _EPS ** (1 / 3) * full) if baseline else full
    xs = [x[w > 0] for x, _, w in data]
    wide = any(far_offset(x) for x in xs)
    return StepRules(
        ref=ref, full=full, wide=wide, unit_columns=wide or not ordinary,
        armed=baseline or wide or not ordinary or any(finely_spaced(x) for x in xs),
    )


def too_wide(up: Arr, mid: Arr, dn: Arr, limit: float = _CURVED) -> bool:
    """Whether the model curves by more than ``limit`` (second / first difference), or
    is undefined, across a central difference."""
    first = float(np.linalg.norm(up - dn))
    second = float(np.linalg.norm(up - 2 * mid + dn))
    return not (math.isfinite(first) and math.isfinite(second)) or second > limit * first


def careful_jacobian(
    resid: Callable[[Arr], Arr], p: Arr, idx: Sequence[int], lower: Arr, upper: Arr,
    rules: StepRules,
) -> Jacobian:
    """``residual_jacobian`` with the steps ``rules`` allows to change."""
    p = np.asarray(p, dtype=float)
    r0 = np.asarray(resid(p), dtype=float)
    out = Jacobian(np.zeros((r0.size, len(idx))))
    ref = max(float(np.linalg.norm(r0)), rules.ref, float(np.finfo(float).tiny))
    floor = _NOISE * max(rules.full, float(np.linalg.norm(r0)))

    def at(k: int, h: float) -> Arr:
        q = p.copy()
        q[k] += h
        return np.asarray(resid(q), dtype=float)

    for j, k in enumerate(idx):
        pk, lo, hi = float(p[k]), float(lower[k]), float(upper[k])
        out.linear.append(False)
        wide = abs(pk) / 4
        if rules.wide and wide > 0 and lo <= pk - wide and pk + wide <= hi:
            up, dn = at(k, wide), at(k, -wide)
            first = float(np.linalg.norm(up - dn))
            second = float(np.linalg.norm(up - 2 * r0 + dn))
            if math.isfinite(first) and first > 0 and second <= _LINEAR * first:
                out.jac[:, j] = (up - dn) / (2 * wide)
                out.linear[-1] = True
                continue
        sign = -1.0 if pk + _EPS ** (1 / 3) * max(abs(pk), 1e-300) > hi else 1.0
        h = _resolved_step(resid, p, k, r0, ref, sign)
        if pk + h > hi and pk - h >= lo:
            out.jac[:, j] = (r0 - at(k, -h)) / h
            continue
        if pk - h < lo and pk + h <= hi:
            out.jac[:, j] = (at(k, h) - r0) / h
            continue
        up, dn = at(k, h), at(k, -h)
        out.jac[:, j] = (up - dn) / (2 * h)
        if not rules.armed:
            continue
        first_step = h
        while too_wide(up, r0, dn):
            h /= 8
            up, dn = at(k, h), at(k, -h)
            size = max(float(np.linalg.norm(up - r0)), float(np.linalg.norm(dn - r0)))
            if size < floor or pk + h == pk:
                break  # no step is both resolved and narrow: keep the first
        else:
            if h < first_step and bool((up - dn).any()):
                out.jac[:, j] = (up - dn) / (2 * h)
                out.reduced[j] = h
    return out


def careful_covariance(got: Jacobian, s2: float, rules: StepRules) -> Arr | None:
    """``jtj_covariance`` with the columns brought to unit length first, so
    parameters in very different units are not a rank deficiency."""
    jac = got.jac
    if jac.size == 0 or not np.all(np.isfinite(jac)):
        return None
    norms = np.linalg.norm(jac, axis=0)
    if not np.all(norms > 0):
        return None
    a = jac / norms
    lin = np.asarray(got.linear, dtype=bool)
    if rules.wide and not bool(lin.all()):
        # Non-linear columns are good to ~1e-9 only: what the linear ones leave of
        # them must stand above that, or the errors would be noise.
        rest = a[:, ~lin]
        if bool(lin.any()):
            q, _ = np.linalg.qr(a[:, lin])
            rest = rest - q @ (q.T @ rest)
        if float(np.linalg.svd(rest, compute_uv=False)[-1]) <= _LINEAR:
            return None
    _, sv, vt = np.linalg.svd(a, full_matrices=False)
    if sv.size == 0 or sv[-1] <= _EPS * max(jac.shape) * sv[0]:
        return None
    vs = vt.T / sv / norms[:, None]
    return np.asarray(vs @ vs.T * s2, dtype=float)


def band_jacobian(
    model: Callable[[Arr], Arr], x: Arr, p: Arr, sigma: Arr, y: Arr, steps: Arr
) -> Arr | None:
    """The model's Jacobian on a band grid when the forward ``steps`` are wrong for
    it, else ``None``: a parameter and its standard error both tiny, or, on a grid
    far from zero or finely spaced, a step across which the model curves."""
    natural = np.maximum(np.abs(p), sigma)
    wrong = bool(np.any((sigma > 0) & (natural > 0) & (natural < _TINY)))
    rules = step_rules([(x, y, np.ones(x.size))], False, float(np.linalg.norm(y)))
    if not wrong and (far_offset(x) or finely_spaced(x)):
        for k in np.flatnonzero(sigma > 0):
            up, dn = p.copy(), p.copy()
            up[k] += steps[k]
            dn[k] -= steps[k]
            high, low = model(up), model(dn)
            if too_wide(high, y, low, _CURVED_FORWARD) and not (
                float(np.linalg.norm(high - 2 * y + low)) <= _NOISE * rules.full
            ):
                wrong = True
                break
    if not wrong:
        return None
    open_box = np.full(p.size, math.inf)
    jac = careful_jacobian(model, p, range(p.size), -open_box, open_box, rules).jac
    return jac if bool(np.all(np.isfinite(jac))) else None
