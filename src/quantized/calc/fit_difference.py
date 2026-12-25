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

from .fit_covariance import _resolved_step, jtj_covariance
from .fit_scaling import centred_norm, far_offset

__all__ = ["Jacobian", "StepRules", "band_jacobian", "baseline_steps", "careful_covariance",
           "careful_jacobian", "only_round_off",
           "step_rules",
           "whitened_hessian_covariance"]

Arr = NDArray[np.float64]
_EPS = float(np.finfo(float).eps)
_BASELINE = 2.0**11
_AWAY = 2.0**7  # |x| / span from which a step in |p| can be wider than a feature
_CURVED = 2.0**-6  # second / first difference: a derivative error of about 2e-4
_SMOOTH = 2.0**-12  # what a shrunk step aims for: an error below 1e-7
_CURVED_FORWARD = 2.0**-9  # the same for a one-sided difference, whose error is the bend
_LINEAR = 1e-9
_HESSIAN_STEPS = (0.05, 0.0125)  # standard deviations
_HESSIAN_AGREE = 0.03
_DISTINCT = 1e-8  # least independent part of a non-linear column on offset x
_TRIES = 24
_JUMP = 1e4  # a step 8 times narrower lowers the bend of a smooth model 8 to 64 times
_NOISE = 1e5 * _EPS  # an effect this far above round-off gives a usable difference


@dataclass(frozen=True)
class StepRules:
    """``ref``: norm a step's effect is judged against. ``armed``: check curvature.
    ``wide``: x is far from zero, linear parameters get a wide step and the columns
    are normalised before the rank test. ``scaled``: data far from order 1, where a
    step that grew past the parameter itself is checked as well. ``baseline``: y is
    far from zero compared with its spread; linear parameters get a wide step too."""

    ref: float
    full: float
    armed: bool
    wide: bool
    scaled: bool
    baseline: bool


@dataclass
class Jacobian:
    """``jac``, the columns that proved linear, the round-off of each relative to its own
    size, and whether any step was reduced."""

    jac: Arr
    linear: list[bool] = field(default_factory=list)
    noise: list[float] = field(default_factory=list)
    ends: list[tuple[float, float]] = field(default_factory=list)  # offsets differenced
    reduced: bool = False


def _broken(steps: Sequence[tuple[float, float]]) -> bool:
    """Whether the (bend, size of the effect) of successive steps, each 8 times narrower,
    show a model that is not smooth there. The bend of a smooth one falls with its effect.
    At a kink the effect falls alone. A jump has an effect that does not depend on the
    step until the step no longer crosses it, when effect or bend vanish at once. (A bend
    far above 1 is a symmetric effect, a step wider than the whole feature.)"""
    if len(steps) < 2:
        return False
    (bend0, size0), (bend1, size1) = steps[-2:]
    if not (math.isfinite(bend0) and math.isfinite(bend1) and size1 > 0):
        return False
    kink = 6 < size0 / size1 < 12 and bend1 > bend0 / 2 > _CURVED / 4
    steady = len(steps) > 2 and 0.9 < steps[-3][1] / size0 < 1.1
    return kink or bend1 * _JUMP < bend0 < 4 or (steady and size1 * _JUMP < size0)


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
        ref=ref, full=full, wide=wide, scaled=not ordinary,
        baseline=baseline,
        armed=baseline or any(far_offset(x, _AWAY) for x in xs),
    )


