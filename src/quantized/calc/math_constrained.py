"""Minimise (or maximise) an expression under equality / inequality constraints.

The objective and every constraint are text in the fit-equation language
(:mod:`quantized.calc.math_relations`): constraints are ``lhs = rhs``,
``lhs <= rhs`` or ``lhs >= rhs``. Every free name that is not in ``constants``
is an unknown; ``guess`` gives the starting value of each (a name with finite
bounds and no guess starts at the middle of its bounds). ``bounds`` are
optional and may cover only some unknowns. ``method`` is SLSQP or
trust-constr (scipy). Each start is solved twice, as typed and with unknowns and
values rescaled to order one, so that the size of the numbers does not decide
where the search stops. A reported success is then checked by restarting SLSQP from it,
up to ``RESTARTS`` times while a restart still improves it, because either
solver can report success where only its step has become small.

With ``starts > 1`` (all unknowns need finite bounds) further starting points
are drawn from the box with a fixed seed. Candidates are ranked feasible first
(every violation <= ``FEASIBLE_TOL``, or that
fraction of the constraint's own scale when it is smaller than one), then by objective value.

The result says, for every constraint, the value of ``lhs - rhs``, its slack
(inequalities: how far inside; negative means violated) and whether it is
ACTIVE at the solution: an equality always is, an inequality is when its slack
is within ``ACTIVE_TOL`` (1e-4, because trust-constr
stops a little inside) or ``ACTIVE_REL`` (0.1 %) of the size of the terms in that
constraint. Bounds
the solution sits within ``ACTIVE_REL`` of (of the bound's range or size) are
listed in ``at_bound``. ``converged`` needs the solver's success flag AND feasibility;
a local solver cannot prove a global optimum.

Pure layer; expressions never reach ``eval``.
"""

from __future__ import annotations

import warnings
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import BFGS, Bounds, NonlinearConstraint, minimize

from quantized.calc.math_relations import BIG, Relation, compile_relations, split_relation

__all__ = [
    "ACTIVE_REL",
    "ACTIVE_TOL",
    "FEASIBLE_TOL",
    "ConstrainedResult",
    "ConstraintStatus",
    "minimize_constrained",
]

FEASIBLE_TOL = 1e-6
ACTIVE_TOL = 1e-4  # trust-constr leaves ~1e-5 of interior-point slack on a binding inequality
ACTIVE_REL = 1e-3  # ... and up to ~2e-4 on a bound of 0.4, so the test also scales with the problem
RESTARTS = 8  # restarts from a finished answer; one that improves nothing ends them
_Arr = NDArray[np.float64]


@dataclass(frozen=True)
class ConstraintStatus:
    text: str
    kind: str  # "eq", "le" or "ge"
    value: float  # lhs - rhs at the solution
    slack: float | None  # inequalities only: >= 0 when satisfied
    satisfied: bool
    active: bool


@dataclass(frozen=True)
class ConstrainedResult:
    variables: list[str]
    point: list[float]
    value: float
    sense: str
    method: str
    converged: bool
    feasible: bool
    max_violation: float
    message: str
    constraints: list[ConstraintStatus]
    at_bound: list[str]
    starts: int
    starts_agreeing: int


def _slack(rel: Relation, value: float) -> float | None:
    if rel.op == "=":
        return None
    return -value if rel.op == "<=" else value


def _violation(rels: Sequence[Relation], d: _Arr, tol: _Arr) -> float:
    """The largest violation beyond each constraint's tolerance (0 = all satisfied)."""
    worst = 0.0
    for rel, v, t in zip(rels, d, tol, strict=True):
        s = _slack(rel, float(v))
        miss = abs(float(v)) if s is None else max(0.0, -s)
        if miss > t:
            worst = max(worst, miss)
    return worst


def _term_sizes(evaluate: Callable[[_Arr], _Arr], at: _Arr, unit: _Arr) -> _Arr:
    """``sum |x_k d/dx_k|`` of each expression at ``at``: the size of the terms in it.

    Unlike the largest unknown of the whole problem, this is not inflated by
    variables the constraint does not contain.
    """
    out = np.zeros(evaluate(at).size)
    for k in range(at.size):
        h = 1e-6 * max(abs(float(at[k])), float(unit[k]) * 1e-3)
        up, down = at.copy(), at.copy()
        up[k] += h
        down[k] -= h
        hi, lo = evaluate(up), evaluate(down)
        with np.errstate(invalid="ignore", over="ignore"):
            part = np.abs((hi - lo) / (2 * h) * at[k])
        out += np.where((np.abs(hi) < BIG) & (np.abs(lo) < BIG), part, 0.0)
    return out


