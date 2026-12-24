"""JCAMP-DX spectroscopy parser (``.jdx`` / ``.dx``).

JCAMP-DX (Joint Committee on Atomic and Molecular Physical Data — Data
eXchange) is the manufacturer-independent text format for IR, Raman, UV-Vis,
NMR and mass spectra. A file is a list of ``##LABEL= value`` records; the
ordinate data follows an ``##XYDATA= (X++(Y..Y))`` (equally-spaced, ASDF-
compressed) or ``##XYPOINTS=``/``##PEAK TABLE= (XY..XY)`` (explicit pairs)
record.

Each data record is one single-channel DataStruct: ``import_jcamp`` gives the
first, ``import_jcamp_spectra`` every one in the file. In compound ``##DATA TYPE= LINK`` files the
spectrum may sit several blocks deep behind non-spectral blocks (e.g. a
``##JCAMP-CS=`` chemical-structure block, as in the official ISAS_CDX
conformance file) — those are skipped, the data block's own TITLE /
DATA TYPE / units override the envelope's, and the sibling count is noted
in metadata. Supported data records: ``##XYDATA``, ``##XYPOINTS``,
``##PEAK TABLE`` and ``##PEAK ASSIGNMENTS= (XYA)/(XYMA)`` (peak lists with
per-peak assignment strings, kept in metadata). The ASDF ordinate decoding
(SQZ/DIF/DUP) lives in :mod:`_jcamp_asdf`.

Correctness is self-checking: the decoded ordinate count must equal
``##NPOINTS`` and the first ordinate must equal ``##FIRSTY`` (JCAMP's built-in
integrity checks), plus DIF lines carry per-line Y-value checks.

Sample corpus: ``nzhagen/jcamp`` (MIT) IR spectra + the R. J. Lancashire
compression-form test suite.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io._array_books import MAX_BOOKS
from quantized.io._jcamp_asdf import decode_xydata
from quantized.io.base import read_head, read_text

__all__ = ["import_jcamp", "import_jcamp_spectra", "is_jcamp"]

_DATA_LABELS = {"XYDATA", "XYPOINTS", "PEAKTABLE", "PEAKASSIGNMENTS"}


def _norm_label(label: str) -> str:
    """JCAMP label equivalence: case- and separator-insensitive."""
    return label.upper().replace(" ", "").replace("-", "").replace("_", "").replace("/", "")


def _strip_comment(line: str) -> str:
    i = line.find("$$")
    return line[:i] if i >= 0 else line


def is_jcamp(path: Path) -> bool:
    """Sniff a file as JCAMP-DX: the first data record must be ``##TITLE=``."""
    try:
        head = read_head(path, 8192)
    except OSError:
        return False
    for line in head.splitlines()[:20]:
        s = line.strip()
        if s.startswith("##"):
            return _norm_label(s[2:].split("=", 1)[0]) == "TITLE"
    return False


@dataclass(frozen=True)
class _Record:
    """One data record: its kind, its lines and its own block's labels."""

    kind: str
    block: dict[str, str]
    form: str = ""  # the label's own value, e.g. "(X++(Y..Y))" or "(XY..XY)"
    lines: list[str] = field(default_factory=list)


def _parse_records(text: str) -> tuple[dict[str, str], list[_Record], int]:
    """Split into (envelope labels, data records in file order, extra block count).

    Compound/LINK files may bury a spectrum behind non-spectral blocks (a
    ``##JCAMP-CS=`` structure block, in the official ISAS_CDX conformance file).
    """
    header: dict[str, str] = {}
    block: dict[str, str] = {}
    records: list[_Record] = []
    in_data = False
    title_count = 0

    for raw_line in text.splitlines():
        line = _strip_comment(raw_line)
        stripped = line.strip()
        if stripped.startswith("##"):
            in_data = False
            label, _, value = stripped[2:].partition("=")
            nlabel = _norm_label(label)
            if nlabel == "TITLE":
                title_count += 1
                block = {}  # a new block starts; collect its labels separately
            if nlabel in _DATA_LABELS:
                # the block dict keeps filling until the block ends
                records.append(_Record(nlabel, block, value.replace(" ", "").upper()))
                in_data = True
            elif nlabel != "END":
                block.setdefault(nlabel, value.strip())
                if title_count <= 1:
                    header.setdefault(nlabel, value.strip())
        elif in_data and stripped:
            records[-1].lines.append(stripped)

    return header, records, max(0, title_count - 1)


def _num(header: dict[str, str], key: str, default: float) -> float:
    """A numeric label; ``default`` when absent. One that is present but not a
    number (``1,0E-4``) fails: the default would silently mis-scale the data."""
    text = header.get(key, "").strip()
    if not text:
        return default
    try:
        return float(text)
    except ValueError:
        raise ValueError(f"JCAMP ##{key}= '{text}' is not a number") from None


