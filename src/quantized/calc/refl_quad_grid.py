r"""The shared Q grid under the resolution average of a reflectivity curve.

Pure calc layer. A measured point is the model averaged over a Gaussian of width ``sigma``
around its Q. The old way sampled 21 evenly spaced values around EVERY point; at a sharp
critical edge that is too coarse (up to 5 % in R). The average is an integral, and the
Gaussian weights of neighbouring points overlap, so one grid shared by all points can serve
them all with fewer evaluations than 21 per point:

* Sum ``w(x_k) R(x_k) c_k`` over grid points ``x_k`` (``c_k`` the cell width, the trapezoid
  rule) is, for a Gaussian ``w`` and an analytic ``R``, accurate far beyond the grid's
  spacing: its error is of the size of the Fourier content of ``w R`` at the sampling
  frequency ``2 pi / h``, about ``exp(-sigma^2 (2 pi / h - f)^2 / 2)`` for a curve with
  oscillation ``f`` (a film of thickness ``D`` has ``f`` up to ~``2 D``). So the spacing
  ``h`` is a fraction of ``sigma`` and no more is needed away from edges.
* The grid is the data's alone (Q, sigma and the stack's total thickness, quantised), never
  the model's values, so the curve is a smooth function of the fitted parameters and the
  weights are computed once per data set and kept (:func:`plan_for`).

The grid is nested: every third node is a coarser grid (spacing ``sigma / s0``) the average
is compared with (``calc.refl_quad``) to find where it has not converged.
"""

from __future__ import annotations

import threading
from collections import OrderedDict
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import NamedTuple

import numpy as np
from numpy.typing import NDArray

__all__ = ["FINENESS", "Plan", "cells", "estimate_nodes", "finer", "pairs", "plan_for",
           "window_edges"]

F64 = NDArray[np.float64]
#: Coarse grid spacing is sigma / S_BASE at the least; the answer's is ``RATIO`` times finer.
S_BASE = 2.0
RATIO = 3
#: Window half width in sigma, and for points whose sigma is a large part of Q (the curve
#: changes by orders of magnitude across the window) a wider one.
NSIG = 6.0
NSIG_WIDE = 8.0
WIDE_FRACTION = 0.08
#: Spacing may not change faster than this factor from one elementary interval to the next.
GRADE = 1.3
#: Most coarse samples per sigma, whatever the stack's thickness asks.
MAX_S0 = 64.0
#: Nodes the refinement at a critical edge adds, as the work guard counts them.
REFINE_NODES = 1500
_MAX_PLANS = 24
_MAX_BYTES = 96 * 2**20


#: How many times finer than usual the coarse grid is (:func:`finer`): the check of a fit's
#: final model on a much finer grid (``calc.refl_grid_check``).
FINENESS: ContextVar[float] = ContextVar("quantized_refl_fineness", default=1.0)


@contextmanager
def finer(factor: float) -> Iterator[None]:
    """Inside the block every resolution average samples ``factor`` times finer (in this
    thread / task only)."""
    token = FINENESS.set(float(factor))
    try:
        yield
    finally:
        FINENESS.reset(token)


class Plan(NamedTuple):
    """Everything about a data set that does not depend on the model."""

    x_fine: F64  # all nodes (sorted)
    coarse: NDArray[np.intp]  # positions in x_fine of every RATIO-th node
    low: F64  # window of each point
    high: F64
    fine_cols: NDArray[np.intp]  # weights of the fine and coarse sums, as pair lists
    fine_w: F64
    fine_starts: NDArray[np.intp]
    fine_den: F64
    coarse_cols: NDArray[np.intp]
    coarse_w: F64
    coarse_starts: NDArray[np.intp]
    coarse_den: F64
    nbytes: int
    key: tuple[bytes, bytes, bytes]  # what the plan was made from


def window_edges(q: F64, sigma: F64) -> tuple[F64, F64]:
    """The window ``[q - n sigma, q + n sigma]`` of each point (Q below 0 is folded back on
    the positive side by the caller: the curve is even in Q)."""
    n = np.where(sigma > WIDE_FRACTION * np.abs(q), NSIG_WIDE, NSIG)
    return np.asarray(q - n * sigma, dtype=float), np.asarray(q + n * sigma, dtype=float)


def coarse_samples(sigma: F64, span: float) -> F64:
    """Coarse samples per sigma: 2, or more for a thick stack (``span`` Angstrom, total
    thickness), whose oscillation ``f ~ 2 span`` must stay below the Nyquist limit of the
    coarse grid by the Gaussian's own bandwidth. Rounded up to quarters so the grid does not
    change with every step of a fitted thickness."""
    need = (2.0 * span * sigma + 7.0) / (2.0 * np.pi)
    base = np.clip(np.ceil(need * 4.0) / 4.0, S_BASE, MAX_S0)
    return np.asarray(base * FINENESS.get(), dtype=float)


def cells(x: F64) -> F64:
    """Trapezoid cell width of each node, with the Euler-Maclaurin ``h^2`` correction that
    keeps the rule second-order-free where the spacing changes (a no-op on a uniform grid)."""
    d = np.diff(x)
    c = np.zeros(x.size)
    c[:-1] += d / 2
    c[1:] += d / 2
    if x.size > 3:
        a = (d[1:] ** 2 - d[:-1] ** 2) / 12.0 / (x[2:] - x[:-2])
        c[2:] += a
        c[:-2] -= a
    return c