def _variable_scales(x0: _Arr, lo: _Arr, hi: _Arr) -> tuple[_Arr, _Arr]:
    """``(base, unit)`` with ``x = base + unit * u``.

    An unknown is divided by its starting value when that value is far from order
    one. A bounded unknown whose range is narrower than that runs over [0, 1]; a
    wide range says nothing about the size of the answer and is not used.
    """
    far = (x0 != 0) & ((np.abs(x0) < 1e-3) | (np.abs(x0) > 1e3))
    unit = np.where(far, np.abs(x0), 1.0)
    with np.errstate(invalid="ignore", over="ignore"):
        narrow = np.isfinite(lo) & np.isfinite(hi) & (hi - lo <= unit)
        base = np.where(narrow, lo, 0.0)
        unit = np.where(narrow, hi - lo, unit)
    return np.asarray(base, dtype=float), np.asarray(unit, dtype=float)


def _value_scales(
    evaluate: Callable[[_Arr], _Arr], x0: _Arr, lo: _Arr, hi: _Arr, unit: _Arr
) -> _Arr:
    """How much each expression changes per unit of the scaled unknowns near ``x0``."""
    here = evaluate(x0)
    steps = []
    for k in range(x0.size):
        for h in (0.1, -0.1, 0.5, -0.5):
            p = x0.copy()
            p[k] = min(max(p[k] + h * unit[k], lo[k]), hi[k])
            moved = abs(p[k] - x0[k]) / unit[k]
            if moved > 0:
                there = evaluate(p)
                with np.errstate(invalid="ignore"):
                    change = np.abs(there - here) / moved
                steps.append(np.where((np.abs(there) < BIG) & (np.abs(here) < BIG), change, 0.0))
    out = np.ones(here.size)
    if steps:
        table = np.array(steps)
        for j in range(here.size):
            seen = table[:, j][table[:, j] > 0]
            if seen.size:
                out[j] = float(np.median(seen))
    return out


def _best(runs: Sequence[Any], sign: float, size: float) -> Any:
    """The run ranked feasible first, then by objective value; among values that
    agree to rounding, one whose solver reported success."""

    def rank(r: Any) -> tuple[bool, float, float]:
        value = sign * float(r[2][0])
        bad = r[3] > 0.0
        return (bad, float(r[3]) if bad else 0.0, value if np.isfinite(value) else np.inf)

    top = min(runs, key=rank)
    bad, miss, low = rank(top)
    margin = 1e-6 * min(1.0, size) + 1e-12 * abs(low)
    for r in sorted(runs, key=rank):
        b, m, v = rank(r)
        if r[0].success and b == bad and m == miss and v - low <= margin:
            return r
    return top


