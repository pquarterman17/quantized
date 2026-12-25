"""Nanonis grid spectroscopy (``.3ds``): a spectrum at every point of a grid.

Written from the file's own self-describing header (checked on a real grid:
every byte accounted for, and the stored point positions reproduce the rotated
grid the header states); no existing reader was copied.

**Layout.** latin-1 ``key=value`` lines (values may be quoted) up to
``:HEADER_END:`` and a line end, then big-endian float32, per point: ``#
Parameters (4 byte)`` values, then every channel of ``Channels`` in turn with
``Points`` values. The parameters are named, in order, by ``Fixed parameters``
followed by ``Experiment parameters``; names carry their unit in brackets
(``X (m)``). ``Grid dim`` is columns x rows, points run along the columns first.

**The sweep axis** is not stored. It runs evenly from ``Sweep Start`` to ``Sweep
End`` of each point, named by ``Sweep Signal``. A file without those two is
refused, and so is one with a segmented sweep, whose steps are not even.

**What an import is.** Two datasets: every curve in one long table
(``io/_curve_grid.py``: channels, then ``Point``, ``X``, ``Y``), and one row per
point with the point parameters. A grid stopped early holds only its finished
points; ``metadata.notes`` says how many.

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

__all__ = ["import_nanonis_3ds", "is_nanonis_3ds", "read_nanonis_3ds_books"]

_END = re.compile(rb":HEADER_END:\r?\n")
_MAX_HEADER = 1 << 20
_NAMED_UNIT = re.compile(r"^(.*?)(?<!\s)\s*\(([^()]*)\)$")
_START, _STOP = "Sweep Start", "Sweep End"


def is_nanonis_3ds(path: Path) -> bool:
    """True when the header names a grid and its channels before ``:HEADER_END:``."""
    with Path(path).open("rb") as fh:
        head = fh.read(_MAX_HEADER)
    end = _END.search(head)
    return end is not None and b"Grid dim=" in head[: end.start()]


def _split(text: str) -> tuple[str, str]:
    m = _NAMED_UNIT.match(text.strip())
    return (m.group(1).strip(), m.group(2).strip()) if m else (text.strip(), "")


def _names(header: dict[str, str], key: str) -> list[str]:
    return [n.strip() for n in header.get(key, "").split(";") if n.strip()]


def _count(header: dict[str, str], key: str) -> int:
    text = header.get(key, "")
    if not text.isdigit():
        raise ValueError(f"the Nanonis header has no usable '{key}' ({text!r})")
    return int(text)


def _header(raw: bytes, name: str) -> tuple[dict[str, str], int]:
    end = _END.search(raw, 0, _MAX_HEADER)
    if end is None:
        raise ValueError(f"not a Nanonis grid file (no :HEADER_END: line): {name}")
    header: dict[str, str] = {}
    for line in raw[: end.start()].decode("latin-1").splitlines():
        key, eq, value = line.partition("=")
        if eq:
            header.setdefault(key.strip(), value.strip().strip('"').strip())
    return header, end.end()


def read_nanonis_3ds_books(filepath: str | Path) -> list[DataStruct]:
    """The curves as one long table, then one row per point (see the module docstring)."""
    path = Path(filepath)
    raw = path.read_bytes()
    header, start = _header(raw, path.name)
    dim = re.fullmatch(r"(\d+)\s*x\s*(\d+)", header.get("Grid dim", ""))
    if dim is None:
        raise ValueError(f"the Nanonis header has no usable 'Grid dim': {path.name}")
    nx, ny = int(dim.group(1)), int(dim.group(2))
    samples = _count(header, "Points")
    channels = _names(header, "Channels")
    params = _names(header, "Fixed parameters") + _names(header, "Experiment parameters")
    n_params = _count(header, "# Parameters (4 byte)")
    if len(params) != n_params:
        raise ValueError(
            f"the Nanonis header names {len(params)} point parameters but declares {n_params}"
        )
    segmented = [k for k in header if "segment" in k.lower()]
    if _START not in params or _STOP not in params or segmented:
        raise ValueError(
            "the sweep of this Nanonis grid is not one even sweep from a stated start to a "
            "stated end, so its axis is not known. Export the spectra from Nanonis as text"
        )
    if not channels:
        raise ValueError("the Nanonis header names no channels")
    check_grid_size(nx * ny, samples)

    per_point = n_params + len(channels) * samples
    stored, rest = divmod(len(raw) - start, per_point * 4)
    if rest or not 1 <= stored <= nx * ny:
        raise ValueError(
            f"the data does not fit the header: {nx} x {ny} points of {per_point} values need "
            f"{nx * ny * per_point * 4:,} bytes, the file has {len(raw) - start:,}"
        )
    block: NDArray[np.float64] = (
        np.frombuffer(raw, dtype=">f4", offset=start).astype(np.float64).reshape(stored, per_point)
    )
    values = {name: block[:, k] for k, name in enumerate(params)}
    first, last = values[_START][:, None], values[_STOP][:, None]
    sweep = first + (last - first) * np.linspace(0.0, 1.0, samples)
    cube = block[:, n_params:].reshape(stored, len(channels), samples)

    x_name, x_unit = _split(header.get("Sweep Signal", "") or "Sweep")
    meta: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_nanonis_3ds",
        "nanonis_grid": [nx, ny],
        "nanonis_header": header,
    }
    notes: list[str] = []
    if stored < nx * ny:
        notes.append(f"The grid was stopped early: {stored:,} of {nx * ny:,} points were measured.")
    if any("[bwd]" in c for c in channels):
        notes.append(
            "Backward channels ([bwd]) are shown against the forward sweep axis, as stored."
        )
    if notes:
        meta["notes"] = notes
    split = {p: _split(p) for p in params}
    columns = [(split[p][0], values[p], split[p][1]) for p in params if split[p][0] in ("X", "Y")]
    curves = curve_grid_datastruct(
        sweep,
        [(_split(c)[0], cube[:, k], _split(c)[1]) for k, c in enumerate(channels)],
        columns,
        x_name=x_name,
        x_unit=x_unit,
        metadata=meta,
    )
    table = [(split[p][0], values[p], split[p][1] or _sweep_unit(p, x_unit)) for p in params]
    return [curves, point_table(table, metadata=meta)]


def _sweep_unit(param: str, unit: str) -> str:
    return unit if param in (_START, _STOP) else ""


def import_nanonis_3ds(filepath: str | Path) -> DataStruct:
    """Import a Nanonis ``.3ds`` grid: the curves (the registry's multi-dataset
    path also offers the point table)."""
    return read_nanonis_3ds_books(filepath)[0]
