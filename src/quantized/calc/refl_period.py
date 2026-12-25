r"""Parratt reflectivity of a stack with repeat blocks, one period at a time.

Pure calc layer. :func:`quantized.calc.reflectivity.parratt_refl` walks every row of the
stack, so a 2-layer superlattice of 50 periods costs 100 steps per Q point. Each step of
the recursion

    r  ->  (f + r p) / (1 + f r p)        (f the Fresnel factor with roughness, p the phase)

is a Moebius map, the 2x2 matrix ``[[p, f], [f p, 1]]`` acting on ``(r, 1)``, and every
period of a block after the first sees the same neighbours, so its matrix is the same:
the block is ``S_top @ I @ P^(count-1)`` with ``I`` the steps of the period's rows below
its first row, ``P = S_inner @ I``, and ``S_top`` the first row's step against the layer
above the block (with its own roughness when one is given). The power is repeated squaring,
about ``log2(count)`` products instead of ``count * rows`` steps.

Stability. Only decaying phases (``|p| <= 1``) enter the matrices. Every product is rescaled
by its largest entry per Q point (a Moebius map is unchanged by a common factor), so a thick
or absorbing stack neither overflows nor flushes to zero. The result is checked against the
row-by-row recursion in ``tests/test_refl_repeat.py`` (thick absorbing blocks included).

``blocks`` are in ENGINE ROW indices of the compact ``rows`` (one period written once):
``(first_row, last_row, count, top_sigma)``; ``top_sigma`` None keeps the first row's own
roughness at the top of the block. :func:`expand_rows` writes the same stack out in full
(what the spin-matrix engine and the SLD profile use).

Drift. A block may carry two optional numbers (``t_drift``, ``s_drift``, both 0 by default):
the periods then differ, the period ``p`` (0 = the first, the surface side of the block, of
``count``) being the compact one with every thickness times ``1 + t_drift * u`` and every
roughness plus ``s_drift * u`` (Angstrom), ``u = (p - (count - 1) / 2) / (count - 1)``
running from -1/2 to +1/2, so the MEAN period is the compact one and ``t_drift`` is the
last period's extra thickness as a fraction of that mean. The matrix power above needs
identical periods, so a drifted block is written out row by row (:func:`explode_drifted`)
and walked by the plain recursion; a block with no drift takes the fast path unchanged.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any, NamedTuple

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.refl_edges import branch_points
from quantized.calc.reflectivity import gaussian_smear, parratt_refl, relative_sld

__all__ = ["RowBlock", "drift_periods", "drifts", "expand_rows", "explode_drifted",
           "parratt_blocks", "reflect_rows"]



#: A block as callers hold it: ``(first, last, count, top)``, or with the drift appended,
#: ``(first, last, count, top, t_drift, s_drift)``. A block without drift stays a 4-tuple.
RowBlock = tuple[Any, ...]


class _Block(NamedTuple):
    """The six-field reading of a :data:`RowBlock`."""

    first: int
    last: int
    reps: int
    top: float | None = None
    t_drift: float = 0.0
    s_drift: float = 0.0


def _blocks(blocks: Sequence[Sequence[Any]]) -> list[_Block]:
    return [b if isinstance(b, _Block) else _Block(*b) for b in blocks]


_Mat = tuple[NDArray[np.complex128], NDArray[np.complex128], NDArray[np.complex128],
             NDArray[np.complex128]]


def drift_periods(
    period: NDArray[np.float64], count: int, t_drift: float, s_drift: float
) -> NDArray[np.float64]:
    """``count`` periods of the compact ``period`` rows, written out with the drift (see the
    module header). Thickness and roughness never go below 0: a drift that would is clipped.
    The fit and the SLD profile route refuse such a roughness drift at the start values
    (``calc.refl_drift``); a fitted point and a simulate request are clipped here."""
    out = np.tile(period, (count, 1))
    if count > 1 and (t_drift != 0.0 or s_drift != 0.0):
        u = (np.arange(count) - 0.5 * (count - 1)) / (count - 1)
        k = np.repeat(u, period.shape[0])
        out[:, 0] = np.maximum(out[:, 0] * (1.0 + t_drift * k), 0.0)
        out[:, 3] = np.maximum(out[:, 3] + s_drift * k, 0.0)
    return out


def expand_rows(rows: ArrayLike, blocks: Sequence[Sequence[Any]]) -> NDArray[np.float64]:
    """The compact ``rows`` with every block written ``count`` times (top roughness and drift
    applied)."""
    lay = np.asarray(rows, dtype=float)
    parts: list[NDArray[np.float64]] = []
    i = 0
    for first, last, count, top, t_drift, s_drift in sorted(_blocks(blocks)):
        parts.append(lay[i:first])
        period = drift_periods(lay[first:last + 1], count, t_drift, s_drift)
        if top is not None:
            period[0, 3] = top
        parts.append(period)
        i = last + 1
    parts.append(lay[i:])
    return np.vstack(parts)


def drifts(blocks: Sequence[Sequence[Any]]) -> bool:
    """Whether any block has a drift (so its periods differ)."""
    return any(b.t_drift != 0.0 or b.s_drift != 0.0 for b in _blocks(blocks))


def explode_drifted(
    rows: NDArray[np.float64], blocks: Sequence[Sequence[Any]]
) -> tuple[NDArray[np.float64], list[RowBlock]]:
    """Write out only the drifted blocks (their periods differ); the others stay blocks, in
    the row indices of the new array."""
    lay = np.asarray(rows, dtype=float)
    parts: list[NDArray[np.float64]] = []
    keep: list[RowBlock] = []
    i = 0
    n_out = 0
    for b in sorted(_blocks(blocks)):
        parts.append(lay[i:b.first])
        n_out += b.first - i
        if b.t_drift != 0.0 or b.s_drift != 0.0:
            wide = drift_periods(lay[b.first:b.last + 1], b.reps, b.t_drift, b.s_drift)
            if b.top is not None:
                wide[0, 3] = b.top
            parts.append(wide)
            n_out += wide.shape[0]
        else:
            parts.append(lay[b.first:b.last + 1])
            keep.append((n_out, n_out + b.last - b.first, b.reps, b.top))
            n_out += b.last - b.first + 1
        i = b.last + 1
    parts.append(lay[i:])
    return np.vstack(parts), keep


def fold_single(
    rows: NDArray[np.float64], blocks: Sequence[Sequence[Any]]
) -> tuple[NDArray[np.float64], list[RowBlock]]:
    """Blocks of one period are just rows: drop them, applying a given top roughness to the
    first row, so a block of 1 is exactly the stack without it."""
    blocks = _blocks(blocks)
    keep: list[RowBlock] = [b for b in blocks if b.reps > 1]
    for first, _last, count, top, _t, _s in blocks:
        if count == 1 and top is not None:
            rows = rows.copy()
            rows[first, 3] = top
    return rows, keep


def _mul(m2: _Mat, m1: _Mat) -> _Mat:
    """``m2 @ m1`` rescaled by the largest entry per point."""
    a = m2[0] * m1[0] + m2[1] * m1[2]
    b = m2[0] * m1[1] + m2[1] * m1[3]
    c = m2[2] * m1[0] + m2[3] * m1[2]
    d = m2[2] * m1[1] + m2[3] * m1[3]
    s = np.maximum(np.maximum(np.abs(a), np.abs(b)), np.maximum(np.abs(c), np.abs(d)))
    s = np.where(s > 0, s, 1.0)
    return a / s, b / s, c / s, d / s


def _power(m: _Mat, n: int) -> _Mat:
    """``m`` to the power ``n >= 1`` by repeated squaring."""
    result = m
    n -= 1
    base = m
    while n:
        if n & 1:
            result = _mul(base, result)
        n >>= 1
        if n:
            base = _mul(base, base)
    return result


def _sharp(q: NDArray[np.float64], lay: NDArray[np.float64], blocks: Sequence[Sequence[Any]],
           roughness: bool) -> NDArray[np.float64]:
    """|r|^2 at ``q`` for the compact stack, no resolution, no scale."""
    n = q.size
    m_rows = lay.shape[0]
    d, sigma = lay[:, 0], lay[:, 3]
    sld = relative_sld(lay)
    kz = np.sqrt((q[:, None] / 2) ** 2 - 4 * np.pi * sld[None, :])
    ones = np.ones(n, dtype=complex)

    def step(j: int, above: int, sig: float) -> _Mat:
        ka, kb = kz[:, above], kz[:, j]
        f = (ka - kb) / (ka + kb)
        if roughness and sig > 0:
            f = f * np.exp(-2 * ka * kb * sig**2)
        p = np.exp(2j * kb * d[j]) if (j < m_rows - 1 and d[j] > 0) else ones
        return p, f, f * p, ones

    def apply(r: NDArray[np.complex128], m: _Mat) -> NDArray[np.complex128]:
        return np.asarray((m[0] * r + m[1]) / (m[2] * r + m[3]), dtype=complex)

    by_last = {b.last: (b.first, b.reps, b.top) for b in _blocks(blocks)}
    r = np.zeros(n, dtype=complex)
    j = m_rows - 1
    while j > 0:
        if j in by_last:
            first, count, top = by_last[j]
            inner: _Mat | None = None  # steps of rows last..first+1 (same in every period)
            for k in range(j, first, -1):
                s = step(k, k - 1, sigma[k])
                inner = s if inner is None else _mul(s, inner)
            sig_in = sigma[first]
            if inner is None:  # a one-row period
                period = step(first, j, sig_in)
            else:
                period = _mul(step(first, j, sig_in), inner)
            mat: _Mat | None
            if count > 1:
                mat = _power(period, count - 1)
                if inner is not None:
                    mat = _mul(inner, mat)
            else:
                mat = inner
            top_sig = sig_in if top is None else top
            outer = step(first, first - 1, top_sig)
            r = apply(r, outer if mat is None else _mul(outer, mat))
            j = first - 1
            continue
        r = apply(r, step(j, j - 1, sigma[j]))
        j -= 1
    return np.asarray(np.abs(r) ** 2, dtype=float)


def stack_span(rows: NDArray[np.float64], blocks: Sequence[Sequence[Any]]) -> float:
    """Total thickness (Angstrom) of the compact stack with its blocks written out: how far
    its reflectivity fringes reach (``calc.refl_quad``)."""
    d = rows[:, 0]
    total = float(d[1:-1].sum())
    for b in _blocks(blocks):
        total += (b.reps - 1) * float(d[b.first:b.last + 1].sum())
    return total


def parratt_blocks(
    q: ArrayLike, rows: ArrayLike, blocks: Sequence[Sequence[Any]], *, roughness: bool = True,
    scale: float = 1.0, background: float = 0.0, resolution: ArrayLike | None = None,
    smear_sigmas: float | None = None,
) -> NDArray[np.float64]:
    """Reflectivity of the compact stack ``rows`` with ``blocks`` repeated, as
    :func:`quantized.calc.reflectivity.parratt_refl` gives for :func:`expand_rows`'s output."""
    lay = np.asarray(rows, dtype=float)
    if lay.shape[0] < 2:
        raise ValueError("need at least 2 layers (incident medium + substrate)")
    q2 = np.asarray(q, dtype=float).ravel()
    smeared = gaussian_smear(
        q2, resolution,
        lambda qf: parratt_blocks(qf, lay, blocks, roughness=roughness, scale=scale,
                                  background=background),
        smear_sigmas=smear_sigmas, span=stack_span(lay, blocks), edges=branch_points(lay))
    if smeared is not None:
        return smeared
    refl = scale * _sharp(q2, lay, blocks, roughness) + background
    return np.asarray(np.maximum(refl, 0.0), dtype=float)


def reflect_rows(
    q: ArrayLike, rows: ArrayLike, blocks: Sequence[Sequence[Any]], **kw: object
) -> NDArray[np.float64]:
    """:func:`parratt_blocks` for a stack with blocks, the plain recursion (the golden
    :func:`quantized.calc.reflectivity.parratt_refl`, unchanged) for one without."""
    lay, blocks = fold_single(np.asarray(rows, dtype=float), blocks)
    if drifts(blocks):
        lay, blocks = explode_drifted(lay, blocks)
    if not blocks:
        return parratt_refl(q, lay, **kw)  # type: ignore[arg-type]
    return parratt_blocks(q, lay, blocks, **kw)  # type: ignore[arg-type]
