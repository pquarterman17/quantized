"""The converged resolution integral, the slow way: the oracle the smearing is judged by.

Every point is averaged over +-``n_sigma`` of its Gaussian on its own uniform grid of
``per_sigma`` nodes per sigma (the curve is even in Q, so a window below 0 folds back). The
critical edge of a reflectivity curve makes the error of this rule fall only like
``per_sigma ** -1.5``, so it is meant for a handful of points and 500 nodes per sigma
(error of order 1e-6), not for a whole data set.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
from numpy.typing import ArrayLike, NDArray


def dense_smear(q: ArrayLike, sigma: ArrayLike,
                evaluate: Callable[[NDArray[np.float64]], NDArray[np.float64]],
                *, per_sigma: int = 500, n_sigma: float = 8.0) -> NDArray[np.float64]:
    qa = np.atleast_1d(np.asarray(q, dtype=float))
    sg = np.broadcast_to(np.asarray(sigma, dtype=float), qa.shape)
    off = np.linspace(-n_sigma, n_sigma, int(2 * n_sigma * per_sigma) + 1)
    w = np.exp(-0.5 * off**2)
    w[[0, -1]] *= 0.5
    out = []
    for qi, si in zip(qa, sg, strict=True):
        if si <= 0:
            out.append(np.asarray(evaluate(np.array([qi])), dtype=float)[..., 0])
            continue
        r = np.asarray(evaluate(np.maximum(np.abs(qi + si * off), 1e-6)), dtype=float)
        out.append((r * w).sum(axis=-1) / w.sum())
    return np.asarray(np.stack(out, axis=-1), dtype=float)
