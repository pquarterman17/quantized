r"""Gaussian resolution average of a reflectivity curve, to a stated accuracy.

Pure calc layer. :func:`smear` averages ``evaluate`` (the sharp curve) over the Gaussian of
every point on the shared grid of ``calc.refl_quad_grid`` and checks the answer against a
grid three times coarser. Where the two agree the average is converged (the trapezoid sum of
a smooth curve against a Gaussian converges faster than any power of the spacing). Where they
do not, the curve is not smooth there: a critical edge (``R`` falls like the square root of
the distance from it), a very narrow feature. Those places are refined LOCALLY.

Refinement without seams. Refining a stretch of the grid and summing over the mixed grid
would put a spacing jump in the middle of some points' windows, which costs the trapezoid
rule its accuracy. Instead the average is split with a smooth partition of unity: level
``l`` carries the weight ``phi_l - phi_(l+1)``, where ``phi_l`` is a box with smooth (error
function) edges around the trouble spot, ``phi_0 = 1``. Each level is summed on its OWN
uniform grid and every integrand ``w R (phi_l - phi_(l+1))`` is smooth, so each sum is as
accurate as the first. The box of the finest level covers the edge with room to spare, the
coarser levels see ``1 - phi`` there and never meet the edge.

Where the refinement goes. With ``edges`` (the Q of the stack's critical edges,
``calc.refl_edges``) it is anchored on them and never looks at the curve
(``calc.refl_quad_anchor``): the averaged curve is then a continuous function of the fitted
values, which a finite-difference slope needs (a refinement placed by the curve's roughness
jumped by up to ~1e-5 whenever a decision flipped, in 5 to 7 % of all windows of width 2e-4
along a fitted value, and a slope taken across a jump was wrong by a factor of hundreds).
Without ``edges`` (a stack with more than ``refl_edges.MAX_EDGES`` of them, or a caller that
cannot name them) the curve decides: convergence is judged on the change from one level to
the next, ``delta``; the error that is left is estimated as ``delta / (ratio**1.5 - 1)`` (a
square-root edge, the worst case in a reflectivity curve, converges like ``h**1.5``) and
refined until it is below ``TOL_E`` of the average. That path is accurate but can jump.

What remains. A guided-mode resonance (a thin barrier and a thick cavity under the substrate's
critical edge) is a dip that can be narrower than the grid (FWHM down to ~1e-6 Angstrom^-1,
Q / dQ beyond 1e3); it has no place that can be named from the model values, the grid
under-samples it, and the average of a point within a few sigma of one is off by up to ~2e-3
(scalar) or ~6e-2 (a spin-flip channel, whose value is small). In 500 random stacks (1-4
layers, SLD -1e-6..9e-6, roughness 0-8 A, a little absorption, resolution 1-3 % of Q) none
of the scalar ones thinner than 1000 A and 2 % of the spin-matrix ones miss 1e-4; above 5000 A
49 % and 73 % do. A grid 32 times finer everywhere brings them to 1.2 % and 7 %, at 32 times
the evaluations; refining by what the curve shows works (down to 6 %) but is as costly (3x on
every fit, from false alarms at the critical edges) and makes the slopes jump again.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
from numpy.typing import NDArray
from scipy.special import erf

from quantized.calc.refl_quad_anchor import Edges, apply_geometry, geometry_for
from quantized.calc.refl_quad_grid import RATIO, Plan, cells, pairs, plan_for

__all__ = ["smear"]

F64 = NDArray[np.float64]
#: Error left in the average, relative to it, that no further refinement is made for.
TOL_E = 2e-5
#: Box edge width in local grid spacings; plateau margin and support, in edge widths.
RHO, MARGIN, SUPPORT = 1.25, 3.0, 4.0
#: A node is refined where its weighted interpolation error is at least this part of the
#: largest one (and above ``TOL_E / 4``).
REL = 0.05
MAX_LEVELS = 6
#: Most nodes added by refinement per call, and the largest refinement ratio of one level.
MAX_EXTRA = 60_000
MAX_RATIO = 64
#: Q below this is not evaluated (the engines divide by Q); the curve is even in Q.
QMIN = 1e-6
_TINY = 1e-300
Box = tuple[float, float, float]


def _phi(boxes: list[Box], x: F64) -> F64:
    out = np.zeros_like(x)
    for a, b, rho in boxes:
        out += 0.5 * (erf((x - a) / rho) - erf((x - b) / rho))
    return out


def _sum(plan_cols: NDArray[np.intp], w: F64, starts: NDArray[np.intp], y: F64) -> F64:
    return np.asarray(np.add.reduceat(y[..., plan_cols] * w, starts, axis=-1), dtype=float)


def _delta(x: F64, c: F64, y: F64, psi: F64, q: F64, sigma: F64, low: F64, high: F64,
           i0: int, i1: int) -> tuple[F64, F64]:
    """Sum over the nodes ``x[i0:i1]`` of ``w c psi y`` (..., m) and of ``w c psi`` (m,) for
    the points (``q``, ``sigma``, window)."""
    rows, cols, starts, cnt = pairs(x, low, high, i0, i1)
    if cols.size == 0:
        return np.zeros((*y.shape[:-1], q.size)), np.zeros(q.size)
    z = (x[cols] - q[rows]) / sigma[rows]
    w = np.exp(-0.5 * z * z) * (c * psi)[cols]
    st = np.minimum(starts, cols.size - 1)
    num = np.add.reduceat(y[..., cols] * w, st, axis=-1)
    den = np.add.reduceat(w, st)
    empty = cnt == 0
    if empty.any():
        num[..., empty] = 0.0
        den[empty] = 0.0
    return np.asarray(num, dtype=float), np.asarray(den, dtype=float)


def _relative_change(new: F64, old: F64) -> F64:
    d = np.abs(new - old) / (np.abs(new) + _TINY)
    return np.asarray(d.reshape(-1, d.shape[-1]).max(axis=0), dtype=float)


def _boxes(x: F64, hit: NDArray[np.intp]) -> list[tuple[float, float, float, float]]:
    """Boxes ``(a, b, rho, finest spacing)`` around the flagged nodes (indices ``hit`` of
    ``x``); boxes whose supports touch are merged."""
    h = (x[np.minimum(hit + 1, x.size - 1)] - x[np.maximum(hit - 1, 0)]) / 2.0
    xk = x[hit]
    gap = 2.0 * (MARGIN + SUPPORT) * RHO * np.maximum(h[1:], h[:-1])
    groups = [list(g) for g in np.split(np.arange(hit.size), np.flatnonzero(np.diff(xk) > gap) + 1)]

    def box(g: list[int]) -> tuple[float, float, float, float]:
        hm = float(h[g].max())
        rho = RHO * hm
        return (float(xk[g[0]]) - hm - MARGIN * rho, float(xk[g[-1]]) + hm + MARGIN * rho, rho,
                float(h[g].min()))

    merged = True
    while merged and len(groups) > 1:
        merged, out = False, [groups[0]]
        for g in groups[1:]:
            _, pb, prho, _ = box(out[-1])
            ca, _, crho, _ = box(g)
            if ca - SUPPORT * crho <= pb + SUPPORT * prho:
                out[-1] = out[-1] + g
                merged = True
            else:
                out.append(g)
        groups = out
    return [box(g) for g in groups]


def _flag(x: F64, c: F64, y: F64, psi: F64, s: F64, plan: Plan, q: F64, sigma: F64,
          failing: NDArray[np.intp]) -> NDArray[np.intp]:
    """Nodes of the level whose interpolation error matters most to the failing points."""
    dev = np.zeros_like(y)
    if x.size > 2:
        t = (x[1:-1] - x[:-2]) / (x[2:] - x[:-2])
        dev[..., 1:-1] = np.abs(y[..., 1:-1] - y[..., :-2] - t * (y[..., 2:] - y[..., :-2]))
    rows, cols, _, _ = pairs(x, plan.low[failing], plan.high[failing])
    if cols.size == 0:
        return np.zeros(0, dtype=np.intp)
    z = (x[cols] - q[failing][rows]) / sigma[failing][rows]
    sig = sigma[failing][rows]
    scale = sig * np.sqrt(2.0 * np.pi) * (np.abs(s[..., failing][..., rows]) + _TINY)
    rat = (c * psi)[cols] * dev[..., cols] * np.exp(-0.5 * z * z) / scale
    top = rat.reshape(-1, cols.size).max(axis=0)
    keep = top > max(TOL_E / 4.0, REL * float(top.max()))
    return np.unique(cols[keep])


def smear(q: F64, resolution: F64 | float, evaluate: Callable[[F64], F64],
          span: float = 0.0, edges: Edges | None = None) -> F64 | None:
    """Gaussian resolution mean of ``evaluate`` at ``q``; ``None`` when no point has a width.

    ``resolution`` is a scalar dQ/Q or a per-point sigma_Q vector; a point of width 0 is the
    sharp curve at its Q. ``evaluate`` takes a flat Q vector (positive) and returns an array
    whose LAST axis runs over it, so one smearing serves every engine. ``span`` is the total
    thickness of the stack in Angstrom: its fringes set how fine the grid must be."""
    q2 = np.asarray(q, dtype=float).ravel()
    res = np.asarray(resolution, dtype=float)
    sig_all = q2 * float(res) if res.size == 1 else res.ravel()
    wide = sig_all > 0
    if not wide.any():
        return None
    qw, sw = q2[wide], sig_all[wide]
    plan = plan_for(qw, sw, span)
    x_fine = plan.x_fine

    def ev(x: F64) -> F64:
        return np.asarray(evaluate(np.maximum(np.abs(x), QMIN)), dtype=float)

    geom = None if edges is None else geometry_for(edges, plan, qw, sw, span)
    fine = np.zeros(0) if geom is None else geom.nodes
    y_all = ev(np.concatenate([x_fine, q2[~wide], fine]))
    y = y_all[..., :x_fine.size]
    num = _sum(plan.fine_cols, plan.fine_w, plan.fine_starts, y)
    den = plan.fine_den.copy()
    if edges is not None:
        if geom is not None:
            apply_geometry(geom, y, y_all[..., x_fine.size + int((~wide).sum()):], num, den)
        out = np.empty((*num.shape[:-1], q2.size))
        out[..., wide] = num / den
        if not wide.all():
            out[..., ~wide] = y_all[..., x_fine.size:x_fine.size + int((~wide).sum())]
        return np.asarray(out, dtype=float)
    s = num / den
    coarse = _sum(plan.coarse_cols, plan.coarse_w, plan.coarse_starts, y[..., plan.coarse])
    coarse /= plan.coarse_den
    err = _relative_change(s, coarse) / (RATIO**1.5 - 1.0)
    failing_mask = err > TOL_E
    levels: list[tuple[F64, F64, F64, F64]] = [(x_fine, cells(x_fine), y, np.ones(x_fine.size))]
    extra = 0
    for _ in range(MAX_LEVELS):
        if not failing_mask.any():
            break
        x, c, yl, psi = levels[-1]
        failing = np.flatnonzero(failing_mask)
        hit = _flag(x, c, yl, psi, s, plan, qw, sw, failing)
        if hit.size == 0:
            break
        found = _boxes(x, hit)
        need = (4.0 * float(err[failing].max()) / (0.5 * TOL_E)) ** (2.0 / 3.0)
        ratio = int(np.clip(np.ceil(need if need <= MAX_RATIO else np.sqrt(need)), 4, MAX_RATIO))
        boxes: list[Box] = []
        grids: list[F64] = []
        steps: list[float] = []
        for a, b, rho, hmin in found:
            boxes.append((a, b, rho))
            step = hmin / ratio
            lo_x, hi_x = a - SUPPORT * rho, b + SUPPORT * rho
            grids.append(lo_x + step * np.arange(int(np.ceil((hi_x - lo_x) / step)) + 1))
            steps.append(step)
        xn = np.concatenate(grids)
        if extra + xn.size > MAX_EXTRA:
            break
        extra += xn.size
        cn = np.repeat(steps, [g.size for g in grids])
        yn = ev(xn)
        i0, i1 = int(np.searchsorted(x, xn[0], "left")), int(np.searchsorted(x, xn[-1], "right"))
        psi_old = np.zeros(x.size)
        psi_old[i0:i1] = _phi(boxes, x[i0:i1])
        xs = np.sort(xn)
        dirty = np.flatnonzero(np.searchsorted(xs, plan.high, "right")
                               > np.searchsorted(xs, plan.low, "left"))
        a_args = (qw[dirty], sw[dirty], plan.low[dirty], plan.high[dirty])
        dn_old, dd_old = _delta(x, c, yl, psi_old, *a_args, i0, i1)
        phi_new = _phi(boxes, xn)
        dn_new, dd_new = _delta(xn, cn, yn, phi_new, *a_args, 0, xn.size)
        num[..., dirty] += dn_new - dn_old
        den[dirty] += dd_new - dd_old
        new_s = num[..., dirty] / den[dirty]
        change = _relative_change(new_s, s[..., dirty])
        s[..., dirty] = new_s
        err = np.zeros(qw.size)
        err[dirty] = change / (ratio**1.5 - 1.0)
        failing_mask = err > TOL_E
        levels.append((xn, cn, yn, phi_new))
    out = np.empty((*s.shape[:-1], q2.size))
    out[..., wide] = s
    if not wide.all():
        out[..., ~wide] = y_all[..., x_fine.size:]
    return np.asarray(out, dtype=float)
