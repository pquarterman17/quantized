"""Header, array layout and sample scaling of a Nanosurf ``.nid`` file (see
``nanosurf_nid`` for the format). Pure layer."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.io._array_books import MAX_COLUMNS

MAX_BYTES = 1 << 30
MAX_VALUES = 1 << 26
MAX_CURVES = MAX_COLUMNS // 2
_MAGIC = b"[DataSet]"
_SET = re.compile(r"^DataSet-(\d+):(\d+)$")
_SPEC = ("Spec forward", "Spec backward")
_THERMAL = ("Spectrum FFT", "Spectrum Fit")
_TO_NM = {"m": 1e9, "nm": 1.0}
_TO_NN = {"n": 1e9, "nn": 1.0}

_Sections = dict[str, dict[str, str]]


def _parse(raw: bytes) -> tuple[_Sections, int]:
    end = raw.find(b"#!")
    if end < 0:
        raise ValueError("the header has no end marker (#!)")
    sections: _Sections = {}
    current: dict[str, str] | None = None
    for line in raw[:end].decode("latin-1").splitlines():
        text = line.strip()
        if text.startswith("[") and text.endswith("]"):
            current = sections.setdefault(text[1:-1], {})
        elif current is not None and "=" in text:
            key, _, value = text.partition("=")
            current.setdefault(key.strip(), value.strip())
    return sections, end + 2


class _Array:
    """One ``[DataSet-g:c]`` array: its header entries and where its bytes are."""

    def __init__(self, name: str, kv: dict[str, str], offset: int) -> None:
        self.name, self.kv, self.offset = name, kv, offset
        self.points = _int(kv, "Points", name)
        self.lines = _int(kv, "Lines", name)
        self.bits = _int(kv, "SaveBits", name)
        if self.bits not in (16, 32):
            raise ValueError(f"{name}: {self.bits}-bit samples are not read (16 and 32 are)")
        if kv.get("SaveMode", "Binary") != "Binary" or kv.get("SaveSign") != "Signed":
            raise ValueError(f"{name}: only signed binary samples are read")
        if kv.get("SaveOrder") != "Intel":
            raise ValueError(f"{name}: only little-endian (Intel) samples are read")
        if self.points < 1 or self.lines < 1 or self.points * self.lines > MAX_VALUES:
            raise ValueError(f"{name}: {self.lines} lines of {self.points} points is not usable")
        self.size = self.points * self.lines * self.bits // 8

    @property
    def frame(self) -> str:
        return self.kv.get("Frame", "")

    @property
    def unit(self) -> str:
        return self.kv.get("Dim2Unit", "")

    def valid(self, line: int) -> int:
        """Filled points of ``line`` (the rest of its ``Points`` slots is padding)."""
        text = self.kv.get(f"LineDim{line}Points")
        if text is None:
            return self.points
        n = _int(self.kv, f"LineDim{line}Points", self.name)
        if not 0 <= n <= self.points:
            raise ValueError(f"{self.name}: line {line} holds {n} points of {self.points}")
        return n

    def values(self, raw: bytes) -> NDArray[np.float64]:
        """The ``(lines, points)`` array in the header's unit."""
        kind = "<i4" if self.bits == 32 else "<i2"
        ints = np.frombuffer(raw, dtype=kind, count=self.points * self.lines, offset=self.offset)
        lo, span = _float(self.kv, "Dim2Min", self.name), _float(self.kv, "Dim2Range", self.name)
        scaled = lo + (ints.astype(np.float64) + 2.0 ** (self.bits - 1)) * (span / 2.0**self.bits)
        return scaled.reshape(self.lines, self.points)


def _int(kv: dict[str, str], key: str, where: str) -> int:
    text = kv.get(key, "").strip()
    if not text.lstrip("-").isdigit():
        raise ValueError(f"{where}: {key} is missing or not a whole number ({text!r})")
    return int(text)


def _float(kv: dict[str, str], key: str, where: str) -> float:
    try:
        value = float(kv[key])
    except (KeyError, ValueError):
        raise ValueError(f"{where}: {key} is missing or not a number") from None
    if not np.isfinite(value):
        raise ValueError(f"{where}: {key} is not finite")
    return value


def _arrays(sections: _Sections, start: int, size: int) -> list[_Array]:
    out: list[_Array] = []
    pos = start
    for name, kv in sections.items():
        if _SET.match(name):
            arr = _Array(name, kv, pos)
            out.append(arr)
            pos += arr.size
    if pos != size:
        raise ValueError(
            f"the arrays in the header need {pos - start} bytes of data, the file holds "
            f"{size - start}; the layout is not the one this reader knows"
        )
    return out


def _unit_factor(unit: str, table: dict[str, float], what: str) -> float:
    key = unit.strip().lower().replace("\u00b5", "u")
    if key not in table:
        raise ValueError(f"the {what} is in {unit!r}; only {sorted(table)} are read")
    return table[key]


def _pick(arrays: list[_Array], frame: str, dim: str) -> _Array:
    found = [a for a in arrays if a.frame == frame and a.kv.get("Dim2Name", "") == dim]
    if len(found) != 1:
        raise ValueError(
            f"{frame!r} has {len(found)} channels named {dim!r}; exactly one is needed"
        )
    return found[0]


def _info(sections: _Sections) -> dict[str, str]:
    return sections.get("DataSet-Info", {})


def _common_meta(path: Path, sections: _Sections) -> dict[str, Any]:
    info = _info(sections)
    meta: dict[str, Any] = {"source": str(path), "parser_name": "import_nanosurf_nid"}
    for key, out in (
        ("Date", "nanosurf_date"),
        ("Time", "nanosurf_time"),
        ("Cantilever type", "nanosurf_cantilever"),
        ("Op. mode", "nanosurf_mode"),
        ("Head type", "nanosurf_head"),
        ("Software ver.", "nanosurf_software"),
    ):
        if key in info:
            meta[out] = info[key]
    return meta
