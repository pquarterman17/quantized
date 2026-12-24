"""Anasys / Bruker Analysis Studio AFM-IR spectra (``.axz``).

Written from real files, not from an existing reader. An ``.axz`` is the gzip of
one XML document (UTF-16 or UTF-8); a plain document is accepted too.

**What is read.** Every ``IRRenderedSpectra`` element: ``DataPoints`` values per
channel, evenly spaced from ``StartWavenumber`` to ``EndWavenumber``
(``DataChannels``, each with a ``Name`` and little-endian float32 in
``SampleBase64``). A channel's own ``Start`` and ``Resolution`` (points per
cm^-1), when given, must agree with that axis. Points never measured are stored
as NaN and stay blank. Each spectrum is one dataset, named by its ``Label``. The
file states no unit for the channels, so none is given.

``AttenuationBase64`` and ``BeamShapeFactorBase64`` (the laser power setting and
the beam shape correction at every wavenumber) are kept as columns, off by
default. Whether the instrument already divided by them is not stated, and
nothing is divided here.

**Refused, with a reason:** a document without spectra (it holds images), a
spectrum whose arrays do not have the declared length, a document over the size
limit once unpacked.

Pure layer.
"""

from __future__ import annotations

import base64
import binascii
import math
import xml.etree.ElementTree as ET  # noqa: S405 (types only; parsing goes through _safe_xml)
import zlib
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.io._array_books import MAX_BOOKS, table_datastruct
from quantized.io._safe_xml import parse_untrusted_xml

__all__ = ["import_anasys_axz", "is_anasys_axz", "read_anasys_axz_books"]

#: Largest document after unpacking, bytes.
MAX_XML_BYTES = 1 << 29
_GZIP = b"\x1f\x8b"
_SPECTRUM = "IRRenderedSpectra"
_EXTRA = (("AttenuationBase64", "Attenuation"), ("BeamShapeFactorBase64", "Beam shape factor"))


def _unpack(raw: bytes, limit: int, *, whole: bool) -> bytes:
    if not raw.startswith(_GZIP):
        return raw[:limit]
    stream = zlib.decompressobj(wbits=31)
    try:
        out = stream.decompress(raw, limit)
    except zlib.error as exc:
        raise ValueError(f"the file is damaged: it does not unpack ({exc})") from exc
    if whole and stream.unconsumed_tail:
        raise ValueError(f"the file is over the import limit once unpacked ({limit:,} bytes)")
    if whole and not stream.eof:
        raise ValueError("the file is truncated: it does not unpack to its end")
    return out


def _decode(data: bytes) -> str:
    wide = data.startswith((b"\xff\xfe", b"\xfe\xff"))
    return data.decode("utf-16" if wide else "utf-8-sig", "replace")


def is_anasys_axz(path: Path) -> bool:
    """True when the (unpacked) file opens with the Anasys document element."""
    with Path(path).open("rb") as fh:
        raw = fh.read(1 << 16)
    try:
        return "anasysinstruments" in _decode(_unpack(raw, 4096, whole=False)).lower()
    except ValueError:
        return False


def _local(el: ET.Element) -> str:
    return str(el.tag).rsplit("}", 1)[-1]


def _child(el: ET.Element, name: str) -> str:
    for c in el:
        if _local(c) == name:
            return (c.text or "").strip()
    return ""


def _number(el: ET.Element, name: str, where: str) -> float:
    try:
        value = float(_child(el, name))
    except ValueError:
        value = math.nan
    if not math.isfinite(value):
        raise ValueError(f"{where} has no usable {name}")
    return value


def _floats(text: str, n: int, where: str) -> NDArray[np.float64]:
    try:
        raw = base64.b64decode("".join(text.split()), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError(f"{where} is not readable ({exc})") from exc
    if len(raw) != 4 * n:
        raise ValueError(f"{where} holds {len(raw) / 4:g} values, the spectrum declares {n}")
    return np.frombuffer(raw, dtype="<f4").astype(np.float64)


def _check_axis(channel: ET.Element, start: float, step: float, where: str) -> None:
    """A channel that states its own start and points per cm^-1 must agree."""
    if not _child(channel, "Start") or not _child(channel, "Resolution"):
        return
    own_start, density = _number(channel, "Start", where), _number(channel, "Resolution", where)
    agrees = density > 0 and math.isclose(1.0 / density, abs(step), rel_tol=1e-3)
    if own_start != start or not agrees:
        raise ValueError(f"{where} states another wavenumber axis than its spectrum")


def _spectrum(el: ET.Element, number: int, base: dict[str, Any]) -> DataStruct:
    label = _child(el, "Label") or f"Spectrum {number}"
    n = _number(el, "DataPoints", label)
    if n != int(n) or n < 2:
        raise ValueError(f"{label} declares {n:g} points")
    count = int(n)
    start, end = _number(el, "StartWavenumber", label), _number(el, "EndWavenumber", label)
    if start == end:
        raise ValueError(f"{label} starts and ends at the same wavenumber")
    step = (end - start) / (count - 1)
    columns: list[tuple[str, NDArray[Any], str]] = []
    for ch in (c for c in el if _local(c) == "DataChannels"):
        name = str(ch.get("Name") or ch.get("DataChannel") or f"Channel {len(columns) + 1}")
        where = f"{label}, channel {name}"
        _check_axis(ch, start, step, where)
        columns.append((name, _floats(_child(ch, "SampleBase64"), count, where), ""))
    if not columns:
        raise ValueError(f"{label} holds no channels")
    for tag, title in _EXTRA:
        text = _child(el, tag)
        if text:
            columns.append((title, _floats(text, count, f"{label}, {title}"), ""))
    names = [c[0] for c in columns]
    if len(set(names)) != len(names):
        raise ValueError(f"{label} has two channels of the same name")
    meta: dict[str, Any] = {
        **base,
        "sheet_name": label,
        "parser_name": "import_anasys_axz",
        "default_value_channels": [0],
    }
    for tag, key in (("TimeStamp", "acquired"), ("CoAverages", "co_averages")):
        if _child(el, tag):
            meta[key] = _child(el, tag)
    for c in el:
        if _local(c) == "Location":
            meta["location"] = {_local(a): (a.text or "").strip() for a in c}
    return table_datastruct(
        columns,
        x=np.linspace(start, end, count),
        x_name="Wavenumber",
        x_unit="cm^-1",
        metadata=meta,
    )


def read_anasys_axz_books(filepath: str | Path) -> list[DataStruct]:
    """Every infrared spectrum of the document, in file order."""
    path = Path(filepath)
    text = _decode(_unpack(path.read_bytes(), MAX_XML_BYTES, whole=True))
    root = parse_untrusted_xml(text, path.name, kind="Anasys document")
    found = [el for el in root.iter() if _local(el) == _SPECTRUM]
    if not found:
        raise ValueError(
            "this Anasys AFM-IR file holds no spectra, only images. Images belong in FermiViewer."
        )
    base: dict[str, Any] = {"source": str(path)}
    if len(found) > MAX_BOOKS:
        base["notes"] = [f"Only the first {MAX_BOOKS} of {len(found)} spectra were imported."]
    return [_spectrum(el, k + 1, base) for k, el in enumerate(found[:MAX_BOOKS])]


def import_anasys_axz(filepath: str | Path) -> DataStruct:
    """Import an Anasys ``.axz`` file: its first spectrum (the
    registry's multi-dataset path offers the rest)."""
    return read_anasys_axz_books(filepath)[0]
