r"""Exact derivatives of the spin-matrix reflectivity (``calc.refl_spinflip``).

Pure calc layer (numpy only). The four cross sections ``++, +-, -+, --`` of a magnetic slab
stack and their derivatives with respect to every row entry (thickness, SLD real, SLD
imaginary, roughness), every layer's magnetic SLD and its angle, and Q: one forward sweep
(the recursion of ``refl_spinflip._sharp`` written in its general 2x2 form, all four
cross-section seeds carried together) and one backward sweep, so the cost is a few plain
evaluations whatever the number of layers or parameters.

The step ``rho -> E (A^-1 B) E`` with ``A = P - rho M`` and ``B = rho P - M`` has the adjoints

    G = A^-T Xbar,   Bbar = G,   Abar = -G X^T,
    rho_bar = B_bar P^T - A_bar M^T,   P_bar = A_bar + rho^T B_bar,   M_bar = -rho^T A_bar - B_bar,

(matrix-inverse and product rules; Giles, *An extended collection of matrix derivative
results for forward and reverse mode algorithmic differentiation*, 2008). Then ``P = (t + g)/2``,
``M = (t - g) E / 2``, ``g = t k_up / k_lo`` and the Nevot-Croce factor ``E`` are differentiated
elementwise; the spinor overlap ``t = S_lower^dagger S_upper`` gives the angles. Adjoints are
the holomorphic partials of the complex amplitudes, contracted with ``Re`` at the end.

The two waves of a layer are separate variables even where the layer has no magnetic SLD (both
carry the same value there), so the derivative with respect to a magnetic SLD of 0 is the true
one-sided-symmetric slope, ``+-`` waves moving in opposite directions. Edge cases are those of
``calc.refl_grad_scalar``: roughness 0 gives derivative 0, thickness 0 the right-hand
derivative, a wave number at the floor of the engine gives derivative 0.
"""

from __future__ import annotations

from typing import NamedTuple

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_spinflip import _FOUR_PI, _K_FLOOR, _root
from quantized.calc.reflectivity import relative_sld

__all__ = ["SpinGrad", "spin_grad"]

F64 = NDArray[np.float64]
C128 = NDArray[np.complex128]
#: Points x layers swept at once: the sweep keeps ~30 complex arrays per interface, and a chunk
#: this size keeps that near 50 MB while being large enough that numpy's call overhead is small.
_BUDGET = 100_000
_TWO_PI = 2.0 * np.pi


class SpinGrad(NamedTuple):
    """The four cross sections at the points and their derivatives (unscaled)."""

    value: F64  # (4, n)
    rows: F64  # (4, n, M, 4)
    msld: F64  # (4, n, M)
    angle: F64  # (4, n, M), per degree
    dq: F64  # (4, n)


def _spinor(angle_deg: float) -> tuple[C128, C128]:
    """The spinor matrix of ``calc.refl_spinflip._spinors`` and its derivative per degree."""
    h = np.radians(angle_deg) / 2.0
    c, s = np.cos(h), np.sin(h)
    spin = np.array([[c, 1j * s], [1j * s, c]], dtype=complex)
    dspin = (np.pi / 360.0) * np.array([[-s, 1j * c], [1j * c, -s]], dtype=complex)
    return spin, dspin


def _mm(a: tuple[C128, ...], b: tuple[C128, ...]) -> tuple[C128, C128, C128, C128]:
    """``a @ b`` of 2x2 matrices held as (00, 01, 10, 11)."""
    return (a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
            a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3])


def _t(a: tuple[C128, ...]) -> tuple[C128, C128, C128, C128]:
    return (a[0], a[2], a[1], a[3])