def bend(up: Arr, mid: Arr, dn: Arr) -> float:
    """Second over first difference (``inf`` where undefined, 0 without any effect)."""
    first = float(np.linalg.norm(up - dn))
    second = float(np.linalg.norm(up - 2 * mid + dn))
    if not (math.isfinite(first) and math.isfinite(second)):
        return math.inf
    return second / first if first > 0 else (math.inf if second > 0 else 0.0)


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

    def keep(j: int, change: Arr, h: float, ends: tuple[float, float]) -> None:
        out.jac[:, j] = change / h
        out.ends[j] = ends
        effect = float(np.linalg.norm(change))
        out.noise[j] = _EPS * rules.full / effect if effect > 0 else math.inf

    for j, k in enumerate(idx):
        pk, lo, hi = float(p[k]), float(lower[k]), float(upper[k])
        out.linear.append(False)
        out.noise.append(0.0)
        out.ends.append((0.0, 0.0))
        if rules.wide or rules.baseline:
            got = _linear_step(lambda h, k=k: at(k, h), pk, lo, hi, r0, ref)  # type: ignore[misc]
            if got is not None:
                keep(j, *got, (0.0, 0.0))
                out.linear[-1] = True
                continue
        sign = -1.0 if pk + _EPS ** (1 / 3) * max(abs(pk), 1e-300) > hi else 1.0
        h = _resolved_step(resid, p, k, r0, ref, sign)
        # A step grown past the parameter itself (one with next to no effect) is suspect
        # too; ordinary data keep the previous result (design note, section 6).
        check = rules.armed or (rules.scaled and h > abs(pk) > 0)
        one_sided = (pk + h > hi and pk - h >= lo) or (pk - h < lo and pk + h <= hi)
        if one_sided:
            back = pk + h > hi
            keep(j, r0 - at(k, -h) if back else at(k, h) - r0, h, (-h, 0.0) if back else (0.0, h))
            wanted, h = h, min(pk - lo, hi - pk)  # the widest central step the box allows
            if not check or h < 1e-3 * wanted or pk + h == pk:
                continue
            up, dn = at(k, h), at(k, -h)
            size, off = float(np.linalg.norm(up - dn)), (up - dn) / (2 * h) - out.jac[:, j]
            if not size >= floor or not np.linalg.norm(off) * 2 * h > _CURVED * size:
                continue  # unresolved, or the one-sided step was narrow enough
            keep(j, up - dn, 2 * h, (-h, h))
            out.reduced = True
        else:
            up, dn = at(k, h), at(k, -h)
            keep(j, up - dn, 2 * h, (-h, h))
        if not check:
            continue
        # Too wide a step is shrunk well past the first acceptable one, while its effect
        # stays above round-off: these columns must be good enough for the rank test.
        # A model with a kink or a jump there keeps its first step (:func:`_broken`).
        limit, seen = _CURVED, []
        for _ in range(_TRIES):
            now = bend(up, r0, dn)
            size = max(float(np.linalg.norm(up - r0)), float(np.linalg.norm(dn - r0)))
            seen.append((now, size))
            if _broken(seen):
                break
            if limit != _CURVED and (not size >= floor or pk + h == pk):
                if math.isfinite(size) and pk + h != pk:
                    # Hardly any effect at all: the narrowest difference says so, the
                    # over-wide one would invent some.
                    keep(j, up - dn, (pk + h) - (pk - h), (-h, h))
                    out.reduced = True
                break
            if now <= limit:
                if limit == _CURVED:
                    break  # fine as it was
                keep(j, up - dn, (pk + h) - (pk - h), (-h, h))
                out.reduced = True
                if now <= _SMOOTH:
                    break
            limit = _CURVED / 2
            h /= 8
            up, dn = at(k, h), at(k, -h)
    if rules.wide:
        # Far from zero the round-off of the model itself (a phase of 1e6 radians) can exceed
        # that of the data: measure what a column is worth with a second step.
        for j, k in enumerate(idx):
            if not out.linear[j]:
                low, high = (0.6 * e for e in out.ends[j])
                column = (at(k, high) - at(k, low)) / ((p[k] + high) - (p[k] + low))
                out.noise[j] = float(np.linalg.norm(column - out.jac[:, j])
                                     / np.linalg.norm(out.jac[:, j]))
    return out


def _linear_step(
    at: Callable[[float], Arr], pk: float, lo: float, hi: float, r0: Arr, ref: float
) -> tuple[Arr, float] | None:
    """``(change, distance)`` of a central difference wide enough to move the curve by
    ``ref``, for a parameter the model is linear in; else ``None``. The effect sets the
    width, not the value of the parameter, which can be near 0 by chance."""
    h = abs(pk) / 4 or 1e-8
    side = 1.0 if hi - pk >= pk - lo else -1.0
    try:
        for _ in range(8):
            if not lo <= pk + side * h <= hi:
                return None
            up = at(side * h)
            effect = float(np.linalg.norm(up - r0))
            if not effect < ref:
                break
            h *= min(2 * ref / effect, 1e6) if effect > 0 else 1e6
        else:
            return None  # next to no effect at any width
        # Beside a bound: from the parameter itself, tested against the point half way.
        central = lo <= pk - h and pk + h <= hi
        near, mid = (-side * h, 0.0) if central else (0.0, side * h / 2)
        dn, middle = (at(near), r0) if central else (r0, at(mid))
    except (ValueError, ArithmeticError):
        return None  # outside the model's domain
    first = float(np.linalg.norm(up - dn))
    second = float(np.linalg.norm(up - 2 * middle + dn))
    if math.isfinite(first) and first > 0 and second <= _LINEAR * first:
        return up - dn, (pk + side * h) - (pk + near)
    return None


