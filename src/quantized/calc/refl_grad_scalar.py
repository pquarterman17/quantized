r"""Exact derivatives of the scalar (Parratt) reflectivity with respect to the layer rows.

Pure calc layer (numpy only). ``|r|^2`` of a stack and its derivative with respect to EVERY
entry of the engine rows (thickness, SLD real, SLD imaginary, roughness) and to the top
roughness of each repeat block, from one forward and one backward sweep over the layers. The
cost is a few plain evaluations whatever the number of layers: reverse accumulation of the
recursion of :func:`quantized.calc.reflectivity.parratt_refl` (Parratt 1954; the adjoint of a
recursion is the standard reverse mode, Griewank & Walther, *Evaluating Derivatives*, 2nd ed.,
ch. 3). Every primitive's derivative is written out by hand.

The recursion ``r -> (f + r p) / (1 + f r p)`` (``f`` the Fresnel factor with Nevot-Croce
roughness, ``p`` the phase) has partial derivatives ``(1 - u^2) / D^2`` in ``f`` and
``(1 - f^2) / D^2`` in ``u = r p``, with ``D = 1 + f u``. A repeat block is the 2x2 matrix
product of ``calc.refl_period`` (repeated squaring); its adjoint is the matrix-product rule,
``dA = dC B^T`` and ``dB = A^T dC``, in the same ``log2(count)`` products. The per-product
rescaling of that code is treated as a constant: the reflectivity is a degree-0 homogeneous
function of the matrix, so the scale drops out of the derivative.

Adjoints are the holomorphic partial derivatives of the complex amplitude; the derivative of
``|r|^2`` is ``Re`` of their contraction with the real parameters' derivatives.

What it does at the edge of its domain (the one-sided and singular points):

* roughness 0: the derivative is exactly 0 (the Nevot-Croce factor is even in sigma); a
  caller that needs a direction there takes a difference (``calc.refl_grad_model``).
* thickness 0: the right-hand derivative (the phase is 1 there either way).
* a wave number exactly 0 (the Q of a critical edge): ``dk/dSLD = -2 pi / k`` is infinite
  there; the derivative is set to 0 at that single point so nothing turns to NaN. The value
  stays finite and the derivative of the averaged curve is an integral of an integrable
  ``1 / sqrt`` singularity, which the grids of ``calc.refl_quad_anchor`` avoid by placing no
  node on an edge.
* the incident medium: Q is measured in it, so its SLD shifts every other row's
  (``calc.reflectivity.relative_sld``); the derivative with respect to it is minus the sum of
  the others'. Its imaginary part, thickness and roughness mean nothing.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any, NamedTuple

import numpy as np
from numpy.typing import NDArray

from quantized.calc.reflectivity import relative_sld

__all__ = ["ScalarGrad", "parratt_grad"]

F64 = NDArray[np.float64]
C128 = NDArray[np.complex128]
_Mat = tuple[C128, C128, C128, C128]
_CHUNK = 8192
_TWO_PI = 2.0 * np.pi
_K_ZERO = 1e-14


class ScalarGrad(NamedTuple):
    """``|r|^2`` at the points and its derivatives (unscaled: no scale or background)."""

    value: F64  # (n,)
    rows: F64  # (n, M, 4): thickness, SLD real, SLD imaginary (engine sign), roughness
    tops: F64  # (n, B): the top roughness of each repeat block (0 where it has none)
    dq: F64  # (n,): with respect to Q


def _safe_inv(k: C128) -> C128:
    out = np.zeros_like(k)
    ok = np.abs(k) > _K_ZERO
    out[ok] = 1.0 / k[ok]
    return out


class _Node:
    """A 2x2 matrix of the block algebra with the adjoint it collects and how to pass it on."""

    __slots__ = ("bar", "back", "m")

    def __init__(self, m: _Mat, back: Callable[[_Mat], None]) -> None:
        self.m = m
        self.back = back
        self.bar: list[C128] | None = None

    def add(self, delta: Sequence[C128]) -> None:
        if self.bar is None:
            self.bar = list(delta)
        else:
            for i in range(4):
                self.bar[i] = self.bar[i] + delta[i]


class _Sweep:
    """One chunk of points: the forward recursion with its backward sweep."""

    def __init__(self, q: F64, lay: F64, blocks: Sequence[Sequence[Any]], roughness: bool) -> None:
        self.q, self.lay, self.roughness = q, lay, roughness
        n, m_rows = q.size, lay.shape[0]
        self.n, self.m_rows = n, m_rows
        self.d, self.sigma = lay[:, 0], lay[:, 3]
        sld = relative_sld(lay)
        self.kz = np.sqrt((q[None, :] / 2) ** 2 - 4 * np.pi * sld[:, None])  # (M, n)
        self.kbar = np.zeros((m_rows, n), dtype=complex)
        self.dbar = np.zeros((m_rows, n))
        self.sbar = np.zeros((m_rows, n))
        self.tbar = np.zeros((max(len(blocks), 1), n))
        self.ones = np.ones(n, dtype=complex)
        self.nodes: list[_Node] = []

    def interface(self, above: int, below: int, sig: float, slot: tuple[str, int]
                  ) -> tuple[C128, C128, Callable[[C128, C128 | None], None]]:
        """``f`` and ``p`` of the step into row ``below`` from ``above``, and the function
        that adds their adjoints to the sweep's accumulators."""
        ka, kb = self.kz[above], self.kz[below]
        s = ka + kb
        f0 = (ka - kb) / s
        rough = self.roughness and sig > 0
        e = np.exp(-2 * ka * kb * sig**2) if rough else None
        f = f0 * e if rough else f0
        d_b = float(self.d[below])
        has_p = below < self.m_rows - 1 and d_b >= 0
        p = np.exp(2j * kb * d_b) if has_p else self.ones
        target = self.sbar if slot[0] == "s" else self.tbar

        def back(fb: C128, pb: C128 | None) -> None:
            assert not rough or e is not None
            f0b = fb * e if e is not None else fb
            self.kbar[above] += f0b * (2 * kb / s**2)
            self.kbar[below] -= f0b * (2 * ka / s**2)
            if e is not None:
                eb = fb * f0
                self.kbar[above] += eb * (-2 * kb * sig**2 * e)
                self.kbar[below] += eb * (-2 * ka * sig**2 * e)
                target[slot[1]] += np.real(eb * (-4 * ka * kb * sig * e))
            if has_p and pb is not None:
                self.kbar[below] += pb * (2j * d_b * p)
                self.dbar[below] += np.real(pb * (2j * kb * p))

        return f, p, back

    # -- plain rows: the Moebius recursion on the amplitude ---------------------------------
    def row(self, r: C128, j: int) -> tuple[C128, Callable[[C128], C128]]:
        f, p, back_fp = self.interface(j - 1, j, float(self.sigma[j]), ("s", j))
        u = r * p
        den = 1 + f * u
        r_new = (f + u) / den

        def back(rb_new: C128) -> C128:
            inv2 = 1.0 / den**2
            fb = rb_new * (1 - u * u) * inv2
            ub = rb_new * (1 - f * f) * inv2
            back_fp(fb, ub * r)
            return np.asarray(ub * p, dtype=complex)

        return np.asarray(r_new, dtype=complex), back

    # -- blocks: the matrix algebra ----------------------------------------------------------
    def step(self, above: int, below: int, sig: float, slot: tuple[str, int]) -> _Node:
        f, p, back_fp = self.interface(above, below, sig, slot)

        def back(bar: _Mat) -> None:
            back_fp(bar[1] + bar[2] * p, bar[0] + bar[2] * f)

        node = _Node((p, f, f * p, self.ones), back)
        self.nodes.append(node)
        return node

    def mul(self, n2: _Node, n1: _Node) -> _Node:
        a, b = n2.m, n1.m
        c = (a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
             a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3])
        s = np.maximum(np.maximum(np.abs(c[0]), np.abs(c[1])),
                       np.maximum(np.abs(c[2]), np.abs(c[3])))
        s = np.where(s > 0, s, 1.0)

        def back(bar: _Mat) -> None:
            cb = [x / s for x in bar]
            n2.add((cb[0] * b[0] + cb[1] * b[1], cb[0] * b[2] + cb[1] * b[3],
                    cb[2] * b[0] + cb[3] * b[1], cb[2] * b[2] + cb[3] * b[3]))
            n1.add((a[0] * cb[0] + a[2] * cb[2], a[0] * cb[1] + a[2] * cb[3],
                    a[1] * cb[0] + a[3] * cb[2], a[1] * cb[1] + a[3] * cb[3]))

        node = _Node((c[0] / s, c[1] / s, c[2] / s, c[3] / s), back)
        self.nodes.append(node)
        return node

    def power(self, node: _Node, n: int) -> _Node:
        result, base = node, node
        n -= 1
        while n:
            if n & 1:
                result = self.mul(base, result)
            n >>= 1
            if n:
                base = self.mul(base, base)
        return result

    def apply(self, r: C128, node: _Node) -> tuple[C128, Callable[[C128], C128]]:
        m = node.m
        den = m[2] * r + m[3]
        r_new = (m[0] * r + m[1]) / den

        def back(rb_new: C128) -> C128:
            g = rb_new / den
            node.add((g * r, g, -g * r_new * r, -g * r_new))
            return np.asarray(rb_new * (m[0] * m[3] - m[1] * m[2]) / den**2, dtype=complex)

        return np.asarray(r_new, dtype=complex), back

    def block(self, r: C128, first: int, last: int, count: int, top: float | None, bi: int
              ) -> tuple[C128, Callable[[C128], C128]]:
        """The repeat block of rows ``first..last`` (``calc.refl_period._sharp``)."""
        sigma = self.sigma
        inner: _Node | None = None
        for k in range(last, first, -1):
            s = self.step(k - 1, k, float(sigma[k]), ("s", k))
            inner = s if inner is None else self.mul(s, inner)
        sig_in = float(sigma[first])
        st = self.step(last, first, sig_in, ("s", first))
        period = st if inner is None else self.mul(st, inner)
        mat: _Node | None
        if count > 1:
            mat = self.power(period, count - 1)
            if inner is not None:
                mat = self.mul(inner, mat)
        else:
            mat = inner
        outer = (self.step(first - 1, first, sig_in, ("s", first)) if top is None
                 else self.step(first - 1, first, float(top), ("t", bi)))
        full = outer if mat is None else self.mul(outer, mat)
        return self.apply(r, full)

    def run(self, blocks: Sequence[Sequence[Any]]) -> ScalarGrad:
        by_last = {int(b[1]): (int(b[0]), int(b[2]), b[3], i) for i, b in enumerate(blocks)}
        r = np.zeros(self.n, dtype=complex)
        backs: list[Callable[[C128], C128]] = []
        j = self.m_rows - 1
        while j > 0:
            if j in by_last:
                first, count, top, bi = by_last[j]
                r, back = self.block(r, first, j, count, top, bi)
                j = first - 1
            else:
                r, back = self.row(r, j)
                j -= 1
            backs.append(back)
        seed: C128 = np.asarray(2.0 * np.conj(r), dtype=complex)  # d|r|^2 = Re(seed dr)
        for back in reversed(backs):
            seed = back(seed)
        for node in reversed(self.nodes):
            if node.bar is not None:
                node.back(tuple(node.bar))  # type: ignore[arg-type]
        return self._gather(np.abs(r) ** 2)

    def _gather(self, value: F64) -> ScalarGrad:
        inv_k = _safe_inv(self.kz)
        pull = -_TWO_PI * self.kbar * inv_k  # per unit change of the (complex) SLD
        g_re, g_im = np.real(pull), np.real(1j * pull)
        g_re[0] = -g_re[1:].sum(axis=0)  # the incident medium shifts every other SLD
        g_im[0] = 0.0
        dq = np.real(self.kbar * inv_k * (self.q[None, :] / 4.0)).sum(axis=0)
        rows = np.stack([self.dbar, g_re, g_im, self.sbar], axis=-1)  # (M, n, 4)
        return ScalarGrad(value, np.ascontiguousarray(rows.transpose(1, 0, 2)),
                          np.ascontiguousarray(self.tbar.T), dq)


def parratt_grad(q: F64, lay: F64, blocks: Sequence[Sequence[Any]] = (), *,
                 roughness: bool = True) -> ScalarGrad:
    """``|r|^2`` of the compact stack ``lay`` (``blocks`` repeated, ``calc.refl_period``) at the
    points ``q`` and its derivatives with respect to every row entry, every block's top
    roughness and Q. ``q`` must be positive. The value equals
    :func:`quantized.calc.refl_period.parratt_blocks` (scale 1, background 0, no resolution)
    to rounding."""
    qa = np.asarray(q, dtype=float).ravel()
    lay = np.asarray(lay, dtype=float)
    parts = [_Sweep(qa[i:i + _CHUNK], lay, blocks, roughness).run(blocks)
             for i in range(0, max(qa.size, 1), _CHUNK)]
    if len(parts) == 1:
        return parts[0]
    return ScalarGrad(*(np.concatenate([p[k] for p in parts]) for k in range(4)))
