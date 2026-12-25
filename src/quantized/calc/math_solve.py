"""A small equation / optimisation solver over the fit-equation language.

Expressions go through ``calc.fit_equation.parse_equation`` (a safe RPN
interpreter, never ``eval``), so they read like a fit model: ``x`` is the
variable, any other free name (``a``, ``k``...) is a named quantity.

* :func:`solve_root` finds every root of ``f(x) = target`` inside ``[lo, hi]``.
  The interval is scanned on ``scan`` equal steps; each sign change is refined
  with Brent's method. A sign change across a pole (``1/x`` through 0) is NOT a
  root and is discarded (the value at the refined point must be far smaller
  than at the ends of its scan step). Every
  other name must be given a value in ``constants`` (an unknown or missing name
  is refused, which catches a typo rather than solving the wrong problem).
* :func:`optimize_box` minimises (or maximises) the expression over a box: every
  name the expression uses, ``x`` included, is a variable and needs bounds. It
  runs bounded L-BFGS-B (on the unit box and a rescaled objective, so the size of
  the numbers does not decide where it stops) from the box centre and from ``starts - 1`` seeded
  random points (fixed seed, so a rerun gives the same answer) and keeps the
  best. A non-finite value counts as infinitely bad. The result carries the
  count of starts that reached a point within tolerance of the best, as a hint
  of how rugged the surface is. It is a local optimiser with restarts, not a
  global-optimality proof.

Pure layer.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Literal

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import OptimizeResult, brentq, minimize

from quantized.calc.fit_equation import describe_equation, parse_equation

__all__ = ["MAX_VARIABLES", "OptimumResult", "RootsResult", "optimize_box", "solve_root"]

MAX_VARIABLES = 12
_Arr = NDArray[np.float64]


@dataclass(frozen=True)
class RootsResult:
    roots: list[float]
    residuals: list[float]
    scanned: int
    poles_discarded: int
    #: True when ``max_roots`` cut the list short: there are roots further right.
    truncated: bool = False


@dataclass(frozen=True)
class OptimumResult:
    variables: list[str]
    point: list[float]
    value: float
    sense: str
    converged: bool
    starts: int
    starts_agreeing: int
    at_bound: list[str]


def spread(values: _Arr) -> tuple[float, float]:
    """``(offset, scale)`` that bring sampled objective values to order one."""
    fin = values[np.isfinite(values)]
    if fin.size == 0:
        return 0.0, 1.0
    low = float(fin.min())
    above = fin - low
    above = above[above > 0]
    unit = float(np.median(above)) if above.size else 0.0
    return low, unit if np.isfinite(unit) and unit > 0 else 1.0


def _check_finite(**vals: float) -> None:
    for name, v in vals.items():
        if not np.isfinite(v):
            raise ValueError(f"{name} must be a finite number")


def solve_root(
    expr: str,
    lo: float,
    hi: float,
    constants: Mapping[str, float] | None = None,
    *,
    target: float = 0.0,
    scan: int = 512,
    max_roots: int = 50,
) -> RootsResult:
    """Every root of ``expr(x) = target`` in ``[lo, hi]``."""
    _check_finite(lo=lo, hi=hi, target=target)
    if not lo < hi:
        raise ValueError("the bracket must have lo < hi")
    if not 8 <= scan <= 100_000:
        raise ValueError("the scan must use between 8 and 100,000 steps")
    info = describe_equation(expr)
    if not info.uses_x:
        raise ValueError("the expression does not use x, so there is nothing to solve for")
    consts = dict(constants or {})
    missing = [p for p in info.params if p not in consts]
    extra = [k for k in consts if k not in info.params]
    if missing:
        raise ValueError(f"give a value for: {', '.join(missing)}")
    if extra:
        raise ValueError(f"the expression has no name {', '.join(extra)}")
    _check_finite(**{k: float(v) for k, v in consts.items()})
    fcn, names = parse_equation(expr)
    p = np.array([float(consts[n]) for n in names], dtype=float)

    def f(x: float) -> float:
        with np.errstate(all="ignore"):
            return float(fcn(np.array([x]), p)[0]) - target

    xs = np.linspace(lo, hi, int(scan) + 1)
    with np.errstate(all="ignore"):
        fs = np.asarray(fcn(xs, p), dtype=float) - target
    # brentq's xtol is absolute: keep it far below the bracket, however small.
    xtol = min(1e-14, (hi - lo) * 1e-15)
    truncated = False
    roots: list[float] = []
    resid: list[float] = []
    poles = 0
    for i in range(xs.size - 1):
        a, b = fs[i], fs[i + 1]
        if not (np.isfinite(a) and np.isfinite(b)):
            continue
        if a == 0.0:
            r = float(xs[i])
        elif np.sign(a) * np.sign(b) < 0:  # a * b underflows for tiny values
            r = float(
                brentq(f, xs[i], xs[i + 1], xtol=xtol, rtol=4 * np.finfo(float).eps, maxiter=200)
            )
        elif i == xs.size - 2 and b == 0.0:
            r = float(xs[-1])
        else:
            continue
        fr = f(r)
        # At a root the function is far smaller than at the ends of the step; at
        # a pole or a jump it is as large or larger, whatever its units.
        ends = max((abs(v) for v in (a, b) if np.isfinite(v)), default=0.0)
        if not np.isfinite(fr) or abs(fr) > 1e-3 * ends:
            poles += 1
            continue
        if not roots or abs(r - roots[-1]) > 1e-12 * (hi - lo):
            if len(roots) >= max_roots:
                truncated = True
                break
            roots.append(r)
            resid.append(fr)
    if not roots:
        raise ValueError(
            f"no sign change of the expression was found in [{lo:g}, {hi:g}]"
            + (f" ({poles} jump(s) across a pole were ignored)" if poles else "")
            + "; widen the bracket"
        )
    return RootsResult(roots, resid, int(scan), poles, truncated)


def optimize_box(
    expr: str,
    bounds: Mapping[str, tuple[float, float]],
    *,
    sense: Literal["min", "max"] = "min",
    starts: int = 8,
    seed: int = 0,
) -> OptimumResult:
    """Minimise (or maximise) ``expr`` over the box given by ``bounds``."""
    if sense not in ("min", "max"):
        raise ValueError("sense must be min or max")
    if not 1 <= starts <= 200:
        raise ValueError("starts must be between 1 and 200")
    info = describe_equation(expr)
    names = (["x"] if info.uses_x else []) + list(info.params)
    if not names:
        raise ValueError("the expression has no variable to optimise")
    if len(names) > MAX_VARIABLES:
        raise ValueError(f"at most {MAX_VARIABLES} variables are supported")
    missing = [n for n in names if n not in bounds]
    extra = [k for k in bounds if k not in names]
    if missing:
        raise ValueError(f"give bounds for: {', '.join(missing)}")
    if extra:
        raise ValueError(f"the expression has no variable {', '.join(extra)}")
    lo = np.array([bounds[n][0] for n in names], dtype=float)
    hi = np.array([bounds[n][1] for n in names], dtype=float)
    if not (np.all(np.isfinite(lo)) and np.all(np.isfinite(hi))) or np.any(lo >= hi):
        raise ValueError("every variable needs finite bounds with lower < upper")
    fcn, pnames = parse_equation(expr)
    sign = 1.0 if sense == "min" else -1.0
    x_at = names.index("x") if info.uses_x else -1
    p_idx = [names.index(n) for n in pnames]
    span = hi - lo

    def signed(v: _Arr) -> float:
        xv = np.array([v[x_at] if x_at >= 0 else 0.0])
        p = v[p_idx] if p_idx else np.zeros(0)
        with np.errstate(all="ignore"):
            val = float(fcn(xv, p)[0])
        return sign * val if np.isfinite(val) else np.inf

    rng = np.random.default_rng(seed)
    pts = [np.full(lo.size, 0.5)] + [rng.random(lo.size) for _ in range(starts - 1)]
    # The search runs on the unit box and on an objective divided by how much it
    # varies over the box. L-BFGS-B stops on absolute tolerances, so without this a
    # small-magnitude objective (or variable) "converges" wherever it starts.
    probe = rng.random((64, lo.size))
    seen = np.array([signed(lo + span * u) for u in [*pts, *probe]])
    offset, unit = spread(seen)

    def objective(u: _Arr) -> float:
        val = signed(lo + span * u)
        return (val - offset) / unit if np.isfinite(val) else 1e300

    def run(u0: _Arr) -> OptimizeResult:
        return minimize(
            objective,
            u0,
            method="L-BFGS-B",
            jac="3-point",
            bounds=[(0.0, 1.0)] * lo.size,
            options={"ftol": 1e-15, "gtol": 1e-10},
        )

    def plain(x0: _Arr) -> OptimizeResult:
        def typed(v: _Arr) -> float:
            val = signed(v)
            return val if np.isfinite(val) else 1e300

        return minimize(typed, x0, method="L-BFGS-B", bounds=list(zip(lo, hi, strict=True)))

    # Each start is searched twice, on the unit box and as typed: over a very wide
    # range the answer is a tiny part of the box, and the scaled search stops short.
    def rank(r: tuple[float, bool, _Arr]) -> tuple[float, bool]:
        return r[0], not r[1]  # lowest value; on a tie, the run that reported success

    runs: list[tuple[float, bool, _Arr]] = []  # (signed value, success, point)
    starts_typed = [(lo + hi) / 2] + [lo + span * u for u in pts[1:]]
    for u0, x0 in zip(pts, starts_typed, strict=True):
        scaled, typed = run(u0), plain(x0)
        found = [(lo + span * scaled.x, scaled.success), (typed.x, typed.success)]
        runs.append(min([(signed(x), bool(ok), x) for x, ok in found], key=rank))
    ok = [r for r in runs if r[0] < 1e299]
    if not ok:
        raise ValueError("the expression is not finite anywhere the optimiser looked in the box")
    low, success, point = min(ok, key=rank)
    margin = 1e-6 * max(unit, abs(low - offset))
    agree = sum(1 for r in ok if abs(r[0] - low) <= margin)
    # Polish: rescale by the variation NEAR the best point, where it is far smaller.
    u_best = np.clip((point - lo) / span, 0.0, 1.0)
    near = np.clip(u_best + 1e-3 * (2 * rng.random((32, lo.size)) - 1), 0.0, 1.0)
    offset, unit = spread(np.array([signed(lo + span * u) for u in [u_best, *near]]))
    polished = run(u_best)
    if polished.fun < 1e299 and signed(lo + span * polished.x) <= low:
        point = lo + span * polished.x
    point = np.clip(point, lo, hi)
    on_bound = [
        n
        for n, v, a, b, s in zip(names, point, lo, hi, span, strict=True)
        if min(v - a, b - v) <= 1e-9 * s
    ]
    return OptimumResult(
        names,
        [float(v) for v in point],
        sign * signed(point),
        sense,
        success,
        len(pts),
        int(agree),
        on_bound,
    )