def whitened_hessian_covariance(
    cost: Callable[[Arr], float], x0: Arr, cov: Arr, s2: float, logarithmic: Sequence[bool]
) -> Arr | None:
    """``hessian_covariance`` from second differences along the axes of ``cov`` (the
    Gauss-Newton covariance at ``x0``, same coordinates), a fraction of a standard
    deviation each: well conditioned where the parameters are not. ``None`` where a
    ``logarithmic`` (bounded) coordinate has no finite scale of its own, or where two
    fractions disagree (the valley curves within the step, or round-off rules)."""
    norm = np.sqrt(np.diag(cov))
    if not bool(np.all(np.isfinite(cov))) or not bool(np.all(norm > 0)):
        return None
    if bool(np.any(norm[np.asarray(logarithmic)] > 1)):
        return None  # on its bound, a parameter is unlimited as a logarithm
    lam, vec = np.linalg.eigh(cov / np.outer(norm, norm))
    if not bool(np.all(lam > 0)):
        return None
    axes = norm[:, None] * vec * np.sqrt(lam)
    f0 = cost(x0)
    wide, narrow = (_hessian_along(cost, x0, step * axes, f0) / step**2 for step in _HESSIAN_STEPS)
    if not bool(np.all(np.isfinite(wide))) or not bool(np.all(np.isfinite(narrow))):
        return None
    if not bool(np.all(np.linalg.eigvalsh(narrow) > 0)):
        return None
    first, second = (np.diag(axes @ np.linalg.pinv(h / 2) @ axes.T) for h in (wide, narrow))
    if not bool(np.all(np.abs(first - second) <= _HESSIAN_AGREE * np.abs(second))):
        return None
    try:
        out = axes @ np.linalg.inv(narrow / 2) @ axes.T * s2
    except np.linalg.LinAlgError:  # singular to round-off
        return None
    return np.asarray((out + out.T) / 2, dtype=float)


def _hessian_along(cost: Callable[[Arr], float], x0: Arr, axes: Arr, f0: float) -> Arr:
    """Central second differences of ``cost`` for steps of the columns of ``axes``."""
    n = x0.size
    hess = np.empty((n, n))
    for i in range(n):
        a = axes[:, i]
        hess[i, i] = cost(x0 + a) - 2 * f0 + cost(x0 - a)
        for j in range(i + 1, n):
            b = axes[:, j]
            hess[i, j] = hess[j, i] = (
                cost(x0 + a + b) - cost(x0 + a - b) - cost(x0 - a + b) + cost(x0 - a - b)) / 4
    return hess


def free_covariance(
    resid: Callable[[Arr], Arr], p: Arr, idx: list[int], lb: Arr, ub: Arr, s2: float,
    rules: StepRules, unit: Arr,
) -> tuple[Arr | None, bool]:
    """Covariance of ``p[idx]`` in a solve in ``unit``, and whether the plain Hessian's
    steps cannot be trusted there either (x far from zero, or a reduced step)."""
    got = careful_jacobian(resid, p, idx, lb, ub, rules)
    if rules.wide:
        return careful_covariance(got, s2), True
    if rules.baseline and only_round_off(got):
        return None, got.reduced
    cov, own = jtj_covariance(got.jac, s2), unit[idx]
    if cov is None and bool(np.any(own != 1)):
        # Units apart by 1e12 and more can hide what the caller's units show, too.
        cov = jtj_covariance(got.jac / own, s2)
        cov = None if cov is None else cov / np.outer(own, own)
    return cov, got.reduced


def careful_covariance(got: Jacobian, s2: float) -> Arr | None:
    """``jtj_covariance`` for x far from zero: the columns are brought to unit length
    first, so a slope beside an intercept 1e9 times smaller in effect is not a rank
    deficiency, and non-linear columns must differ by more than their own error."""
    jac = got.jac
    if jac.size == 0 or not np.all(np.isfinite(jac)):
        return None
    norms = np.linalg.norm(jac, axis=0)
    if not np.all(norms > 0):
        return None
    a = jac / norms
    lin = np.asarray(got.linear, dtype=bool)
    if not bool(lin.all()):
        # What the linear columns leave of the others must stand above their measured
        # error, or the errors reported would be noise.
        rest = a[:, ~lin]
        if bool(lin.any()):
            q, _ = np.linalg.qr(a[:, lin])
            rest = rest - q @ (q.T @ rest)
        _, sv, vt = np.linalg.svd(rest, full_matrices=False)
        error = float(np.linalg.norm(vt[-1] * np.asarray(got.noise)[~lin]))
        if not float(sv[-1]) > max(_DISTINCT, 5 * error):
            return None
    _, sv, vt = np.linalg.svd(a, full_matrices=False)
    if sv.size == 0 or sv[-1] <= _EPS * max(jac.shape) * sv[0]:
        return None
    vs = vt.T / sv / norms[:, None]
    return np.asarray(vs @ vs.T * s2, dtype=float)


