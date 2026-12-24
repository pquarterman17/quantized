"""CF / netCDF value packing: ``_FillValue``, ``scale_factor``, ``add_offset``.

A packed variable stores small integers; the physical value is
``stored * scale_factor + add_offset``, and ``_FillValue`` / ``missing_value``
(compared against the STORED number) mark cells that hold no data. Neither
scipy nor h5py applies any of this, so the importers do it here.

Pure layer: ndarray in -> ndarray out.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["NETCDF_DEFAULT_FILL", "cf_decode"]

#: What the netCDF library leaves in float cells that were never written.
NETCDF_DEFAULT_FILL = 9.969209968386869e36

_KEYS = ("_FillValue", "missing_value", "scale_factor", "add_offset", "_Unsigned")


def _numbers(value: Any) -> NDArray[Any] | None:
    arr = np.atleast_1d(np.asarray(value))
    return arr if arr.dtype.kind in "fiu" else None


def cf_decode(
    raw: NDArray[Any], attrs: Mapping[str, Any], *, netcdf: bool = False
) -> NDArray[np.float64]:
    """``raw`` (numeric) as physical float64 values; missing cells are NaN.

    ``netcdf`` also treats the netCDF default float fill as missing when the
    variable declares no ``_FillValue`` of its own."""
    present = {k: attrs[k] for k in _KEYS if k in attrs}
    data = np.asarray(raw)
    flag = present.get("_Unsigned", "")
    flag = flag.decode("latin-1") if isinstance(flag, bytes) else str(flag)
    unsigned = data.dtype.kind == "i" and flag.lower() == "true"
    stored_type = data.dtype
    if unsigned:
        data = data.view(data.dtype.str.replace("i", "u"))
    out = np.array(data, dtype=np.float64)
    missing = np.zeros(out.shape, dtype=bool)
    for key in ("_FillValue", "missing_value"):
        marks = _numbers(present[key]) if key in present else None
        if marks is None:
            continue
        if unsigned:
            marks = np.where(marks < 0, marks + 2.0 ** (8 * stored_type.itemsize), marks)
        if data.dtype.kind == "f":
            marks = marks.astype(data.dtype)  # a float64 mark on float32 data
        missing |= np.isin(data, marks)
    if netcdf and "_FillValue" not in present and data.dtype.kind == "f":
        missing |= out == NETCDF_DEFAULT_FILL
    scale = _numbers(present["scale_factor"]) if "scale_factor" in present else None
    offset = _numbers(present["add_offset"]) if "add_offset" in present else None
    if scale is not None and scale.size == 1:
        out = np.asarray(out * float(scale[0]), dtype=np.float64)
    if offset is not None and offset.size == 1:
        out = np.asarray(out + float(offset[0]), dtype=np.float64)
    out[missing] = np.nan
    return out