def _sweep(q: F64, lay: F64, msld: F64, angle: F64, roughness: bool,  # noqa: C901
           seeds: tuple[int, ...]) -> SpinGrad:
    n, n_lay = q.size, lay.shape[0]
    d, sigma = lay[:, 0], lay[:, 3]
    sld = relative_sld(lay)
    q2 = (q / 2.0) ** 2
    floor = _K_FLOOR * np.maximum(q / 2.0, 1e-30)
    floor2 = floor**2
    ks: list[list[C128]] = []
    live: list[list[NDArray[np.bool_]]] = []
    for j in range(n_lay):
        pair, ok = [], []
        for sign in (1.0, -1.0):
            k = _root(q2 - _FOUR_PI * (sld[j] + sign * msld[j]))
            small = k.real**2 + k.imag**2 < floor2
            pair.append(np.where(small, floor + 0j, k))
            ok.append(~small)
        ks.append(pair)
        live.append(ok)
    spin, dspin = [], []
    for j in range(n_lay):
        if j == 0:
            spin.append(np.eye(2, dtype=complex))
            dspin.append(np.zeros((2, 2), dtype=complex))
        else:
            s_, ds_ = _spinor(float(angle[j]))
            spin.append(s_)
            dspin.append(ds_)
    zero = np.zeros(n, dtype=complex)
    rho = (zero, zero, zero, zero)
    saved = []
    for j in range(n_lay - 2, -1, -1):
        up, lo = ks[j], ks[j + 1]
        t = spin[j + 1].conj().T @ spin[j]
        rough = roughness and sigma[j + 1] > 0
        plus, minus, evals, gs = [], [], [], []
        for b in (0, 1):
            for a in (0, 1):
                tba = t[b, a]
                g = tba * up[a] / lo[b]
                e = np.exp(-2.0 * lo[b] * up[a] * sigma[j + 1] ** 2) if rough else None
                mi = 0.5 * (tba - g)
                plus.append(0.5 * (tba + g))
                minus.append(mi * e if rough else mi)
                evals.append(e)
                gs.append(g)
        pm, mm = tuple(plus), tuple(minus)
        rm = _mm(rho, mm)
        rp = _mm(rho, pm)
        a_ = tuple(pm[i] - rm[i] for i in range(4))
        b_ = tuple(rp[i] - mm[i] for i in range(4))
        det = a_[0] * a_[3] - a_[1] * a_[2]
        x = ((a_[3] * b_[0] - a_[1] * b_[2]) / det, (a_[3] * b_[1] - a_[1] * b_[3]) / det,
             (a_[0] * b_[2] - a_[2] * b_[0]) / det, (a_[0] * b_[3] - a_[2] * b_[1]) / det)
        phase = j > 0 and d[j] >= 0
        if phase:
            e0, e1 = np.exp(1j * up[0] * d[j]), np.exp(1j * up[1] * d[j])
            xp = (e0 * x[0] * e0, e0 * x[1] * e1, e1 * x[2] * e0, e1 * x[3] * e1)
        else:
            e0 = e1 = None
            xp = x
        saved.append((j, rho, pm, mm, a_, det, x, (e0, e1) if phase else None, evals, gs, t,
                      bool(rough)))
        rho = xp
    value = np.stack([np.abs(rho[0]) ** 2, np.abs(rho[2]) ** 2, np.abs(rho[1]) ** 2,
                      np.abs(rho[3]) ** 2])[list(seeds)]

    # ---- backward, the four cross sections as four seeds ---------------------------------
    sd = len(seeds)
    z = np.zeros((sd, n), dtype=complex)
    xb = [z.copy() for _ in range(4)]
    for s_i, xs in enumerate(seeds):
        ent = (0, 2, 1, 3)[xs]  # ++ r00, +- r10, -+ r01, -- r11
        xb[ent][s_i] = 2.0 * np.conj(rho[ent])
    kbar = [[np.zeros((sd, n), dtype=complex) for _ in range(2)] for _ in range(n_lay)]
    dbar = np.zeros((n_lay, sd, n))
    sbar = np.zeros((n_lay, sd, n))
    abar = np.zeros((n_lay, sd, n))
    for (j, rho_in, pm, mm, a_, det, x, ph, evals, gs, t, _rough) in reversed(saved):
        up_k, lo_k = ks[j], ks[j + 1]
        if ph is not None:
            e0, e1 = ph
            xpb = xb
            xb = [e0 * xpb[0] * e0, e0 * xpb[1] * e1, e1 * xpb[2] * e0, e1 * xpb[3] * e1]
            eb0 = 2 * xpb[0] * e0 * x[0] + xpb[1] * x[1] * e1 + xpb[2] * e1 * x[2]
            eb1 = 2 * xpb[3] * e1 * x[3] + xpb[1] * e0 * x[1] + xpb[2] * x[2] * e0
            for a, (eb, e) in enumerate(((eb0, e0), (eb1, e1))):
                kbar[j][a] += eb * (1j * d[j] * e)
                dbar[j] += np.real(eb * (1j * up_k[a] * e))
        g00 = (a_[3] * xb[0] - a_[2] * xb[2]) / det
        g01 = (a_[3] * xb[1] - a_[2] * xb[3]) / det
        g10 = (-a_[1] * xb[0] + a_[0] * xb[2]) / det
        g11 = (-a_[1] * xb[1] + a_[0] * xb[3]) / det
        bb = (g00, g01, g10, g11)
        ab = (-(g00 * x[0] + g01 * x[1]), -(g00 * x[2] + g01 * x[3]),
              -(g10 * x[0] + g11 * x[1]), -(g10 * x[2] + g11 * x[3]))
        rt_a = _mm(_t(rho_in), ab)
        rt_b = _mm(_t(rho_in), bb)
        rho_bar = tuple(a - b for a, b in zip(_mm(bb, _t(pm)), _mm(ab, _t(mm)), strict=True))
        p_bar = tuple(ab[i] + rt_b[i] for i in range(4))
        m_bar = tuple(-rt_a[i] - bb[i] for i in range(4))
        t_bar = []
        idx = 0
        for b in (0, 1):
            for a in (0, 1):
                e = evals[idx]
                ef = 1.0 if e is None else e
                tba, g = t[b, a], gs[idx]
                gb = 0.5 * p_bar[idx] - 0.5 * ef * m_bar[idx]
                tb = 0.5 * p_bar[idx] + 0.5 * ef * m_bar[idx]
                tb = tb + gb * up_k[a] / lo_k[b]
                kbar[j][a] += gb * tba / lo_k[b]
                kbar[j + 1][b] -= gb * g / lo_k[b]
                if e is not None:
                    eb = m_bar[idx] * 0.5 * (tba - g)
                    s2 = sigma[j + 1] ** 2
                    kbar[j + 1][b] += eb * (-2.0 * up_k[a] * s2 * e)
                    kbar[j][a] += eb * (-2.0 * lo_k[b] * s2 * e)
                    sbar[j + 1] += np.real(eb * (-4.0 * lo_k[b] * up_k[a] * sigma[j + 1] * e))
                t_bar.append(tb)
                idx += 1
        da_up = spin[j + 1].conj().T @ dspin[j]  # d t / d angle[j]
        da_lo = dspin[j + 1].conj().T @ spin[j]  # d t / d angle[j + 1]
        for k_ang, dt in ((j, da_up), (j + 1, da_lo)):
            abar[k_ang] += np.real(sum(t_bar[2 * b + a] * dt[b, a]
                                       for b in (0, 1) for a in (0, 1)))
        xb = list(rho_bar)

    g_re = np.zeros((n_lay, sd, n))
    g_im = np.zeros((n_lay, sd, n))
    g_m = np.zeros((n_lay, sd, n))
    dq = np.zeros((sd, n))
    for j in range(n_lay):
        pulls = []
        for s_i in (0, 1):
            k = ks[j][s_i]
            inv = np.where(live[j][s_i], 1.0 / np.where(np.abs(k) > 0, k, 1.0), 0.0)
            pulls.append(-_TWO_PI * kbar[j][s_i] * inv)
            dq += np.real(kbar[j][s_i] * inv * (q / 4.0))
        g_re[j] = np.real(pulls[0] + pulls[1])
        g_im[j] = np.real(1j * (pulls[0] + pulls[1]))
        g_m[j] = np.real(pulls[0] - pulls[1])
    g_re[0] = -g_re[1:].sum(axis=0)
    g_im[0] = 0.0
    rows = np.stack([dbar, g_re, g_im, sbar], axis=-1)  # (M, sd, n, 4)
    return SpinGrad(value, np.ascontiguousarray(rows.transpose(1, 2, 0, 3)),
                    np.ascontiguousarray(g_m.transpose(1, 2, 0)),
                    np.ascontiguousarray(abar.transpose(1, 2, 0)), dq)


