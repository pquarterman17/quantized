"""The ``/api/peaks/find`` response body, shared by the peak finders."""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.routes._arrayresults import fingerprint, lean_array_fields
from quantized.routes._payload import jsonify, to_jsonable


def find_response(
    x: ArrayLike, y: ArrayLike, peaks: list[dict[str, Any]],
    background: NDArray[np.float64], *, return_background: bool, display_points: int | None,
) -> dict[str, Any]:
    """Peaks + background, or peaks + the lean result handle (P4 phase 4)."""
    if return_background:
        return {"peaks": to_jsonable(peaks), "background": jsonify(background)}
    return {
        "peaks": to_jsonable(peaks),
        **lean_array_fields(
            "background", "background", background, display_points, digest=fingerprint(x, y),
        ),
    }
