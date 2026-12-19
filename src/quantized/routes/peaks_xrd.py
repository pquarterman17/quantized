"""``POST /api/peaks/find-xrd`` -- powder-XRD peak search with its screens.

Wraps :func:`quantized.calc.peak_xrd.find_xrd_peaks`: the standard detector in
XRD mode (count-noise thresholds, neighbours resolved at the pattern's own
resolution) plus the broad-hump and K-alpha2 screens and the weak-neighbour
residual search. Takes the ``/find`` settings; the response is the ``/find``
body plus ``rejected``: each candidate that was removed, with its ``kind``
(``broad`` | ``ka2``) and the reason, so nothing leaves the list silently.
Validate -> call -> serialize.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Response

from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.routes._datasetrows import source_xy
from quantized.routes._errors import call_calc
from quantized.routes._findresponse import find_response
from quantized.routes._kalines import KaLinesFields
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import to_jsonable
from quantized.routes.peaks import FindPeaksRequest

router = APIRouter(prefix="/api/peaks", tags=["peaks"], route_class=OffloopJSONRoute)

# The residual finder's knobs; the derivative finders and `strict_prominence`
# (always on here) are not part of the XRD search.
_FIND_FIELDS = (
    "snr_threshold", "min_separation", "max_peaks", "max_window_deg", "min_width_deg",
    "max_width_deg", "min_prominence", "sensitivity", "bg_method", "bg_poly_degree",
    "bg_iterative",
)


class FindXrdPeaksRequest(FindPeaksRequest, KaLinesFields):
    pass


@router.post("/find-xrd")
def find_xrd(req: FindXrdPeaksRequest, response: Response) -> dict[str, Any]:
    """Find reflections in a powder pattern; returns peaks, background, rejected."""
    x, y = source_xy(req, response)
    peaks, background, rejected = call_calc(
        find_xrd_peaks, x, y, ka2=req.spec(),
        # only what the client set: the calc's XRD defaults (e.g. a width floor that follows
        # the scan step) must not be overridden by the request model's generic ones
        **{k: getattr(req, k) for k in _FIND_FIELDS if k in req.model_fields_set},
    )
    body = find_response(
        x, y, peaks, background, return_background=req.return_background,
        display_points=req.display_points,
    )
    return {**body, "rejected": to_jsonable(rejected)}
