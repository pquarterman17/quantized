"""WSxM spectroscopy imaging (``.gsi``): a force curve at every pixel of a scan.

Written from real files (every byte accounted for), not from an existing
reader; see ``io/wsxm_curves.py`` for why.

**Layout.** The WSxM text header (``Image header size: N``, ``[Section]`` blocks
of ``Key: value``), then ``Number of rows`` x ``Number of columns`` little-endian
int16 of topography, then ``Number of points per ramp`` images of the same size:
image ``k`` holds every pixel's signal at ramp value ``k``, which
``[Spectroscopy images ramp value list]`` gives with its unit (``Image 007: 1.2
nm``; the steps are uneven for a sine ramp).

**Scaling.** Signal = stored value x ``ADC to V conversion factor``, in V. The
input channel's own conversion (``Conversion factor 0 for input channel``) must
be 1 V with offset 0, else the file is refused. The header lists the smallest
and largest stored value of every image (WSxM lists those of the absolute value
for some channels): they must match the data, so a file read in the wrong
layout cannot import. The topography spans ``Z Amplitude``; heights are given
from the lowest pixel, and only when the header's own extremes match.

Pixels are given as ``Column`` and ``Row`` (1, 2, ...), not as a length: the scan
size is in the metadata, and whether it spans pixel centres or edges is not
stated.

**What an import is.** Every curve in one long table (``io/_curve_grid.py``),
then one row per pixel with its height.

Pure layer.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.io._curve_grid import check_grid_size, curve_grid_datastruct, point_table
from quantized.io.wsxm_curves import _get, _header, _int, _Sections

__all__ = ["import_wsxm_gsi", "is_wsxm_gsi", "read_wsxm_gsi_books"]

_MAGIC = b"WSxM file copyright"
_KIND = b"Spectroscopy Imaging Image file"
_RAMP = "Spectroscopy images ramp value list"
_EXTREMES = "maxmins list"
_QUANTITY = re.compile(r"^\s*([-+]?\d+(?:\.\d*)?(?:[eE][-+]?\d+)?)\s*(\S*)\s*$")


def is_wsxm_gsi(path: Path) -> bool:
    """True when the first two lines name a WSxM spectroscopy imaging file."""
    with Path(path).open("rb") as fh:
        head = fh.read(256)
    return head.startswith(_MAGIC) and _KIND in head


def _quantity(sections: _Sections, key: str, section: str | None = None) -> tuple[float, str]:
    text = _get(sections, key, section)
    m = _QUANTITY.match(text or "")
    if m is None:
        raise ValueError(f"the WSxM header has no usable '{key}' ({text!r})")
    return float(m.group(1)), m.group(2)


def _ramp(sections: _Sections, count: int) -> tuple[NDArray[np.float64], str]:
    pairs = [_quantity(sections, f"Image {k:03d}", _RAMP) for k in range(count)]
    units = {u for _, u in pairs}
    if len(units) != 1:
        raise ValueError(f"the ramp values have different units ({sorted(units)})")
    return np.array([v for v, _ in pairs]), units.pop()


def _check_extremes(sections: _Sections, images: NDArray[np.int64]) -> str | None:
    """Compare every image with the extremes the header lists; a note when
    those are of the absolute value."""
    count = images.shape[0]
    listed = np.array(
        [
            [
                _quantity(sections, f"Image {k:03d} {end} spectroscopy data", _EXTREMES)[0]
                for end in ("minimum", "maximum")
            ]
            for k in range(count)
        ]
    )
    flat = images.reshape(count, -1)
    if np.array_equal(listed, np.column_stack([flat.min(axis=1), flat.max(axis=1)])):
        return None
    size = np.abs(flat)
    if np.array_equal(listed, np.column_stack([size.min(axis=1), size.max(axis=1)])):
        return (
            "The file lists this channel's extremes without their sign; "
            "the values here keep the stored sign."
        )
    raise ValueError(
        "the values do not match the smallest and largest values the header lists, "
        "so the layout of this file is not the known one"
    )


def _heights(
    sections: _Sections, topo: NDArray[np.int64]
) -> tuple[NDArray[np.float64], str] | None:
    try:
        low, _ = _quantity(sections, "Topography minimum", _EXTREMES)
        high, _ = _quantity(sections, "Topography maximum", _EXTREMES)
        span, unit = _quantity(sections, "Z Amplitude", "General Info")
    except ValueError:
        return None
    if (low, high) != (topo.min(), topo.max()) or high <= low or not unit:
        return None
    return (topo - low).astype(float) * span / (high - low), unit


def read_wsxm_gsi_books(filepath: str | Path) -> list[DataStruct]:
    """The curves as one long table, then one row per pixel (see the module docstring)."""
    path = Path(filepath)
    raw = path.read_bytes()
    if not raw.startswith(_MAGIC) or _KIND not in raw[:256]:
        raise ValueError(f"not a WSxM spectroscopy imaging file: {path.name}")
    head, body = _header(raw, 0, "file")
    rows = _int(_get(head, "Number of rows"), "Number of rows")
    cols = _int(_get(head, "Number of columns"), "Number of columns")
    ramp_points = _int(_get(head, "Number of points per ramp"), "Number of points per ramp")
    kind = (_get(head, "Image Data Type") or "").strip().lower()
    if kind != "short":
        raise ValueError(f"the images have data type {kind!r}; only 'short' is read")
    if rows < 1 or cols < 1:
        raise ValueError("the scan has no pixels")
    check_grid_size(rows * cols, ramp_points)
    need = body + (ramp_points + 1) * rows * cols * 2
    if need != len(raw):
        raise ValueError(
            f"the data does not fit the header: {ramp_points} images of {rows} x {cols} and the "
            f"topography need {need:,} bytes in all, the file has {len(raw):,}"
        )
    stack = np.frombuffer(raw, dtype="<i2", offset=body).astype(np.int64)
    stack = stack.reshape(ramp_points + 1, rows * cols)
    topo, images = stack[0], stack[1:]
    volts, _ = _quantity(head, "ADC to V conversion factor")
    factor = _quantity(head, "Conversion factor 0 for input channel")
    offset, _ = _quantity(head, "Conversion offset 0 for input channel")
    if factor != (1.0, "V") or offset != 0.0:
        raise ValueError(
            f"the channel has its own conversion ({factor[0]:g} {factor[1]}, offset {offset:g}), "
            "which is not known to apply to the stored values; not imported"
        )
    ramp, ramp_unit = _ramp(head, ramp_points)
    note = _check_extremes(head, images)

    channel = _get(head, "Acquisition channel") or "Signal"
    axis = _get(head, "Output channel") or "Ramp"
    direction = _get(head, "Spectroscopy direction") or ""
    general = head.get("General Info", {})
    meta: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_wsxm_gsi",
        "wsxm_grid": [cols, rows],
        "wsxm_scan_size": [
            _get(head, "X Amplitude", "Control"),
            _get(head, "Y Amplitude", "Control"),
        ],
        "wsxm_ramp_direction": direction,
    }
    if "Force constant" in general:
        meta["wsxm_force_constant"] = general["Force constant"]
    if note:
        meta["notes"] = [note]
    row, col = np.divmod(np.arange(rows * cols), cols)
    where = [("Column", col + 1.0, ""), ("Row", row + 1.0, "")]
    curves = curve_grid_datastruct(
        ramp,
        [(channel, images.T * volts, "V")],
        where,
        x_name=axis,
        x_unit=ramp_unit,
        metadata=meta,
    )
    heights = _heights(head, topo)
    if heights is None:
        return [curves]
    return [curves, point_table([*where, ("Height", *heights)], metadata=meta)]


def import_wsxm_gsi(filepath: str | Path) -> DataStruct:
    """Import a WSxM ``.gsi`` force volume: the curves (the registry's
    multi-dataset path also offers the pixel table)."""
    return read_wsxm_gsi_books(filepath)[0]