def _decode_pairs(
    data_lines: list[str], xfactor: float, yfactor: float, width: int = 2
) -> tuple[np.ndarray, np.ndarray]:
    """Decode ``(XY..XY)`` explicit pairs, or ``(XYW..XYW)`` triples
    (``width=3``; the peak width is dropped)."""
    nums: list[float] = []
    for n, line in enumerate(data_lines, 1):
        for tok in line.replace(";", " ").replace(",", " ").split():
            try:
                nums.append(float(tok))
            except ValueError:
                # Dropping the one token re-pairs every value after it (x with
                # the next x), so a damaged table fails closed instead.
                raise ValueError(
                    f"malformed JCAMP (XY..XY) data: '{tok}' is not a number "
                    f"(data line {n}: '{line[:60]}')"
                ) from None
    if len(nums) % width:
        raise ValueError(
            f"truncated JCAMP data: {len(nums)} numbers do not make whole groups of {width}"
        )
    arr = np.asarray(nums, dtype=float).reshape(-1, width)
    return arr[:, 0] * xfactor, arr[:, 1] * yfactor


def _decode_assignments(
    data_lines: list[str], xfactor: float, yfactor: float
) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """Decode ``##PEAK ASSIGNMENTS= (XYA)/(XYMA)`` tuples.

    Each peak is a parenthesized tuple ``(x[, y][, m][, <assignment>])`` —
    x = position, y = intensity (1.0 when omitted), m = multiplicity
    (ignored), ``<...>`` = the assignment text, collected per peak.
    """
    xs: list[float] = []
    ys: list[float] = []
    assignments: list[str] = []
    # an assignment's <...> text may itself hold parentheses
    for tup in re.findall(r"\(((?:<[^>]*>|[^()<>])*)\)", " ".join(data_lines)):
        note = re.search(r"<([^>]*)>", tup)
        fields = re.sub(r"<[^>]*>", "", tup).split(",")
        nums: list[float] = []
        for text in fields:
            try:
                nums.append(float(text))
            except ValueError:
                continue
        if not nums:
            continue
        xs.append(nums[0] * xfactor)
        ys.append((nums[1] if len(nums) > 1 else 1.0) * yfactor)
        assignments.append(note.group(1).strip() if note else "")
    return np.asarray(xs, dtype=float), np.asarray(ys, dtype=float), assignments


# ##XUNITS -> (axis quantity, unit). The x title used to be the DATA TYPE
# ("INFRARED SPECTRUM (1/CM)"); units are spelled so calc.unit_convert parses them.
_X_AXES: dict[str, tuple[str, str]] = {
    "1/CM": ("Wavenumber", "cm^-1"),
    "NANOMETERS": ("Wavelength", "nm"),
    "MICROMETERS": ("Wavelength", "um"),
    "HZ": ("Frequency", "Hz"),
    "PPM": ("Chemical shift", "ppm"),
    "M/Z": ("m/z", ""),
    "SECONDS": ("Time", "s"),
    "MILLISECONDS": ("Time", "ms"),
    "MINUTES": ("Time", "min"),
}


# ##YUNITS that name a UNIT rather than a quantity -> (quantity, unit); any
# other value ("TRANSMITTANCE", "ABSORBANCE") titles the channel as before.
_Y_AXES: dict[str, tuple[str, str]] = {
    "PICOAMPERES": ("Current", "pA"),
    "NANOAMPERES": ("Current", "nA"),
    "MICROAMPERES": ("Current", "uA"),
    "VOLTS": ("Voltage", "V"),
    "MILLIVOLTS": ("Voltage", "mV"),
    "ARBITRARY UNITS": ("Intensity", "arb. units"),
}


def _x_axis(xunits: str, data_type: str) -> tuple[str, str]:
    name, unit = _X_AXES.get(xunits.strip().upper(), ("X", xunits))
    if name == "Wavenumber" and "RAMAN" in data_type.upper():
        name = "Raman shift"
    return name, unit


def import_jcamp(filepath: str | Path) -> DataStruct:
    """Import the first spectrum of a JCAMP-DX ``.jdx``/``.dx`` file (one channel).

    Returns
    -------
    DataStruct
        ``time`` = abscissa (wavenumber / wavelength / m/z, per ``##XUNITS``),
        one ordinate channel (``##YUNITS``).
    """
    path = Path(filepath)
    header, records, extra_blocks = _parse_records(read_text(path))
    return _decode(path, header, _first(path, records), extra_blocks)


def import_jcamp_spectra(filepath: str | Path) -> list[DataStruct]:
    """Every spectrum of the file, in file order, each named by ``sheet_name``.

    The first must be readable, as for :func:`import_jcamp`. A later one that is
    damaged is left out and named in the first one's notes.
    """
    path = Path(filepath)
    header, records, extra_blocks = _parse_records(read_text(path))
    first = _decode(path, header, _first(path, records), extra_blocks)
    if len(records) == 1:
        return [first]
    titles = [rec.block.get("TITLE", "").strip() for rec in records]
    names = [
        t if t and titles.count(t) == 1 else f"Spectrum {n}" for n, t in enumerate(titles, 1)
    ]
    found = [_named(first, names[0])]
    notes: list[str] = []
    for name, rec in zip(names[1:MAX_BOOKS], records[1:MAX_BOOKS], strict=True):
        try:
            found.append(_named(_decode(path, header, rec, extra_blocks), name))
        except ValueError as exc:
            notes.append(f"'{name}' could not be read and was not imported: {exc}")
    if len(records) > MAX_BOOKS:
        notes.append(f"Only the first {MAX_BOOKS} of {len(records)} spectra were read.")
    if notes:
        found[0] = replace(found[0], metadata={**found[0].metadata, "notes": notes})
    return found