def only_round_off(got: Jacobian) -> bool:
    """Whether two parameters differ by no more than the round-off of their differences:
    on a large baseline, one effect split over two parameters would look determined."""
    norms = np.linalg.norm(got.jac, axis=0)
    if not np.all(np.isfinite(got.jac)) or not np.all(norms > 0):
        return False
    _, sv, vt = np.linalg.svd(got.jac / norms, full_matrices=False)
    return float(sv[-1]) <= 3 * float(np.linalg.norm(vt[-1] * np.asarray(got.noise)))


def baseline_steps(
    model: Callable[[Arr], Arr], p: Arr, sigma: Arr, y: Arr, steps: Arr
) -> Arr:
    """``steps`` of a band, widened where the curve lies on so large a baseline that a
    step's effect is lost in its round-off (1e-7 of a position near 0).

    Such a step grows until its effect is the geometric mean of the round-off and the
    spread of the curve, where a forward difference is best, or it is 1/1024 of the
    standard error."""
    ok = np.isfinite(y)
    size, spread = float(np.linalg.norm(y[ok])), centred_norm(y[ok], np.ones(int(ok.sum())))
    if not 0 < _BASELINE * spread < size:
        return steps
    out = steps.copy()
    wanted = math.sqrt(_EPS * size * spread)
    for k in map(int, np.flatnonzero(sigma / 1024 > steps)):
        h, most = float(steps[k]), float(sigma[k]) / 1024
        for _ in range(4):
            q = p.copy()
            q[k] += h
            try:
                moved = float(np.linalg.norm((np.asarray(model(q), dtype=float) - y)[ok]))
            except (ValueError, ArithmeticError):
                break  # a strict model: keep the last step that worked
            if not math.isfinite(moved):
                break
            out[k] = h
            if moved >= wanted / 2 or h >= most:
                break
            h = min(most, h * min(max(wanted / max(moved, 1e-300), 2.0), 1e3))
    return out


def band_jacobian(
    model: Callable[[Arr], Arr], x: Arr, p: Arr, sigma: Arr, y: Arr, steps: Arr, forward: Arr
) -> Arr:
    """``forward`` (a band's forward differences, one column per parameter, taken with
    ``steps``) with the columns replaced whose step is wrong for the parameter.

    A step the model curves across (it is wide for a position far from zero, and its
    floor of 1e-10 is wide for a time constant of 1e-9) is shrunk, at the cost of one
    evaluation for each parameter whose step is not small against its standard error.
    No step grows here, so a parameter without effect on the grid keeps a column of
    zeros."""
    out = forward.copy()
    ok = np.isfinite(x) & np.isfinite(y)
    base = y[ok]
    floor = _NOISE * float(np.linalg.norm(base))

    def at(k: int, h: float) -> Arr:
        q = p.copy()
        q[k] += h
        return np.asarray(model(q), dtype=float)

    for k in map(int, np.flatnonzero(sigma > 0)):
        h, column = float(steps[k]), forward[:, k]
        try:
            if h > sigma[k] / 64:
                up, dn = y + column * h, at(k, -h)
                bent = float(np.linalg.norm((up - 2 * y + dn)[ok]))
                if bent > floor or not math.isfinite(bent):
                    column = _shrunk(lambda d, k=k: at(k, d), float(p[k]), h, column,  # type: ignore[misc]
                                     (up, y, dn), ok, floor)
        except (ValueError, ArithmeticError):
            continue  # the model is undefined beside the solution: a band has no bounds
        if bool(np.all(np.isfinite(column[ok]))):
            out[:, k] = column
    return out


def _shrunk(
    at: Callable[[float], Arr], pk: float, h: float, column: Arr,
    values: tuple[Arr, Arr, Arr], ok: NDArray[np.bool_], floor: float,
) -> Arr:
    """``column``, or the central difference of the first narrower step the model does
    not curve across (or that has hardly any effect left)."""
    up, mid, dn = values
    base, first = mid[ok], column
    seen: list[tuple[float, float]] = []
    for i in range(_TRIES):
        size = max(float(np.linalg.norm(up[ok] - base)), float(np.linalg.norm(dn[ok] - base)))
        seen.append((bend(up[ok], base, dn[ok]), size))
        if _broken(seen):
            return first
        if (i and size < floor) or seen[-1][0] <= _CURVED_FORWARD or pk + h / 8 == pk:
            break
        h /= 8
        up, dn = at(h), at(-h)
        column = (up - dn) / ((pk + h) - (pk - h))
    return column
