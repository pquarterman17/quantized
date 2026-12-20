"""``POST /api/peaks/find-xrd`` -- powder-XRD peak search with its screens.

Wraps :func:`quantized.calc.peak_xrd.find_xrd_peaks`: the standard detector in
XRD mode (count-noise thresholds, neighbours resolved at the pattern's own
resolution) plus the broad-hump, K-alpha2 and satellite screens and the
weak-neighbour residual search. Takes the ``/find`` settings; the response is the
``/find`` body plus ``rejected``: each candidate that was removed, with its
``kind`` (``broad`` | ``pedestal`` | ``ka2`` | ``satellite`` | ``dropped``) and the
reason, so nothing leaves the list silently. ``source`` names the lines the search
used (declared by the file, or the named ``anode``) and ``ka2`` whether the data
carry a K-alpha2 at all. ``GET /api/peaks/xray-sources`` is the one source table.
Validate -> call -> serialize.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Response

from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.xray_sources import ANODES, ASSUMED_ANODE, resolve_source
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
    # A single declared wavelength (monochromated beam: no doublet), and the anode
    # of ``GET /xray-sources`` to assume when the data declare no lines. Declared
    # lines always win over ``anode``.
    wavelength_a: float | None = None
    anode: Literal["Cu", "Co", "Mo", "Cr", "Fe", "Ag"] | None = None
    # False: the user turned the K-alpha doublet off (satellites are still screened).
    doublet: bool = True


@router.get("/xray-sources")
def xray_sources() -> dict[str, Any]:
    """The anode table (K-alpha1/2, K-beta, ratio) and the anode assumed by default."""
    return {
        "assumed": ASSUMED_ANODE,
        "anodes": [
            {"name": a.name, "ka1_a": a.ka1, "ka2_a": a.ka2, "kb_a": a.kb, "ka2_ratio": a.ratio}
            for a in ANODES.values()
        ],
    }


@router.post("/find-xrd")
def find_xrd(req: FindXrdPeaksRequest, response: Response) -> dict[str, Any]:
    """Find reflections in a powder pattern; returns peaks, background, rejected."""
    x, y = source_xy(req, response)
    src = resolve_source(
        req.ka1_a, req.ka2_a, req.ka2_ratio, req.wavelength_a, req.anode, req.doublet
    )
    info: dict[str, Any] = {}
    peaks, background, rejected = call_calc(
        find_xrd_peaks, x, y, ka2=src.spec, wavelength=src.wavelength, info=info,
        # only what the client set: the calc's XRD defaults (e.g. a width floor that follows
        # the scan step) must not be overridden by the request model's generic ones
        # (and a max width of 0 = automatic is the calc's own 10 deg: wider is a hump)
        **{
            k: getattr(req, k) for k in _FIND_FIELDS
            if k in req.model_fields_set and not (k == "max_width_deg" and not req.max_width_deg)
        },
    )
    body = find_response(
        x, y, peaks, background, return_background=req.return_background,
        display_points=req.display_points,
    )
    ka2 = info.get("ka2")
    used = src.spec is not None and (ka2 is None or ka2["present"] is not False)
    source = {
        "origin": src.origin, "anode": src.anode, "wavelength_a": src.wavelength,
        "ka1_a": src.spec.l1 if src.spec else None, "ka2_a": src.spec.l2 if src.spec else None,
        "ka2_ratio": src.spec.ratio if src.spec else None, "doublet": used,
    }
    return {**body, "rejected": to_jsonable(rejected), "source": source, "ka2": ka2}
