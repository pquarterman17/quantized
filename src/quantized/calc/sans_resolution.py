"""Instrument resolution of small-angle data: pinhole (Gaussian dQ) and slit (dQl) smearing.

Pure calc layer. A measured curve is the model averaged over the instrument's Q spread,
so a model is compared with data after the same average (SasView's approach), instead of
the data being desmeared.

* pinhole: ``I_s(q) = integral I(q') G(q'; q, dq) dq' / integral G dq'`` over ``q +- 3 dq``
  (the Gaussian's sigma ``dq`` is the file's resolution column). Q' is kept above a small
  floor (1 % of q) because ``I`` is not defined at ``q' <= 0``; the weights are normalised
  over what is kept, as SasView does.
* slit (USANS, the file's ``dQl``): ``I_s(q) = (1/L) integral_0^L I(sqrt(q^2 + u^2)) du``,
  ``L`` the slit length in Q. The slit width (dQw) is not used.

Both are Gauss-Legendre sums with the nodes and weights of every point built ONCE by
``pinhole_nodes`` / ``slit_nodes`` and applied with ``smear`` to any model on those nodes.
The number of nodes grows with ``size`` (a length scale of the model in 1/Q units, the
largest length in it): a particle of radius R rings with period pi/R in Q, and the sum needs
enough nodes per ring. ``size = 0`` is for smooth models (a power law).
"""

from __future__ import annotations

from collections.abc import Callable
from functools import lru_cache

import numpy as np
from numpy.typing import ArrayLike, NDArray

__all__ = ["pinhole_nodes", "slit_nodes", "smear", "Nodes", "n_nodes"]

F64 = NDArray[np.float64]
Nodes = tuple[F64, F64]  # (q' of every point, weights): both (n_points, n_nodes)
_FLOOR = 1e-2  # lowest q' as a fraction of q
_N_MIN, _N_MAX, _N_STEP = 40, 1600, 32


@lru_cache(maxsize=64)
def _legendre(n: int) -> tuple[F64, F64]:
    """Gauss-Legendre nodes and weights (cached: finding 1000 of them is slow)."""
    t, w = np.polynomial.legendre.leggauss(n)
    return np.asarray(t, dtype=float), np.asarray(w, dtype=float)


def n_nodes(span: float, size: float) -> int:
    """Nodes for an integration range ``span`` in Q, for a model ringing with period pi/size."""
    cycles = max(size, 0.0) * max(span, 0.0) / np.pi
    n = int(np.ceil((5.0 * cycles + _N_MIN) / _N_STEP)) * _N_STEP  # few distinct n: each is cached
    return min(n, _N_MAX)


def pinhole_nodes(q: ArrayLike, dq: ArrayLike, size: float = 0.0, n_sigma: float = 3.0) -> Nodes:
    """Nodes and normalised Gaussian weights for each ``q`` with sigma ``dq`` (``dq <= 0`` or not
    finite: no smearing, all nodes at ``q``)."""
    qa = np.asarray(q, dtype=float)
    da = np.asarray(dq, dtype=float)
    if qa.shape != da.shape or qa.ndim != 1:
        raise ValueError("q and dQ must be one-dimensional and the same length")
    if not np.all(qa > 0):
        raise ValueError("Q must be above zero to smear")
    ok = np.isfinite(da) & (da > 0)
    d = np.where(ok, da, 0.0)
    lo = np.maximum(qa - n_sigma * d, _FLOOR * qa)
    hi = qa + n_sigma * d
    n = n_nodes(float(np.max(hi - lo, initial=0.0)), size)
    t, wt = _legendre(n)
    nodes = 0.5 * (hi - lo)[:, None] * t[None, :] + 0.5 * (hi + lo)[:, None]
    gauss = np.exp(-0.5 * ((nodes - qa[:, None]) / np.where(ok, d, 1.0)[:, None]) ** 2)
    w = 0.5 * (hi - lo)[:, None] * wt[None, :] * gauss
    w = w / w.sum(axis=1, keepdims=True)
    # no resolution: the model at q itself
    nodes = np.where(ok[:, None], nodes, qa[:, None])
    w = np.where(ok[:, None], w, 1.0 / n)
    return nodes, w


def slit_nodes(q: ArrayLike, length: float, size: float = 0.0) -> Nodes:
    """Nodes and weights of ``(1/L) integral_0^L I(sqrt(q^2+u^2)) du`` for each ``q``.

    The integral is done in ``s`` with ``u = q sinh s`` (q' = q cosh s): the integrand varies on the
    scale of q where q is far below L, which a plain sum over u would miss."""
    qa = np.asarray(q, dtype=float)
    if qa.ndim != 1 or not np.all(qa > 0):
        raise ValueError("Q must be one-dimensional and above zero to smear")
    if not (np.isfinite(length) and length > 0):
        raise ValueError("the slit length must be above zero")
    smax = np.arcsinh(length / qa)
    top = np.sqrt(qa**2 + length**2)
    n = n_nodes(float(np.max(top - qa)), size)
    t, wt = _legendre(n)
    s = 0.5 * smax[:, None] * (t[None, :] + 1.0)
    nodes = qa[:, None] * np.cosh(s)
    w = 0.5 * smax[:, None] * wt[None, :] * nodes / length  # du = q cosh(s) ds
    return nodes, w


def smear(fn: Callable[[F64], F64], nodes: Nodes) -> F64:
    """``fn`` (a model of Q) averaged over the nodes of every point."""
    q, w = nodes
    vals = np.asarray(fn(q.ravel()), dtype=float).reshape(q.shape)
    return np.asarray((w * vals).sum(axis=1), dtype=float)