def _first(path: Path, records: list[_Record]) -> _Record:
    if not records or not records[0].lines:
        raise ValueError(f"no XYDATA/XYPOINTS/PEAK TABLE block found: {path.name}")
    return records[0]


def _named(ds: DataStruct, name: str) -> DataStruct:
    return replace(ds, metadata={**ds.metadata, "sheet_name": name})


def _decode(
    path: Path, envelope: dict[str, str], record: _Record, extra_blocks: int
) -> DataStruct:
    """One data record. Its own block's labels (TITLE, DATA TYPE, units) describe
    the spectrum; the envelope's fill any gaps."""
    header = {**envelope, **record.block}
    data_kind, data_lines = record.kind, record.lines
    if not data_lines:
        raise ValueError(f"empty {data_kind} block: {path.name}")

    xfactor = _num(header, "XFACTOR", 1.0)
    yfactor = _num(header, "YFACTOR", 1.0)
    assignments: list[str] = []

    if data_kind == "XYDATA" and not record.form.startswith("(XY.."):
        if not header.get("FIRSTX", "").strip() or not header.get("LASTX", "").strip():
            raise ValueError(f"XYDATA needs ##FIRSTX and ##LASTX for its x axis: {path.name}")
        # ##NPOINTS bounds the DUP run-length expansion (security audit 2026-10-01).
        declared = _num(header, "NPOINTS", -1.0)
        cap = int(declared) if np.isfinite(declared) and declared >= 0 else None
        raw_y = np.asarray(decode_xydata(data_lines, max_points=cap), dtype=float)
        y = raw_y * yfactor
        npoints = int(_num(header, "NPOINTS", len(y)))
        if len(y) != npoints:
            raise ValueError(
                f"decoded {len(y)} ordinates but ##NPOINTS={npoints}: {path.name}"
            )
        firstx = _num(header, "FIRSTX", 0.0)
        lastx = _num(header, "LASTX", float(len(y) - 1))
        x = np.linspace(firstx, lastx, len(y)) if len(y) > 1 else np.asarray([firstx])
        firsty = _num(header, "FIRSTY", y[0] if len(y) else 0.0)
        # FIRSTY is an optional integrity check; 0 is a common "not set"
        # placeholder, so only enforce it when a real value is given.
        if len(y) and firsty != 0.0 and abs(y[0] - firsty) > 1e-3 * (abs(firsty) + 1.0):
            raise ValueError(
                f"first ordinate {y[0]:.6g} != ##FIRSTY={firsty:.6g}: {path.name}"
            )
    elif data_kind == "PEAKASSIGNMENTS":
        x, y, assignments = _decode_assignments(data_lines, xfactor, yfactor)
        if not len(x):
            raise ValueError(f"no data points in {data_kind} block: {path.name}")
    else:  # XYPOINTS / PEAK TABLE / XYDATA written as (XY..XY)
        width = 3 if record.form.startswith("(XYW..") else 2
        x, y = _decode_pairs(data_lines, xfactor, yfactor, width)
        if not len(x):
            raise ValueError(f"no data points in {data_kind} block: {path.name}")
        if len(x) < _num(header, "NPOINTS", 0.0):
            raise ValueError(
                f"truncated {data_kind}: {len(x)} points but ##NPOINTS="
                f"{header['NPOINTS']}: {path.name}"
            )

    xunits = header.get("XUNITS", "")
    yunits = header.get("YUNITS", "") or "Intensity"
    x_name, x_unit = _x_axis(xunits, header.get("DATATYPE", ""))
    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_jcamp",
        "title": header.get("TITLE", path.stem),
        "data_type": header.get("DATATYPE", ""),
        "jcamp_version": header.get("JCAMPDX", ""),
        "data_form": data_kind,
        "x_column_name": x_name,
        "x_column_unit": x_unit,
        "xunits": xunits,
        "num_points": int(len(y)),
    }
    if extra_blocks:
        metadata["extra_blocks"] = extra_blocks  # compound/LINK file
    if data_kind == "PEAKASSIGNMENTS" and assignments:
        metadata["peak_assignments"] = assignments
    if data_kind in ("PEAKTABLE", "PEAKASSIGNMENTS"):
        # Discrete peaks, not a sampled curve: joining them draws a fake
        # spectrum. The frontend's own default-trace vocabulary.
        metadata["default_trace"] = "Scatter"
    y_label, y_unit = _Y_AXES.get(yunits.strip().upper(), (yunits.title(), ""))
    return DataStruct.create(x, y, labels=[y_label], units=[y_unit], metadata=metadata)
