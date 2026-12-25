"""EMSA/MAS spectrum files (``.msa``, ISO 22029): one EDS, EELS, ... spectrum as text.

Written from the published standard's own layout: ``#KEYWORD -unit: value`` lines,
the first naming the format and ``#SPECTRUM`` the last; then the data up to
``#ENDOFDATA``. ``#DATATYPE`` says what the numbers are:

* ``XY``: pairs of x and y, read as written;
* ``Y``: y values only; channel ``i`` (from 0) is at ``OFFSET + i * XPERCHAN``.

Units and names are the file's own (``XUNITS`` / ``YUNITS``, ``XLABEL`` /
``YLABEL``; the last one counts when a keyword is repeated). Every keyword is
kept in ``metadata.emsa_header``.

**Refused, with a reason:** a file without the format line, an unknown data
type, a missing axis for ``Y`` data, data that is not all numbers, no
``#ENDOFDATA`` line (the file is cut off). A point count that differs from
``#NPOINTS`` is kept and noted: real files of the standard's own examples do that.

Pure layer.
"""

from __future__ import annotations

import math
import re
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io._array_books import table_datastruct
from quantized.io.base import read_text

__all__ = ["import_emsa", "is_emsa"]

_FORMAT = re.compile(r"^#FORMAT\s*:\s*EMSA/MAS", re.IGNORECASE)
_KEY = re.compile(r"^#(#?[^:]*?)(?<!\s)\s*(?:-\s*([A-Za-z%]+)\s*)?:\s*(.*)$")
_UNIT_IN_NAME = re.compile(r"^(.*?)(?<!\s)\s*\(([^()]+)\)$")


def is_emsa(path: Path) -> bool:
    """True when the first line is the standard's ``#FORMAT : EMSA/MAS ...``."""
    with Path(path).open("rb") as fh:
        head = fh.read(256)
    return _FORMAT.match(head.decode("latin-1").lstrip("\ufeff\xef\xbb\xbf \r\n")) is not None


def _number(header: dict[str, str], key: str) -> float:
    try:
        value = float(header.get(key, ""))
    except ValueError:
        value = math.nan
    if not math.isfinite(value):
        raise ValueError(f"the EMSA header has no usable #{key} ({header.get(key, '')!r})")
    return value


def _axis(header: dict[str, str], axis: str, fallback: str) -> tuple[str, str]:
    """``(name, unit)`` of an axis; "Energy Loss (eV)" in the unit field is both."""
    name, unit = header.get(f"{axis}LABEL", ""), header.get(f"{axis}UNITS", "")
    both = _UNIT_IN_NAME.match(unit)
    if both is not None:
        name, unit = name or both.group(1), both.group(2)
    # "Intensity" and a repeat of the name are what the quantity is, not its unit
    if unit.lower() in ("intensity", name.lower()):
        name, unit = name or unit, ""
    return name or fallback, unit


def import_emsa(filepath: str | Path) -> DataStruct:
    """Import an EMSA/MAS ``.msa`` spectrum (see the module docstring)."""
    path = Path(filepath)
    lines = read_text(path).lstrip("\ufeff").strip().splitlines()
    if not lines or _FORMAT.match(lines[0]) is None:
        raise ValueError(f"not an EMSA/MAS spectrum (no #FORMAT line): {path.name}")
    header: dict[str, str] = {}
    data: list[str] | None = None
    ended = False
    for line in lines:
        m = _KEY.match(line.strip())
        if data is not None and line.strip().upper().startswith("#ENDOFDATA"):
            ended = True
            break
        if data is not None:
            data.append(line)
        elif m is not None:
            key = m.group(1).strip()
            header[key if key.startswith("#") else key.upper()] = m.group(3).strip()
            if key.upper() == "SPECTRUM":
                data = []
    if data is None or not ended:
        raise ValueError(f"the spectrum is cut off (no #SPECTRUM ... #ENDOFDATA): {path.name}")
    try:
        numbers = np.array([float(t) for t in re.split(r"[,\s]+", " ".join(data)) if t])
    except ValueError as exc:
        raise ValueError(f"the spectrum data is not all numbers ({exc}): {path.name}") from exc
    kind = header.get("DATATYPE", "").upper()
    if kind not in ("XY", "Y"):
        raise ValueError(f"unknown EMSA #DATATYPE {kind!r}; XY and Y are read")
    if numbers.size == 0 or (kind == "XY" and numbers.size % 2):
        raise ValueError(f"the spectrum holds {numbers.size} numbers, not whole points")
    if kind == "XY":
        x, y = numbers[0::2], numbers[1::2]
    else:
        y = numbers
        step = _number(header, "XPERCHAN")
        if step == 0:
            raise ValueError("the EMSA header gives a channel width (#XPERCHAN) of 0")
        x = _number(header, "OFFSET") + step * np.arange(y.size)
    x_name, x_unit = _axis(header, "X", "x")
    y_name, y_unit = _axis(header, "Y", "Intensity")
    meta: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_emsa",
        "emsa_header": header,
    }
    if header.get("TITLE"):
        meta["title"] = header["TITLE"]
    stated = _number(header, "NPOINTS") if header.get("NPOINTS") else float(y.size)
    if stated != y.size:
        meta["notes"] = [f"The header states {stated:g} points; the file holds {y.size}."]
    return table_datastruct([(y_name, y, y_unit)], x=x, x_name=x_name, x_unit=x_unit, metadata=meta)