def minimize_constrained(
    objective: str,
    constraints: Sequence[str] = (),
    *,
    bounds: Mapping[str, tuple[float, float]] | None = None,
    guess: Mapping[str, float] | None = None,
    constants: Mapping[str, float] | None = None,
    sense: Literal["min", "max"] = "min",
    method: Literal["SLSQP", "trust-constr"] = "SLSQP",
    starts: int = 1,
    seed: int = 0,
) -> ConstrainedResult:
    """Minimise (or maximise) ``objective`` subject to ``constraints``."""
    if sense not in ("min", "max"):
        raise ValueError("sense must be min or max")
    if method not in ("SLSQP", "trust-constr"):
        raise ValueError("method must be SLSQP or trust-constr")
    if not 1 <= starts <= 200:
        raise ValueError("starts must be between 1 and 200")
    if objective.strip() == "":
        raise ValueError("enter an expression to minimise")
    obj_rel = Relation(objective.strip(), "=", objective.strip(), "0")
    if any(op in objective for op in ("<=", ">=", "==")):
        raise ValueError("the expression to optimise is a value, not a relation")
    rels = [split_relation(c) for c in constraints if c.strip() != ""]
    comp = compile_relations([obj_rel, *rels], constants)
    names = comp.variables
    if not names:
        raise ValueError("there is no unknown to optimise")
    bounds = dict(bounds or {})
    guess = dict(guess or {})
    extra = [k for k in [*bounds, *guess] if k not in names]
    if extra:
        raise ValueError(f"no unknown named {', '.join(dict.fromkeys(extra))}")
    lo = np.array([bounds[n][0] if n in bounds else -np.inf for n in names], dtype=float)
    hi = np.array([bounds[n][1] if n in bounds else np.inf for n in names], dtype=float)
    if np.any(np.isnan(lo)) or np.any(np.isnan(hi)) or np.any(lo >= hi):
        raise ValueError("every bound needs a lower value below the upper one")
    x0 = np.empty(len(names))
    for k, n in enumerate(names):
        if n in guess:
            x0[k] = float(guess[n])
        elif np.isfinite(lo[k]) and np.isfinite(hi[k]):
            x0[k] = (lo[k] + hi[k]) / 2
        else:
            raise ValueError(f"give a starting value for {n} (or finite bounds for it)")
    if not np.all(np.isfinite(x0)):
        raise ValueError("every starting value must be a finite number")
    x0 = np.clip(x0, lo, hi)
    pts = [x0]
    if starts > 1:
        if not (np.all(np.isfinite(lo)) and np.all(np.isfinite(hi))):
            raise ValueError("extra starting points need finite bounds on every unknown")
        rng = np.random.default_rng(seed)
        pts += [lo + rng.random(lo.size) * (hi - lo) for _ in range(starts - 1)]

    sign = 1.0 if sense == "min" else -1.0
    eq_at = [k + 1 for k, r in enumerate(rels) if r.op == "="]
    in_at = [k + 1 for k, r in enumerate(rels) if r.op != "="]
    in_sign = np.array([-1.0 if rels[k - 1].op == "<=" else 1.0 for k in in_at])

    # SLSQP and trust-constr stop on absolute tolerances. Each start is therefore
    # solved twice, as typed and with unknowns and values rescaled to order one:
    # either can stop short where the other does not, and the better point wins.
    base, unit = _variable_scales(x0, lo, hi)
    size = _value_scales(comp.evaluate, x0, lo, hi, unit)
    plain = (np.zeros_like(x0), np.ones_like(x0), np.ones_like(size))

    def solve(
        p0: _Arr, base: _Arr, unit: _Arr, size: _Arr, tight: bool, how: str = method
    ) -> Any:
        def raw(u: _Arr) -> _Arr:
            return comp.evaluate(base + unit * u)

        def fobj(u: _Arr) -> float:
            val = float(raw(u)[0])
            return sign * val / float(size[0]) if abs(val) < BIG else BIG

        def f_eq(u: _Arr) -> _Arr:
            return np.asarray(raw(u)[eq_at] / size[eq_at], dtype=float)

        def f_in(u: _Arr) -> _Arr:  # >= 0 when satisfied
            d = raw(u)[in_at]
            good = in_sign * d / size[in_at]
            return np.asarray(np.where(np.abs(d) >= BIG, -BIG, good), dtype=float)

        u0 = (p0 - base) / unit
        lu, hu = (lo - base) / unit, (hi - base) / unit
        jac: dict[str, Any] = {"jac": "3-point"} if tight else {}
        if how == "SLSQP":
            cons: list[dict[str, Any]] = []
            if eq_at:
                cons.append({"type": "eq", "fun": f_eq})
            if in_at:
                cons.append({"type": "ineq", "fun": f_in})
            sl_bounds = [
                (None if np.isinf(a) else a, None if np.isinf(b) else b)
                for a, b in zip(lu, hu, strict=True)
            ]
            res = minimize(
                fobj,
                u0,
                method="SLSQP",
                bounds=sl_bounds,
                constraints=cons,
                options={"ftol": 1e-12, "maxiter": 500} if tight else None,
                **jac,
            )
        else:
            tc: list[NonlinearConstraint] = []
            if eq_at:
                tc.append(NonlinearConstraint(f_eq, 0.0, 0.0, hess=BFGS(), **jac))
            if in_at:
                tc.append(NonlinearConstraint(f_in, 0.0, np.inf, hess=BFGS(), **jac))
            tols = {"gtol": 1e-10, "xtol": 1e-12, "barrier_tol": 1e-10, "maxiter": 1000}
            with warnings.catch_warnings():  # scipy nags about BFGS on linear problems
                warnings.simplefilter("ignore", UserWarning)
                res = minimize(
                    fobj,
                    u0,
                    method="trust-constr",
                    bounds=Bounds(lu, hu),
                    constraints=tc,
                    hess=BFGS(),
                    options=tols if tight else None,
                    **jac,
                )
        return res, np.clip(base + unit * np.asarray(res.x, dtype=float), lo, hi)

    tol = FEASIBLE_TOL * np.minimum(1.0, size[1:])

    def attempts(p0: _Arr, scaled: tuple[_Arr, _Arr, _Arr], how: str = method) -> list[Any]:
        found: list[Any] = []
        errors: list[Exception] = []
        for scales, tight in ((plain, False), (scaled, True)):
            try:
                res, pt = solve(p0, *scales, tight, how)
            except (ValueError, ArithmeticError, np.linalg.LinAlgError) as exc:
                errors.append(exc)
                continue
            d = comp.evaluate(pt)
            found.append((res, pt, d, _violation(rels, d[1:], tol)))
        if not found:
            raise errors[0]
        return found

    def settle(run: Any) -> Any:
        """Restart from a finished run until a restart no longer improves on it.

        Both solvers can report success where only their step has become small. A
        restart has a fresh trust region and curvature, and scales taken at the
        point itself, so it leaves such a point and stays at a real optimum.
        """
        for _ in range(RESTARTS):
            at, had = run[1], float(run[2][0])
            if not run[0].success or not np.all(np.isfinite(at)) or abs(had) >= BIG:
                return run  # an honest failure stays one
            b, u = _variable_scales(at, lo, hi)
            try:
                again = attempts(at, (b, u, _value_scales(comp.evaluate, at, lo, hi, u)), "SLSQP")
            except (ValueError, ArithmeticError, np.linalg.LinAlgError):
                return run
            new = _best([run, *again], sign, float(size[0]))
            gain = sign * (had - float(new[2][0]))
            if new is run:
                return run
            run = new
            if run[3] == 0.0 and gain <= 1e-9 * max(min(1.0, float(size[0])), abs(had)):
                return run
        return run

    runs = [settle(_best(attempts(p0, (base, unit, size)), sign, float(size[0]))) for p0 in pts]
    ok = [r for r in runs if np.all(np.isfinite(r[1])) and abs(float(r[2][0])) < BIG]
    if not ok:
        raise ValueError("the expression is not finite anywhere the optimiser looked")
    feas = [r for r in ok if r[3] == 0.0]

    best = _best(ok, sign, float(size[0]))
    res, point, d, _ = best
    viol = _violation(rels, d[1:], np.zeros(len(rels)))
    value = float(d[0])
    scale = max(min(1.0, float(size[0])), abs(value))
    agree = sum(1 for r in feas if abs(float(r[2][0]) - value) <= 1e-6 * scale)
    status = []
    terms = _term_sizes(comp.evaluate, point, unit)[1:]
    for rel, v, t, term, per_unit in zip(rels, d[1:], tol, terms, size[1:], strict=True):
        slack = _slack(rel, float(v))
        sat = abs(float(v)) <= t if slack is None else slack >= -t
        near = max(ACTIVE_TOL * min(1.0, float(per_unit)), ACTIVE_REL * float(term))
        active = True if slack is None else slack <= near
        kind = {"=": "eq", "<=": "le", ">=": "ge"}[rel.op]
        status.append(ConstraintStatus(rel.text, kind, float(v), slack, bool(sat), bool(active)))
    span = np.where(np.isfinite(hi - lo), hi - lo, 1.0)
    on_bound = [
        n
        for n, v, a, b, s in zip(names, point, lo, hi, span, strict=True)
        if min(v - a, b - v) <= ACTIVE_REL * max(float(s), abs(float(v)))
    ]
    feasible = best[3] == 0.0
    return ConstrainedResult(
        names,
        [float(v) for v in point],
        value,
        sense,
        method,
        bool(res.success) and feasible,
        feasible,
        float(viol),
        str(res.message),
        status,
        on_bound,
        len(pts),
        int(agree),
    )
