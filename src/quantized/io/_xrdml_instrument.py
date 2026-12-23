"""Instrument fields of an XRDML file that a low-angle detector map needs.

Kept apart from ``io/xrdml.py`` (500-line ceiling). Everything is optional:
a field the file does not state is simply absent from the result, never
guessed. Lengths are millimetres, angles degrees. What is read:

* detector name, element type (``xsi:type``), mode, active length, active
  channels (equatorial / axial), pixel pitch, read-out period, pulse-height
  window;
* radius of the incident and the diffracted beam path;
* the incident divergence slit (name, type, height, distance to the sample)
  and its angular opening ``height / (radius - distance)`` as seen from the
  focus, only when all three numbers are stated;
* anti-scatter, receiving and Soller slits, parallel-plate collimator, mask;
* the sample offsets the file records.

Also ``per_point_attenuation``: the beam-attenuation factor of every map
point in the order the importer wrote them, so a map keeps what Combine scans
already gets from a 1-D scan.
"""

from __future__ import annotations

import math
import xml.etree.ElementTree as ET
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["instrument_meta", "per_point_attenuation"]

_XSI_TYPE = "{http://www.w3.org/2001/XMLSchema-instance}type"


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _first(elem: ET.Element | None, name: str) -> ET.Element | None:
    if elem is None:
        return None
    for e in elem.iter():
        if _local(e.tag) == name:
            return e
    return None


def _num(elem: ET.Element | None) -> float | None:
    if elem is None or elem.text is None:
        return None
    try:
        v = float(elem.text.strip())
    except ValueError:
        return None
    return v if math.isfinite(v) else None


def _text(elem: ET.Element | None) -> str | None:
    if elem is None or elem.text is None or not elem.text.strip():
        return None
    return elem.text.strip()


def _put(out: dict[str, Any], key: str, value: Any) -> None:
    if value is not None:
        out[key] = value


def _mm(elem: ET.Element | None) -> float | None:
    """A length in mm (the unit attribute is honoured; none means mm)."""
    v = _num(elem)
    if v is None or elem is None:
        return None
    unit = (elem.get("unit") or "mm").strip().lower()
    scale = {"mm": 1.0, "cm": 10.0, "m": 1000.0, "um": 1e-3, "µm": 1e-3}.get(unit)
    return None if scale is None else v * scale


def _detector(path: ET.Element | None) -> dict[str, Any]:
    det = _first(path, "detector")
    if det is None:
        return {}
    out: dict[str, Any] = {}
    _put(out, "detector_name", det.get("name") or None)
    _put(out, "detector_type", det.get(_XSI_TYPE) or None)
    _put(out, "detector_mode", _text(_first(det, "mode")))
    length = _first(det, "activeLength")
    if _num(length) is not None and length is not None:
        out["detector_active_length"] = _num(length)
        out["detector_active_length_unit"] = (length.get("unit") or "").strip()
    for tag, key in (
        ("activeChannelsEquatorial", "detector_active_channels_equatorial"),
        ("activeChannelsAxial", "detector_active_channels_axial"),
    ):
        v = _num(_first(det, tag))
        _put(out, key, None if v is None else int(round(v)))
    pitch = _mm(_first(det, "pitchEquatorial")) or _mm(_first(det, "pitch"))
    _put(out, "detector_pitch_mm", pitch)
    _put(out, "detector_pitch_axial_mm", _mm(_first(det, "pitchAxial")))
    _put(out, "detector_readout_period_s", _num(_first(det, "readOutPeriod")))
    phd = _first(det, "phd")
    _put(out, "detector_phd_lower", _num(_first(phd, "lowerLevel")))
    _put(out, "detector_phd_upper", _num(_first(phd, "upperLevel")))
    return out


def _slits(incident: ET.Element | None, diffracted: ET.Element | None) -> dict[str, Any]:
    out: dict[str, Any] = {}
    r_inc = _mm(_first(incident, "radius"))
    _put(out, "incident_radius_mm", r_inc)
    _put(out, "diffracted_radius_mm", _mm(_first(diffracted, "radius")))
    div = _first(incident, "divergenceSlit")
    if div is not None:
        _put(out, "divergence_slit_name", div.get("name") or None)
        _put(out, "divergence_slit_type", div.get(_XSI_TYPE) or None)
        h = _mm(_first(div, "height"))
        d = _mm(_first(div, "distanceToSample"))
        _put(out, "divergence_slit_height_mm", h)
        _put(out, "divergence_slit_distance_mm", d)
        # Opening seen from the focus: the slit is (radius - distance) from it.
        if h is not None and d is not None and r_inc is not None and h > 0 and r_inc > d > 0:
            out["divergence_slit_angle_deg"] = math.degrees(h / (r_inc - d))
    mask = _first(incident, "mask")
    _put(out, "incident_mask_width_mm", _mm(_first(mask, "width")))
    for tag, key in (
        ("antiScatterSlit", "anti_scatter_slit_height_mm"),
        ("receivingSlit", "receiving_slit_height_mm"),
    ):
        _put(out, key, _mm(_first(_first(diffracted, tag), "height")))
    soller = _first(diffracted, "sollerSlit")
    op = _first(soller, "opening")
    if op is not None and _num(op) is not None:
        rad = (op.get("unit") or "rad").strip().lower() == "rad"
        out["soller_opening_deg"] = math.degrees(_num(op) or 0.0) if rad else _num(op)
    ppc = _first(_first(diffracted, "parallelPlateCollimator"), "opening")
    _put(out, "parallel_plate_opening_deg", _num(ppc))
    return out


def _sample_offsets(root: ET.Element) -> dict[str, Any]:
    box = _first(root, "sampleOffset")
    if box is None:
        return {}
    out: dict[str, float] = {}
    for e in box.iter():
        if _local(e.tag) == "position" and e.get("axis") and _num(e) is not None:
            out[str(e.get("axis"))] = float(_num(e) or 0.0)
    return {"sample_offset": out} if out else {}


def instrument_meta(root: ET.Element) -> dict[str, Any]:
    """The instrument fields the file states, as flat metadata keys."""
    found = _first(root, "xrdMeasurement")
    meas = root if found is None else found
    incident = _first(meas, "incidentBeamPath")
    diffracted = _first(meas, "diffractedBeamPath")
    out: dict[str, Any] = {}
    out.update(_detector(diffracted))
    out.update(_slits(incident, diffracted))
    out.update(_sample_offsets(meas))
    return out


def per_point_attenuation(
    factors: list[NDArray[np.float64] | None], sizes: list[int]
) -> list[float] | None:
    """Concatenate per-scan attenuation factors (1 where a scan has none);
    ``None`` when every factor is 1, so unattenuated maps carry no extra key."""
    if not any(f is not None and bool(np.any(np.abs(f - 1.0) > 1e-6)) for f in factors):
        return None
    parts = [np.ones(n) if f is None else f for f, n in zip(factors, sizes, strict=True)]
    return [float(v) for v in np.concatenate(parts)]