def pairs(x: F64, low: F64, high: F64, i0: int = 0, i1: int | None = None
          ) -> tuple[NDArray[np.intp], NDArray[np.intp], NDArray[np.intp], NDArray[np.intp]]:
    """Node ranges of the windows: ``(row, node, starts, counts)`` of every (point, node)
    pair with the node inside the point's window, nodes limited to ``x[i0:i1]``."""
    a = np.searchsorted(x, low, side="left")
    b = np.searchsorted(x, high, side="right")
    if i1 is not None:
        a, b = np.clip(a, i0, i1), np.clip(b, i0, i1)
    cnt = b - a
    starts = np.cumsum(cnt) - cnt
    rows = np.repeat(np.arange(low.size), cnt)
    cols = np.arange(int(cnt.sum())) - np.repeat(starts - a, cnt)
    return rows, cols, starts, cnt


def _grid(q: F64, sigma: F64, s0: F64) -> tuple[F64, NDArray[np.bool_], F64, F64]:
    low, high = window_edges(q, sigma)
    h = sigma / s0
    edges = np.unique(np.concatenate([low, high]))
    n = edges.size - 1
    first, last = np.searchsorted(edges, low), np.searchsorted(edges, high)
    hk = np.full(n, np.inf)
    for i in np.argsort(-h):  # the finest window over an interval wins
        hk[first[i]:last[i]] = h[i]
    covered = np.isfinite(hk)
    k = np.arange(n)
    lg, lgg = np.log(np.where(covered, hk, 1.0)), np.log(GRADE)
    fwd = np.minimum.accumulate(lg - k * lgg) + k * lgg
    bwd = np.minimum.accumulate((lg + k * lgg)[::-1])[::-1] - k * lgg
    hk = np.where(covered, np.exp(np.minimum(lg, np.minimum(fwd, bwd))), np.inf)
    steps = np.where(covered, np.diff(edges) / hk, 0.0)  # grid steps across each interval
    run_first = covered & ~np.concatenate([[False], covered[:-1]])
    run_last = covered & ~np.concatenate([covered[1:], [False]])
    nodes: list[F64] = []
    is_coarse: list[NDArray[np.bool_]] = []
    for a, b in zip(np.flatnonzero(run_first), np.flatnonzero(run_last), strict=True):
        u = np.concatenate([[0.0], np.cumsum(steps[a:b + 1])])  # coordinate: steps of h
        count = max(int(np.ceil(u[-1] - 1e-9)), 2)
        j = np.arange(RATIO * count + 1)
        nodes.append(np.interp(u[-1] * j / (RATIO * count), u, edges[a:b + 2]))
        is_coarse.append(j % RATIO == 0)
    x = np.concatenate(nodes)
    flag = np.concatenate(is_coarse)
    keep = np.concatenate([[True], np.diff(x) > 0])
    return x[keep], flag[keep], low, high


def _weights(x: F64, q: F64, sigma: F64, low: F64, high: F64
             ) -> tuple[NDArray[np.intp], F64, NDArray[np.intp], F64]:
    rows, cols, starts, _ = pairs(x, low, high)
    z = (x[cols] - q[rows]) / sigma[rows]
    w = np.exp(-0.5 * z * z) * cells(x)[cols]
    return cols, w, starts, np.add.reduceat(w, starts)


_cache: OrderedDict[tuple[bytes, bytes, bytes], Plan] = OrderedDict()
_cache_bytes = 0
_lock = threading.Lock()


def plan_for(q: F64, sigma: F64, span: float) -> Plan:
    """The grid and weights for points ``q`` (all with ``sigma > 0``) of a stack of total
    thickness ``span``; kept for the next evaluation of the same data."""
    global _cache_bytes
    s0 = coarse_samples(sigma, span)
    key = (q.tobytes(), sigma.tobytes(), s0.tobytes())
    with _lock:
        hit = _cache.get(key)
        if hit is not None:
            _cache.move_to_end(key)
            return hit
    x, flag, low, high = _grid(q, sigma, s0)
    coarse = np.flatnonzero(flag)
    fc, fw, fs, fd = _weights(x, q, sigma, low, high)
    cc, cw, cs, cd = _weights(x[coarse], q, sigma, low, high)
    size = sum(int(a.nbytes) for a in (x, fc, fw, cc, cw, low, high, coarse))
    plan = Plan(x, coarse, low, high, fc, fw, fs, fd, cc, cw, cs, cd, size, key)
    with _lock:
        if key not in _cache:
            _cache[key] = plan
            _cache_bytes += size
        while len(_cache) > 1 and (len(_cache) > _MAX_PLANS or _cache_bytes > _MAX_BYTES):
            _, old = _cache.popitem(last=False)
            _cache_bytes -= old.nbytes
    return plan


def estimate_nodes(q: F64, sigma: F64, span: float = 0.0) -> int:
    """Evaluations of the sharp curve one smeared curve costs, from its points alone (the work
    guard of the routes): the shared grid spends ``s`` nodes per sigma across the stretch each
    point is nearest to, but never more than its own window holds, plus what the refinement
    at an edge adds (a few hundred) and a quarter for the cases that need more."""
    wide = sigma > 0
    n_zero = int(np.count_nonzero(~wide))
    qs, sg = q[wide], sigma[wide]
    if qs.size == 0:
        return n_zero
    order = np.argsort(qs)
    qs, sg = qs[order], sg[order]
    s1 = RATIO * coarse_samples(sg, span)
    gap = np.empty(qs.size)
    gap[1:-1] = (qs[2:] - qs[:-2]) / 2.0
    gap[0] = gap[-1] = np.inf
    if qs.size > 1:
        gap[0], gap[-1] = qs[1] - qs[0], qs[-1] - qs[-2]
    per_point = np.minimum(2.0 * NSIG * s1, gap / sg * s1)
    return int(1.25 * float(per_point.sum())) + REFINE_NODES + n_zero


def clear_plans() -> None:
    """Forget every kept grid (tests)."""
    global _cache_bytes
    with _lock:
        _cache.clear()
        _cache_bytes = 0

