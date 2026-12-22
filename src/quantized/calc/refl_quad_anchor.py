r"""Refinement of the resolution average at the critical edges of a curve, anchored on them.

Pure calc layer. Companion of ``calc.refl_quad``; ``calc.refl_edges`` says where the edges
are. Around each edge ``E`` the average is refined by a few levels of finer grids that sit ON
the edge (``E + (k + 1/2) h``) and carry the weight of a smooth box centred on it, in a
partition of unity: level ``l`` takes ``phi_l - phi_(l+1)`` (``phi_0 = 1``, the coarse grid
keeps ``1 - phi_1``). Every integrand is smooth, so each sum is as accurate as the coarse one,
and nothing looks at the curve: the grids, boxes and weights are continuous functions of the
edge Q, hence of the fitted values, with a fixed number of nodes. The averaged curve has no
jumps for a finite-difference slope to trip on, and the quadrature error moves with the edge
instead of oscillating against a fixed grid (a grid that does not follow the edge gives a
slope error of about ``error * sigma / h``, which is about 1e-3 for an error of 1e-6).

What this makes fixed in the model's own terms is kept: the geometry of one data set and one
set of edges, with the weights of every (point, node) pair, is a pure function of both, so a
finite-difference step that does not move an edge finds it again. The cache holds only that.
"""

from __future__ import annotations

import threading
from collections import OrderedDict
from typing import NamedTuple

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.special import erf

from quantized.calc.refl_quad_grid import RATIO, Plan, cells, coarse_samples, pairs

__all__ = ["Edges", "Geometry", "apply_geometry", "geometry_for"]

F64 = NDArray[np.float64]
IDX = NDArray[np.intp]
Edges = tuple[ArrayLike, ArrayLike]
#: Box edge width in local grid spacings; plateau margin and support, in edge widths.
RHO, MARGIN, SUPPORT = 1.25, 3.0, 4.0
#: Levels at an edge and the spacing ratio of one level to the next; an inner layer's edge
#: (through its roughness only) has a small error and gets fewer levels.
LEVELS, LEVEL_RATIO, WEAK_LEVELS = 3, 10, 1
#: A patch narrower than this many sigmas (of the points it reaches) enters the average as
#: moments of a Taylor series of the Gaussian weight, not node by node.
MOMENT_WIDTH, MOMENTS = 0.12, 5
_MAX_KEPT, _MAX_BYTES = 48, 64 * 2**20


class Tiny(NamedTuple):
    first: int  # the patch's nodes are y_fine[first:first + size]
    size: int
    rows: IDX  # points it reaches
    mom: F64  # (count, MOMENTS): weight x node offset^m / m!
    coef: F64  # (rows, MOMENTS): Gaussian derivative factors at the centre
    den: F64  # (rows,)


class Geometry(NamedTuple):
    nodes: F64  # the fine nodes, level by level, to be evaluated
    dirty: IDX  # points whose average changes
    cols: IDX  # per pair: index into ``concat(coarse values, fine values)``
    w: F64
    starts: IDX
    den: F64  # per dirty point
    tiny: tuple[Tiny, ...]
    nbytes: int


def _boxes_phi(boxes: F64, x: F64) -> F64:
    """Sum of the boxes ``(a, b, rho)`` (rows of ``boxes``) at ``x``: smooth edges, erf."""
    if boxes.shape[0] == 0:
        return np.zeros_like(x)
    a, b, rho = (boxes[:, k][None, :] for k in range(3))
    xx = x[:, None]
    return np.asarray(0.5 * (erf((xx - a) / rho) - erf((xx - b) / rho)).sum(axis=1), dtype=float)


def _patches(edges: Edges, plan: Plan, qw: F64, sw: F64, span: float
             ) -> list[list[tuple[F64, float, tuple[float, float, float]]]]:
    main, weak = (np.asarray(e, dtype=float) for e in edges)
    cand = np.unique(np.concatenate([main, weak]))
    n_lev = np.where(np.isin(cand, main), LEVELS, WEAK_LEVELS)
    near = np.array([bool(np.any((plan.low <= e) & (plan.high >= e))) for e in cand])
    cand, n_lev = cand[near], n_lev[near]
    if cand.size == 0:
        return []
    order = np.argsort(qw)
    step = np.interp(cand, qw[order], (sw / (RATIO * coarse_samples(sw, span)))[order])
    levels: list[list[tuple[F64, float, tuple[float, float, float]]]] = []
    for lev in range(LEVELS):
        # edges closer than their boxes are one patch at this level (and apart again at the
        # next, where the boxes are narrower), so the fine nodes never fill a gap
        act = np.flatnonzero(n_lev > lev)
        if act.size == 0:
            break
        c_act, h_old = cand[act], step[act] / LEVEL_RATIO**lev
        reach = (MARGIN + SUPPORT) * RHO * h_old
        cut = np.flatnonzero(np.diff(c_act) > reach[:-1] + reach[1:]) + 1
        patches = []
        for g in np.split(np.arange(c_act.size), cut):
            a0, width = float(c_act[g[0]]), float(c_act[g[-1]] - c_act[g[0]])
            rho, h_new = RHO * float(h_old[g[0]]), float(h_old[g[0]]) / LEVEL_RATIO
            lo_k = int(np.ceil((MARGIN + SUPPORT) * rho / h_new))
            hi_k = lo_k + int(np.ceil(width / h_new))
            x = a0 + h_new * (np.arange(-lo_k, hi_k + 1) + 0.5)  # never ON an edge: 0/0 there
            patches.append((x, h_new, (a0 - MARGIN * rho, a0 + width + MARGIN * rho, rho)))
        levels.append(patches)
    return levels


