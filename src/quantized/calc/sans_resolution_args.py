"""The resolution a fit request carries, as ``smeared_curve`` takes it.

Pure calc layer. For a small-angle model whose data have a bound Q uncertainty, Curve Fit sends
the per-point values (``resolution``), what they are (``pinhole``: the Gaussian sigma of Q;
``slit``: the slit length dQl, a constant) and the column's name. Shared by the single, batch
and global fits.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Literal

import numpy as np
from numpy.typing import NDArray

from .fit_guess_sans import SANS_MODELS
from .sans_model_fit import smeared_curve

__all__ = ["Resolution", "resolve", "smeared_model_fcn"]

F64 = NDArray[np.float64]
Kind = Literal["pinhole", "slit"]


class Resolution:
    """One dataset's resolution: ``dq`` (pinhole, per point) or ``slit`` (one length)."""

    def __init__(self, values: Sequence[float], kind: Kind, name: str, n: int) -> None:
        arr = np.asarray(values, dtype=float)
        if arr.shape != (n,):
            raise ValueError(
                f"the resolution column has {arr.size} values for {n} points; they must match"
            )
        if not bool(np.all(np.isfinite(arr))):
            raise ValueError("the resolution column has a gap (a non-finite value) in the rows")
        self.kind: Kind = kind
        self.name = name
        self.dq: F64 | None = None
        self.slit: float | None = None
        if kind == "slit":
            self.slit = float(np.max(np.abs(arr)))
            if not self.slit > 0:
                raise ValueError(f"the slit length column {name} is zero: nothing to smear by")
        else:
            self.dq = np.abs(arr)

    @property
    def mode(self) -> str:
        return self.kind


def resolve(
    model: str,
    x: Sequence[float],
    values: Sequence[float] | None,
    kind: Kind,
    name: str,
) -> Resolution | None:
    """``None`` without values; ValueError for a model that is not small-angle or Q <= 0."""
    if values is None:
        return None
    if model not in SANS_MODELS:
        raise ValueError("only the small-angle models (SANS sphere, shell, cylinder) are smeared")
    if not bool(np.all(np.asarray(x, dtype=float) > 0)):
        raise ValueError("a smeared fit needs every Q above zero; leave the Q <= 0 rows out")
    return Resolution(values, kind, name, len(x))


def smeared_model_fcn(model: str, res: Resolution) -> Callable[[F64, F64], F64]:
    """``fcn(x, p)`` for ``curve_fit``: the registry model averaged over ``res``."""

    def fcn(xx: F64, pp: F64) -> F64:
        return smeared_curve(model, np.asarray(xx, dtype=float), pp, res.dq, res.slit)

    return fcn


def smearing_fields(model: str, res: Resolution | None) -> dict[str, str]:
    """What a fit response says about smearing: nothing for a model that is not small-angle."""
    if model not in SANS_MODELS:
        return {}
    return {"smearing": "none"} if res is None else {"smearing": res.mode, "smearedBy": res.name}
