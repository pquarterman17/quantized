"""Bruker ``.brml`` XRD parser (DIFFRAC.EVA / DIFFRAC.MEASUREMENT).

A ``.brml`` is a ZIP archive of XML documents. The scan lives in
``Experiment<i>/RawData<j>.xml``; a 1-D line scan has exactly one such file,
while a reciprocal-space map (RSM) has one per scan line (hundreds).

RawData structure (namespaces declared for ``xsi:type`` only; elements are
un-prefixed, so ElementTree tags are plain)::

    <RawData>
      <DataRoutes><DataRoute RouteFlag="Measured">
        <ScanInformation>
          <MeasurementPoints>2001</MeasurementPoints>
          <ScanAxes>
            <ScanAxisInfo AxisId="TwoTheta" Unit="deg">
              <Start>44</Start><Stop>48</Stop><Increment>0.002</Increment>
        <Datum>plannedTime,measuredTime,TwoTheta,Theta,...,Counts</Datum>
        ...

Each ``<Datum>`` is a comma-separated row; the *first* scan axis (2theta) is
the abscissa and the *last* field is the recorded counter (intensity). This
parser handles the 1-D case (item #42); a multi-scan archive (an RSM) is
assembled into a 2-D map by :mod:`quantized.io.bruker_brml_map`.

Sample files ``FAIRmat_2thomega.brml`` / ``FAIRmat_RSM.brml`` (Apache-2.0,
FAIRmat pynxtools-xrd corpus) seed the parity tests.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET  # noqa: S405 (types only; parsing via _safe_xml)
import zipfile
from pathlib import Path
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io._safe_xml import parse_untrusted_xml
from quantized.io.base import CORRUPT_ARCHIVE_ERRORS
from quantized.io.bruker_brml_map import (
    assemble_map,
    datum_table,
    detector_line,
    detector_view,
    measured_route,
    read_frame,
)

__all__ = ["import_bruker_brml", "is_bruker_brml"]

_UNIT_MAP = {"°": "deg", "deg": "deg", "Degree": "deg", "": ""}
# DIFFRAC names the detector axis "2Theta" / "TwoTheta"; every other XRD parser
# (xrdml, Rigaku/Bruker .raw, XRD CSV) says "2-Theta", so a BRML scan's x title
# and overlays with those files agree. ``scan_axes`` keeps the vendor names.
_AXIS_NAMES = {"2theta": "2-Theta", "twotheta": "2-Theta"}

# Hostile-input bound (security audit 2026-10-01): the scan XML is read whole,
# and deflate packs ~1000:1, so a 1.5 MB .brml can expand to gigabytes. A real
# 1-D RawData document is a few MB. zipfile never returns more than the
# member's declared size, so checking that size bounds the read. A multi-scan
# map (hundreds of small documents) is bounded by the members' TOTAL size.
MAX_XML_BYTES = 256 << 20

# A damaged central directory raises BadZipFile, or UnicodeDecodeError for a
# member name flagged UTF-8 that is not. The parser reports both as damage;
# the sniffer answers False for anything ZipFile() raises on a bad file.
_DAMAGED: tuple[type[Exception], ...] = (*CORRUPT_ARCHIVE_ERRORS, UnicodeDecodeError)
_UNREADABLE_ZIP: tuple[type[Exception], ...] = (*_DAMAGED, OSError, ValueError)


def _raw_data_members(names: list[str]) -> list[str]:
    """ZIP members matching ``Experiment*/RawData*.xml`` (the scan documents)."""
    out = []
    for n in names:
        parts = n.replace("\\", "/").split("/")
        if len(parts) >= 2 and parts[-1].startswith("RawData") and parts[-1].endswith(".xml"):
            out.append(n)
    return out


def is_bruker_brml(path: Path) -> bool:
    """Sniff a file as a Bruker ``.brml`` (a ZIP with a RawData scan document)."""
    p = Path(path)
    if not zipfile.is_zipfile(p):
        return False
    try:  # is_zipfile reads only the end record; a sniffer must never raise
        with zipfile.ZipFile(p) as zf:
            names = zf.namelist()
    except _UNREADABLE_ZIP:
        return False
    return any(n.endswith("experimentCollection.xml") for n in names) or bool(
        _raw_data_members(names)
    )


def _first(elem: ET.Element | None, tag: str) -> ET.Element | None:
    return None if elem is None else elem.find(tag)


def _axis_range(axis: ET.Element) -> tuple[float, float]:
    start = _first(axis, "Start")
    stop = _first(axis, "Stop")
    lo = float(start.text) if start is not None and start.text else float("nan")
    hi = float(stop.text) if stop is not None and stop.text else float("nan")
    return lo, hi


_ANGSTROM_UNITS = ("\u00c5", "A", "Angstrom", "\u212b")


def _value_attr(elem: ET.Element | None, units: tuple[str, ...] | None = None) -> float | None:
    """Finite ``Value=`` attribute of ``elem`` (in one of ``units``), else None."""
    if elem is None or (units is not None and elem.get("Unit", "") not in units):
        return None
    try:
        v = float(elem.get("Value", ""))
    except ValueError:
        return None
    return v if np.isfinite(v) else None


def _tube_meta(root: ET.Element) -> dict[str, Any]:
    """X-ray source from the first ``<Tube>`` block: wavelengths (A) under the
    keys ``io/bruker_raw.py`` uses (read by ``lib/xrdWavelength.ts``), anode,
    and the generator kV/mA. Absent or non-Angstrom fields are omitted."""
    tube = next(root.iter("Tube"), None)
    if tube is None:
        return {}
    out: dict[str, Any] = {}
    for tag, key in (("WaveLengthAlpha1", "alpha1"), ("WaveLengthAlpha2", "alpha2"),
                     ("WaveLengthAverage", "alpha_average")):
        v = _value_attr(tube.find(tag), _ANGSTROM_UNITS)
        if v is not None and v > 0:
            out[key] = v
    mat = tube.find("TubeMaterial")
    if mat is not None and mat.text and mat.text.strip():
        out["anode_material"] = mat.text.strip()
    gen = tube.find("Generator")
    for tag, key, unit in (("Voltage", "tension_kV", "kV"), ("Current", "current_mA", "mA")):
        v = _value_attr(gen.find(tag) if gen is not None else None, (unit,))
        if v is not None:
            out[key] = v
    return out


def import_bruker_brml(filepath: str | Path) -> DataStruct:
    """Import a Bruker ``.brml``: a 1-D line scan, or a multi-scan RSM map.

    Returns
    -------
    DataStruct
        1-D: ``time`` = the primary scan axis (typically 2theta, deg), one
        ``Intensity`` channel (counts). Multi-scan: the XRDML-style 2-D map
        (``io/bruker_brml_map.py``).

    Raises
    ------
    ValueError
        If the archive is not a ``.brml``, holds no scan, or holds several
        scans that do not form a map (repeated or multi-range line scans).
    """
    path = Path(filepath)
    if not zipfile.is_zipfile(path):
        raise ValueError(f"not a ZIP archive (expected a .brml): {path.name}")

    try:
        with zipfile.ZipFile(path) as zf:
            members = _raw_data_members(zf.namelist())
            if not members:
                raise ValueError(f"no RawData scan document in archive: {path.name}")
            if len(members) > 1:
                return _import_map(path, zf, members)
            size = zf.getinfo(members[0]).file_size
            if size > MAX_XML_BYTES:
                raise ValueError(
                    f"scan document is {size} bytes uncompressed "
                    f"(limit {MAX_XML_BYTES}): {path.name}"
                )
            xml_text = zf.read(members[0]).decode("utf-8", "replace")
        root = parse_untrusted_xml(xml_text, path.name, kind="BRML")  # refuses DTDs
    except _DAMAGED as exc:
        raise ValueError(f"damaged .brml archive ({exc}): {path.name}") from exc

    route = measured_route(root)
    if route is None:
        raise ValueError(f"no DataRoute in scan document: {path.name}")

    scan_info = _first(route, "ScanInformation")
    axes = scan_info.findall(".//ScanAxisInfo") if scan_info is not None else []
    if not axes:
        raise ValueError(f"no scan axis in scan document: {path.name}")
    primary = axes[0]
    detector = detector_view(route)
    # One still frame of a line detector: the counter is the whole line, and it
    # is spread along 2theta whichever axis the file lists first.
    still = detector is not None and len(route.findall(".//Datum")) == 1
    if still:
        primary = next((a for a in axes if a.get("AxisId") == "TwoTheta"), primary)
    axis_name = primary.get("VisibleName") or primary.get("AxisName") or "2-Theta"
    axis_name = _AXIS_NAMES.get(axis_name.lower(), axis_name)
    axis_unit = _UNIT_MAP.get(primary.get("Unit", ""), primary.get("Unit", "") or "")
    x_lo, x_hi = _axis_range(primary)
    # A scan may give Start/Stop relative to <Reference> (see bruker_brml_map).
    ref = _first(primary, "Reference")
    offset = float(ref.text) if ref is not None and ref.text else 0.0

    data = datum_table(route.findall(".//Datum"), path.name)
    n_points = data.shape[0]
    if detector is not None and still:
        x, intensity, _, _ = detector_line(route, primary, data, detector, path.name)
        x_lo, x_hi, n_points = float(x[0]), float(x[-1]), int(x.size)
    else:
        # The last column is the recorded counter (intensity). The abscissa is the
        # column matching the primary axis Start->Stop range; fall back to
        # reconstructing it from Start + i*Increment if no column matches.
        intensity = data[:, -1]
        cols = data[:, :-1]
        matched = _match_column(cols, x_lo, x_hi)
        if offset and matched is None:
            matched = _match_column(cols, x_lo + offset, x_hi + offset)
        x_lo, x_hi = x_lo + offset, x_hi + offset
        x = matched if matched is not None else _rebuild_abscissa(cols, x_lo, x_hi, primary,
                                                                  n_points)
        if matched is not None and offset:
            x_lo, x_hi = float(x[0]), float(x[-1])
    absorber = _absorber_note(route, data, n_points if still else None)
    if detector is not None and not still:
        note = (
            f"The recorded counter holds {detector[1]} values per step; only the last "
            "one was imported."
        )
        absorber = {**(absorber or {}), "notes": [*(absorber or {}).get("notes", []), note]}

    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_bruker_brml",
        "x_column_name": axis_name,
        "x_column_unit": axis_unit,
        "num_points": n_points,
        "start_angle": x_lo,
        "end_angle": x_hi,
        "scan_axes": [a.get("VisibleName") or a.get("AxisName") for a in axes],
        **_tube_meta(root),
        **(absorber or {}),
        **_time_meta(route, data),
    }
    # The name stays "Intensity" with an absorber too (as ``io.xrdml`` does for its attenuator):
    # presets, recipes and batches find the column by it, and a series often mixes both kinds of
    # scan. ``notes`` says which values are counts times the absorber's factor.
    return DataStruct.create(
        x, intensity, labels=["Intensity"], units=["counts"], metadata=metadata
    )


def _absorber_note(
    route: ET.Element, data: np.ndarray, line_points: int | None = None
) -> dict[str, Any] | None:
    """The absorber factors of a scan that had an absorber in the beam, else ``None``.

    The file names a field ``AbsorptionFactor`` (``DataViews``): the attenuation of the
    automatic absorber at each point. The recorded counter beside it is already multiplied by
    it (FAIRmat_2thomega.brml: 8.3 at the strongest points, and ``value / factor`` is a whole
    number at every point), so those values are corrected counts, not counted ones.
    """
    for view in route.findall("DataViews/RawDataView"):
        if view.get("LogicName") != "AbsorptionFactor":
            continue
        try:
            col = int(view.get("Start", "-1"))
        except ValueError:
            return None
        if not 0 <= col < data.shape[1] - 1:
            return None
        factor = data[:, col]
        if line_points is not None:  # a still frame: one factor for the whole line
            factor = np.full(line_points, factor[0])
        if not np.all(np.isfinite(factor) & (factor > 0)):
            return None
        hit = int(np.count_nonzero(factor != 1.0))
        if hit == 0:
            return None
        return {
            "absorber_corrected": True,
            "absorber_factor_range": [float(factor.min()), float(factor.max())],
            "absorber_corrected_points": hit,
            # Per point: the recorded counter is already counts x this (Combine scans).
            "attenuation_factors": factor.tolist(),
            "notes": [
                f"{hit} of {factor.size} points were measured through an absorber and are "
                f"multiplied by its factor (up to {float(factor.max()):g}): corrected counts, "
                "not counted ones."
            ],
        }
    return None


def _time_meta(route: ET.Element, data: np.ndarray) -> dict[str, Any]:
    """``counting_time`` (s) from the ``MeasuredTime`` field, when the file records it.

    A constant time is one number; a varying one is kept per point as ``counting_times``.
    """
    for view in route.findall("DataViews/RawDataView"):
        if view.get("LogicName") != "MeasuredTime":
            continue
        try:
            col = int(view.get("Start", "-1"))
        except ValueError:
            return {}
        if not 0 <= col < data.shape[1] - 1:
            return {}
        t = data[:, col]
        if not np.all(np.isfinite(t) & (t > 0)):
            return {}
        if float(t.max()) - float(t.min()) <= 1e-9 * float(t.max()):
            return {"counting_time": float(t[0])}
        return {"counting_times": t.tolist()}
    return {}


def _member_index(name: str) -> tuple[str, int]:
    """Natural order key for ``Experiment0/RawData12.xml`` (12 after 2)."""
    stem = name.rsplit("RawData", 1)
    digits = stem[-1].removesuffix(".xml")
    return stem[0], int(digits) if digits.isdigit() else -1


def _import_map(path: Path, zf: zipfile.ZipFile, members: list[str]) -> DataStruct:
    """Read every scan document of a multi-scan archive into one 2-D map."""
    total = sum(zf.getinfo(m).file_size for m in members)
    if total > MAX_XML_BYTES:
        raise ValueError(
            f"{len(members)} scan documents are {total} bytes uncompressed "
            f"(limit {MAX_XML_BYTES}): {path.name}"
        )
    frames = []
    meta: dict[str, Any] = {}
    for member in sorted(members, key=_member_index):
        label = f"{path.name}:{member}"
        root = parse_untrusted_xml(zf.read(member).decode("utf-8", "replace"), label, kind="BRML")
        meta = meta or _tube_meta(root)
        frames.append(read_frame(root, label))
    return assemble_map(frames, path=path, meta=meta)


def _match_column(axis_cols: np.ndarray, x_lo: float, x_hi: float) -> np.ndarray | None:
    """The Datum column whose ends match ``x_lo``/``x_hi``, else None."""
    if not (axis_cols.size and np.isfinite(x_lo) and np.isfinite(x_hi)):
        return None
    # score each candidate column by how well its ends match Start/Stop
    errs = np.abs(axis_cols[0, :] - x_lo) + np.abs(axis_cols[-1, :] - x_hi)
    best = int(np.argmin(errs))
    if errs[best] > max(1e-6, 0.01 * abs(x_hi - x_lo)):
        return None
    return np.asarray(axis_cols[:, best], dtype=float)


def _rebuild_abscissa(
    axis_cols: np.ndarray, x_lo: float, x_hi: float, primary: ET.Element, n: int
) -> np.ndarray:
    """The abscissa from the axis definition, when no Datum column spans it."""
    inc = _first(primary, "Increment")
    if np.isfinite(x_lo) and inc is not None and inc.text:
        return np.asarray(x_lo + np.arange(n) * float(inc.text), dtype=float)
    if np.isfinite(x_lo) and np.isfinite(x_hi) and n > 1:
        return np.asarray(np.linspace(x_lo, x_hi, n), dtype=float)
    return np.asarray(axis_cols[:, 0] if axis_cols.size else np.arange(n), dtype=float)
