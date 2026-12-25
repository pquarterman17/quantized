"""WSxM force-curve series (``.curves``) import -- a small in-house reader.

Written from the layout of real WSxM files (checked on two samples, every byte
accounted for), NOT from any existing reader: the Python packages for this
format carry GPL/LGPL-style licences the project's gate refuses, so none is a
dependency and none was copied.

**Layout** (all header text is latin-1 with CRLF line ends)::

    WSxM file copyright ...            line 1
    WSxM Lithography curves            line 2
    Image header size: N               N = bytes from the file start to the body
    [Section]                          blocks of ``Key: value`` lines
    ...
    [Header end]
    body: Number of rows x Number of columns values of ``Image Data Type``
          (``double`` = float64, ``float`` = float32, ``short`` or no key =
          int16, ``integer`` = int32; little endian). This is the scan image
          the curves were taken over; it is skipped, not imported.
    then one or more FZ curve blocks until the end of the file:
      FZ curve file
      Image header size: M             sections, ends ``[Header end]``
      float64 little endian, stored LINE AFTER LINE: ``Number of points``
      (z, y) pairs of line 1, then ``Number of points`` pairs of line 2
      (normally forward, then backward); ``reshape(lines, points, 2)``.
      Read as ``(points, 2 * lines)`` rows instead, each "line" would be every
      second point of both directions and Z would turn back in the middle.

Keys used: ``X axis text`` / ``Y axis text`` (``Z [#x]`` -> ``Z``), ``X axis
unit`` / ``Y axis unit``, ``Number of lines``, ``Number of points`` and the
per-line ``[Number of Points]`` counts, ``Index of this Curve``, ``Number of
Curves in this serie``, ``First Forward``, ``Conversion Factor 00`` /
``Conversion Offset 00``.

**What an import is.** One column per line of every curve, named
``<Y axis text> <curve index> forward`` / ``backward`` (``line 1`` / ``line 2``
when ``First Forward`` is not ``Yes``: the swapped order is not proven by any
file we have), in the Y axis unit. Lines that share one Z array share one X
column (both samples: one Z, bit-identical on forward and backward). If a
file's lines do have different Z, nothing is resampled: each distinct Z array
becomes its own X column and the Y columns after it are drawn against it (the
same ``origin_column_names`` / ``column_designations`` carrier an Origin book
with several X columns uses). Force constant, set point, acquisition time and
the per-curve acquisition points go to ``metadata.wsxm_*``.

**Refused, with a reason** (no value is guessed): a file that does not start
with the WSxM text, a header size that does not fit, an unknown image data
type, a truncated image or curve block, bytes left over after the last block,
a different number of points per line or against the declared count, a curve
count different from ``Number of Curves in this serie``, axis text / unit
that differs between blocks, a conversion factor that is not 1 or an offset
that is not 0 (the stored numbers may or may not already include it), and
anything over the size caps.

A standalone FZ curve file (``.cur``, the same block without the image) is NOT
read: no sample was available to check it against. The WSxM image files
(``.top``, ``.stp``, ``.adh``) are not read either; ``.gsi`` is ``io/wsxm_gsi.py``.

Pure layer.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.io._array_books import MAX_COLUMNS, table_datastruct

__all__ = ["import_wsxm_curves", "is_wsxm_curves"]

#: Most float64 values read from one file (the same budget as the Igor reader).
MAX_POINTS = 1 << 26
#: Largest file read, bytes.
MAX_BYTES = 1 << 30

_MAGIC = b"WSxM file copyright"
_BLOCK = b"FZ curve file"
_IMAGE_TYPES = {"double": "<f8", "float": "<f4", "short": "<i2", "integer": "<i4"}
_AXIS_TAG = re.compile(r"(?<!\s)\s*\[#[xy]\]\s*$", re.IGNORECASE)
_SECTION = re.compile(r"^\[(.+)\]$")
_NUMBER = re.compile(r"^\s*([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)")

_Sections = dict[str, dict[str, str]]


def is_wsxm_curves(path: Path) -> bool:
    """True when the file opens with the WSxM text and names itself a curve series."""
    with Path(path).open("rb") as fh:
        head = fh.read(256)
    return head.startswith(_MAGIC) and b"curves" in head.split(b"\n", 2)[1].lower()


def _header(raw: bytes, pos: int, what: str) -> tuple[_Sections, int]:
    """``(sections, body offset)`` of the header whose size line is the next
    ``Image header size:`` at or after ``pos``."""
    match = re.compile(rb"Image header size: *(\d+)").search(raw, pos, pos + 512)
    if match is None:
        raise ValueError(f"{what}: no 'Image header size' line")
    start = pos if what != "file" else 0
    size = int(match.group(1))
    body = start + size
    if size < match.end() - start or body > len(raw):
        raise ValueError(f"{what}: the header size {size} does not fit the file ({len(raw)} bytes)")
    lines = raw[start:body].decode("latin-1").splitlines()
    kept = [ln.strip() for ln in lines if ln.strip()]
    if not kept or kept[-1] != "[Header end]":
        raise ValueError(f"{what}: the header does not end with [Header end] at its stated size")
    sections: _Sections = {}
    current: dict[str, str] | None = None
    for line in kept:
        sec = _SECTION.match(line)
        if sec is not None:
            current = sections.setdefault(sec.group(1), {})
        elif current is not None and ":" in line:
            key, _, value = line.partition(":")
            current.setdefault(key.strip(), value.strip())
    return sections, body


def _get(sections: _Sections, key: str, section: str | None = None) -> str | None:
    for name, entries in sections.items():
        if (section is None or name == section) and key in entries:
            return entries[key]
    return None


def _int(text: str | None, what: str) -> int:
    if text is None or not text.strip().lstrip("-").isdigit():
        raise ValueError(f"{what} is missing or not a whole number ({text!r})")
    return int(text)


def _number(text: str) -> float | None:
    m = _NUMBER.match(text)
    return float(m.group(1)) if m else None


def _image_bytes(sections: _Sections) -> tuple[int, str]:
    rows = _int(_get(sections, "Number of rows"), "Number of rows")
    cols = _int(_get(sections, "Number of columns"), "Number of columns")
    kind = (_get(sections, "Image Data Type") or "short").strip().lower()
    dtype = _IMAGE_TYPES.get(kind)
    if dtype is None:
        raise ValueError(
            f"the scan image has data type {kind!r}, whose size is not known; "
            "the curve blocks after it cannot be located"
        )
    if rows < 0 or cols < 0:
        raise ValueError("the scan image has a negative size")
    return rows * cols * np.dtype(dtype).itemsize, f"{rows} x {cols} {kind}"


def _clean_axis(text: str | None, what: str) -> str:
    if text is None:
        raise ValueError(f"a curve block has no {what}")
    return _AXIS_TAG.sub("", text).strip()


class _Curve:
    def __init__(self, sections: _Sections, data: NDArray[np.float64]) -> None:
        self.sections = sections
        self.data = data  # (lines, points, 2): z, y per point


def _check_calibration(sections: _Sections, where: str) -> None:
    for key, expected, label in (
        ("Conversion Factor 00", 1.0, "factor"),
        ("Conversion Offset 00", 0.0, "offset"),
    ):
        text = _get(sections, key)
        if text is None:
            continue
        value = _number(text)
        if value is None:
            raise ValueError(f"{where}: {key} {text!r} is not a number")
        if value != expected:
            raise ValueError(
                f"{where}: {key} is {text!r}, not {expected:g}: the stored values may or may not "
                f"already include the conversion {label}, so they are not imported"
            )


def _read_curves(raw: bytes, start: int) -> list[_Curve]:
    curves: list[_Curve] = []
    pos, budget = start, 0
    while pos < len(raw):
        where = f"curve block {len(curves) + 1}"
        if not raw.startswith(_BLOCK, pos):
            raise ValueError(f"{where}: expected 'FZ curve file' at byte {pos}; found other data")
        sections, body = _header(raw, pos, where)
        lines = _int(_get(sections, "Number of lines"), f"{where}: Number of lines")
        points = _int(_get(sections, "Number of points"), f"{where}: Number of points")
        if not 1 <= lines <= MAX_COLUMNS // 2 or points < 1:
            raise ValueError(f"{where}: {lines} lines of {points} points is not a usable block")
        counts = {k: v for k, v in sections.get("Number of Points", {}).items()}
        per_line = {_int(v, f"{where}: {k}") for k, v in counts.items()}
        if (counts and per_line != {points}) or (counts and len(counts) != lines):
            raise ValueError(
                f"{where}: the lines do not all have the declared {points} points "
                f"({sorted(per_line)} in the per-line counts, {lines} lines)"
            )
        _check_calibration(sections, where)
        budget += points * lines * 2
        if budget > MAX_POINTS:
            raise ValueError("the file holds more values than the import limit")
        end = body + points * lines * 2 * 8
        if end > len(raw):
            raise ValueError(
                f"{where} is truncated: it needs {end - pos} bytes, {len(raw) - pos} remain"
            )
        data = np.frombuffer(raw, dtype="<f8", count=points * lines * 2, offset=body)
        curves.append(
            _Curve(sections, np.asarray(data, dtype=np.float64).reshape(lines, points, 2))
        )
        pos = end
    return curves


def _directions(first: dict[str, str] | None, lines: int) -> list[str]:
    if lines == 1:
        return [""]
    if lines == 2 and (first or {}).get("First Forward", "").strip().lower() == "yes":
        return ["forward", "backward"]
    return [f"line {k + 1}" for k in range(lines)]


def _same_over_blocks(curves: list[_Curve], key: str) -> str:
    values = {_get(c.sections, key) for c in curves}
    if len(values) != 1 or None in values:
        raise ValueError(f"the curve blocks disagree on {key!r}: {sorted(map(str, values))}")
    return str(values.pop())


def import_wsxm_curves(filepath: str | Path) -> DataStruct:
    """Import a WSxM ``.curves`` force-curve series as a table: one column per
    line of every curve against Z (see the module docstring)."""
    path = Path(filepath)
    if path.stat().st_size > MAX_BYTES:
        raise ValueError("the file is over the import size limit")
    raw = path.read_bytes()
    if not raw.startswith(_MAGIC):
        raise ValueError(f"not a WSxM file (no WSxM header): {path.name}")
    if b"curves" not in raw[:256].split(b"\n", 2)[1].lower():
        raise ValueError(
            "a WSxM file, but not a curve series (.curves); image files are not imported here"
        )
    top, body = _header(raw, 0, "file")
    skip, image = _image_bytes(top)
    if body + skip > len(raw):
        raise ValueError(
            f"the scan image is truncated: it needs {body + skip} bytes, the file has {len(raw)}"
        )
    curves = _read_curves(raw, body + skip)
    if not curves:
        raise ValueError("the file holds no FZ curve blocks")

    declared = {
        _int(_get(c.sections, "Number of Curves in this serie"), "Number of Curves in this serie")
        for c in curves
    }
    if declared != {len(curves)}:
        raise ValueError(
            f"the file declares {sorted(declared)} curves in the series but holds {len(curves)}"
        )
    shape = {c.data.shape for c in curves}
    if len(shape) != 1:
        raise ValueError(f"the curves differ in size ({sorted(shape)}); they cannot share a table")
    lines, points, _ = shape.pop()
    x_name = _clean_axis(_same_over_blocks(curves, "X axis text"), "X axis text") or "x"
    x_unit = _same_over_blocks(curves, "X axis unit")
    y_name = _clean_axis(_same_over_blocks(curves, "Y axis text"), "Y axis text") or "y"
    y_unit = _same_over_blocks(curves, "Y axis unit")
    labels_dir = _directions(curves[0].sections.get("Miscellaneous"), lines)
    if any(_directions(c.sections.get("Miscellaneous"), lines) != labels_dir for c in curves):
        raise ValueError("the curves disagree on which line is forward")

    indices = [_int(_get(c.sections, "Index of this Curve"), "Index of this Curve") for c in curves]
    if len(set(indices)) != len(indices):
        indices = list(range(1, len(curves) + 1))

    # distinct Z arrays, in order of first use; a line keeps the group of its own Z
    groups: list[NDArray[np.float64]] = []
    where: list[list[tuple[int, int]]] = []  # per group: (curve, line)
    for ci, curve in enumerate(curves):
        for li in range(lines):
            z = curve.data[li, :, 0]
            for gi, known in enumerate(groups):
                if np.array_equal(known, z):
                    where[gi].append((ci, li))
                    break
            else:
                groups.append(z)
                where.append([(ci, li)])
    if len(groups) > MAX_COLUMNS // 4:
        raise ValueError(
            f"the lines have {len(groups)} different Z arrays; not imported as one table"
        )

    def line_name(ci: int, li: int) -> str:
        return " ".join(p for p in (y_name, str(indices[ci]), labels_dir[li]) if p)

    multi = len(groups) > 1
    group_names: list[str] = []
    for gi, members in enumerate(where):
        dirs = {labels_dir[li] for _, li in members}
        suffix = dirs.pop() if len(dirs) == 1 else str(gi + 1)
        group_names.append(f"{x_name} {suffix}".strip() if multi else x_name)
    columns: list[tuple[str, NDArray[Any], str]] = []
    designations: dict[str, str] = {}
    for gi, members in enumerate(where):
        if gi > 0:
            columns.append((group_names[gi], groups[gi], x_unit))
            designations[group_names[gi]] = "X"
        for ci, li in members:
            name = line_name(ci, li)
            columns.append((name, curves[ci].data[li, :, 1], y_unit))
            designations[name] = "Y"
    names = [c[0] for c in columns]
    if len(set(names)) != len(names):
        raise ValueError("the curve and line names are not unique; not imported")

    general = top.get("General Info", {})
    meta: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_wsxm_curves",
        "wsxm_curves": len(curves),
        "wsxm_points_per_line": points,
        "wsxm_scan_image_skipped": image,
        "wsxm_curve_acquisition_points": [
            _get(c.sections, "Acquisition point", "Control") for c in curves
        ],
    }
    for key, header_key in (
        ("wsxm_force_constant", "Force constant"),
        ("wsxm_acquisition_time", "Acquisition time"),
    ):
        if header_key in general:
            meta[key] = general[header_key]
    setpoint = _get(top, "Set Point", "Control")
    if setpoint is not None:
        meta["wsxm_set_point"] = setpoint
    version = _get(top, "Acquired with version", "Miscellaneous")
    if version is not None:
        meta["wsxm_version"] = version
    comment = _get(top, "Comments", "Miscellaneous")
    if comment:
        meta["wsxm_comments"] = comment
    first_forward = _get(curves[0].sections, "First Forward", "Miscellaneous")
    if first_forward is not None:
        meta["wsxm_first_forward"] = first_forward
    notes: list[str] = []
    if lines == 2 and labels_dir[0] != "forward":
        notes.append(
            "First Forward is not 'Yes': lines are named line 1 / line 2, not forward / backward."
        )
    if multi:
        notes.append(
            f"The lines have {len(groups)} different Z arrays; each keeps its own Z column "
            "(nothing was resampled) and the Y columns after it are drawn against it."
        )
        meta["origin_column_names"] = names
        meta["column_designations"] = designations
    if notes:
        meta["notes"] = notes
    return table_datastruct(
        columns, x=groups[0], x_name=group_names[0], x_unit=x_unit, metadata=meta
    )