def spin_grad(q: F64, lay: F64, msld: F64, angle: F64, *, roughness: bool = True,
              seeds: tuple[int, ...] = (0, 1, 2, 3)) -> SpinGrad:
    """Cross sections ``(++, +-, -+, --)`` at ``q`` (positive) of the stack and their derivatives
    with respect to the row entries, magnetic SLDs, angles (degrees) and Q. The value equals
    ``calc.refl_spinflip.cross_sections`` without resolution to rounding. ``seeds`` are the
    indices into ``CHANNELS`` wanted (the leading axis of the result follows them): the
    backward sweep costs in proportion."""
    qa = np.asarray(q, dtype=float).ravel()
    lay = np.asarray(lay, dtype=float)
    m = np.broadcast_to(np.asarray(msld, dtype=float), (lay.shape[0],)).copy()
    a = np.broadcast_to(np.asarray(angle, dtype=float), (lay.shape[0],)).copy()
    chunk = int(np.clip(_BUDGET // lay.shape[0], 1024, 16384))
    parts = [_sweep(qa[i:i + chunk], lay, m, a, roughness, seeds)
             for i in range(0, max(qa.size, 1), chunk)]
    if len(parts) == 1:
        return parts[0]
    return SpinGrad(*(np.concatenate([p[k] for p in parts], axis=1) for k in range(5)))
