"""The route half of a smeared small-angle fit: a 422 for what cannot be smeared."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Literal, Protocol

import numpy as np
from fastapi import HTTPException
from numpy.typing import NDArray

from quantized.calc.sans_resolution_args import Resolution, resolve, smeared_model_fcn
from quantized.routes._errors import CALC_ERRORS

F64 = NDArray[np.float64]


class Carries(Protocol):
    """A request (single fit, or one dataset of a global fit) that may carry a resolution."""

    resolution: list[float] | None
    resolution_kind: Literal["pinhole", "slit"]
    resolution_name: str


def smearing_for(
    model: str, x: Sequence[float], req: Carries
) -> tuple[Resolution | None, Callable[[F64, F64], F64] | None]:
    """The resolution of one series and its smeared model function (both None: not smeared)."""
    try:
        res = resolve(model, x, req.resolution, req.resolution_kind, req.resolution_name)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return res, None if res is None else smeared_model_fcn(model, res)