def _build(edges: Edges, plan: Plan, qw: F64, sw: F64, span: float) -> Geometry | None:
    levels = _patches(edges, plan, qw, sw, span)
    if not levels:
        return None
    boxes = [np.array([p[2] for p in lv], dtype=float) for lv in levels]
    n_coarse = plan.x_fine.size
    xs: list[F64] = []
    cs: list[F64] = []
    ws: list[F64] = []
    cols: list[IDX] = []
    x_fine, c_fine = plan.x_fine, cells(plan.x_fine)
    for box in boxes[0]:  # the coarse grid loses what the first level takes over
        i0 = int(np.searchsorted(x_fine, box[0] - SUPPORT * box[2], "left"))
        i1 = int(np.searchsorted(x_fine, box[1] + SUPPORT * box[2], "right"))
        xs.append(x_fine[i0:i1])
        cs.append(c_fine[i0:i1])
        ws.append(-_boxes_phi(box[None, :], x_fine[i0:i1]))
        cols.append(np.arange(i0, i1))
    pos = n_coarse
    tiny: list[Tiny] = []
    nodes = np.concatenate([p[0] for lv in levels for p in lv])
    for lev, patches in enumerate(levels):
        for x, h, _ in patches:
            psi = _boxes_phi(boxes[lev], x)
            if lev + 1 < len(levels):
                psi = psi - _boxes_phi(boxes[lev + 1], x)
            mid = x[x.size // 2]
            reach = np.flatnonzero((plan.low <= mid) & (plan.high >= mid))
            if reach.size and (x[-1] - x[0]) < MOMENT_WIDTH * float(sw[reach].min()):
                u = x - mid
                z = (mid - qw[reach]) / sw[reach]
                he = np.stack([np.ones_like(z), z, z * z - 1.0, z**3 - 3.0 * z,
                               z**4 - 6.0 * z * z + 3.0], axis=1)
                coef = np.exp(-0.5 * z * z)[:, None] * he * (
                    (-1.0 / sw[reach])[:, None] ** np.arange(MOMENTS)[None, :])
                fact = np.cumprod(np.concatenate([[1.0], np.arange(1, MOMENTS)]))
                mom = (h * psi)[:, None] * u[:, None] ** np.arange(MOMENTS)[None, :] / fact
                tiny.append(Tiny(pos - n_coarse, x.size, reach, mom, coef,
                                 mom.sum(axis=0) @ coef.T))
            else:
                xs.append(x)
                cs.append(np.full(x.size, h))
                ws.append(psi)
                cols.append(np.arange(pos, pos + x.size))
            pos += x.size
    x_cat = np.concatenate(xs)
    order = np.argsort(x_cat, kind="stable")
    x_cat = x_cat[order]
    c_cat = np.concatenate(cs)[order]
    w_cat = np.concatenate(ws)[order]
    col_cat = np.concatenate(cols)[order]
    x1 = np.sort(np.concatenate([p[0] for p in levels[0]]))
    dirty = np.flatnonzero(np.searchsorted(x1, plan.high, "right")
                           > np.searchsorted(x1, plan.low, "left"))
    rows, idx, starts, cnt = pairs(x_cat, plan.low[dirty], plan.high[dirty])
    z = (x_cat[idx] - qw[dirty][rows]) / sw[dirty][rows]
    w = np.exp(-0.5 * z * z) * (c_cat * w_cat)[idx]
    keep = cnt > 0
    st = starts[keep]
    den = np.zeros(dirty.size)
    if idx.size:
        den[keep] = np.add.reduceat(w, st)
    geom = Geometry(nodes, dirty[keep], col_cat[idx], w, st, den[keep], tuple(tiny), 0)
    size = sum(int(a.nbytes) for a in (nodes, geom.dirty, geom.cols, w, st, geom.den))
    return geom._replace(nbytes=size + sum(int(t.mom.nbytes + t.coef.nbytes) for t in tiny))


_kept: OrderedDict[tuple[tuple[bytes, ...], bytes, bytes], Geometry | None] = OrderedDict()
_bytes = 0
_lock = threading.Lock()


def geometry_for(edges: Edges, plan: Plan, qw: F64, sw: F64, span: float) -> Geometry | None:
    """The refinement around ``edges`` (None when no edge reaches a point), kept for the next
    evaluation of the same data and edges."""
    global _bytes
    main, weak = (np.asarray(e, dtype=float) for e in edges)
    key = (plan.key, main.tobytes(), weak.tobytes())
    with _lock:
        if key in _kept:
            _kept.move_to_end(key)
            return _kept[key]
    geom = _build(edges, plan, qw, sw, span)
    with _lock:
        if key not in _kept:
            _kept[key] = geom
            _bytes += 0 if geom is None else geom.nbytes
        while len(_kept) > 1 and (len(_kept) > _MAX_KEPT or _bytes > _MAX_BYTES):
            _, old = _kept.popitem(last=False)
            _bytes -= 0 if old is None else old.nbytes
    return geom


def apply_geometry(g: Geometry, y_coarse: F64, y_fine: F64, num: F64, den: F64) -> None:
    """Add the fine nodes (values ``y_fine``) to the average, in place on ``num``/``den``."""
    if g.cols.size:
        y = np.concatenate([y_coarse, y_fine], axis=-1)
        num[..., g.dirty] += np.add.reduceat(y[..., g.cols] * g.w, g.starts, axis=-1)
        den[g.dirty] += g.den
    for t in g.tiny:
        a = y_fine[..., t.first:t.first + t.size] @ t.mom
        num[..., t.rows] += a @ t.coef.T
        den[t.rows] += t.den


def clear_geometries() -> None:
    """Forget every kept geometry (tests)."""
    global _bytes
    with _lock:
        _kept.clear()
        _bytes = 0
