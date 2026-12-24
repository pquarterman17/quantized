"""XRDML element lookup and value readers (split from ``io/xrdml.py``)."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Any

import numpy as np
from numpy.typing import NDArray


def _local(tag: str) -> str:
    """Strip the XML namespace: '{uri}counts' -> 'counts'."""
    return tag.rsplit("}", 1)[-1]


def _find_all(elem: ET.Element, name: str) -> list[ET.Element]:
    return [e for e in elem.iter() if _local(e.tag) == name]


def _find_first(elem: ET.Element, name: str) -> ET.Element | None:
    for e in elem.iter():
        if _local(e.tag) == name:
            return e
    return None


def _text_float(elem: ET.Element | None) -> float:
    if elem is None or elem.text is None:
        return float("nan")
    try:
        return float(elem.text.strip())
    except ValueError:
        raise ValueError(
            f"XRDML <{_local(elem.tag)}> is not a number: '{elem.text.strip()[:40]}'"
        ) from None


def _float_list(elem: ET.Element, text: str) -> list[float]:
    """The whitespace-separated numbers of ``elem``; a bad one names the element."""
    try:
        return [float(v) for v in text.split()]
    except ValueError as exc:
        bad = str(exc).rpartition(": ")[2]
        raise ValueError(f"XRDML <{_local(elem.tag)}> holds a non-numeric value {bad}") from None


def _wavelength(root: ET.Element) -> float:
    """K-Alpha1 wavelength in Angstrom (NaN when absent)."""
    return _text_float(_find_first(root, "kAlpha1"))


def _ka2_meta(root: ET.Element) -> dict[str, Any]:
    """``<usedWavelength>`` K-alpha2 line (``alpha2``, A, the key
    ``io/bruker_raw.py`` uses) and its intensity ratio to K-alpha1
    (``ka2_ratio``); absent or implausible fields are omitted."""
    out: dict[str, Any] = {}
    for tag, key in (("kAlpha2", "alpha2"), ("ratioKAlpha2KAlpha1", "ka2_ratio")):
        try:
            v = _text_float(_find_first(root, tag))
        except ValueError:
            continue
        if np.isfinite(v) and v > 0:
            out[key] = v
    return out


def _axis_positions(
    dp: ET.Element, axis: str
) -> tuple[tuple[float, float] | None, NDArray[np.float64] | None]:
    """For ``<positions axis="...">`` return ``(range, list)``.

    ``range`` is ``(start, end)`` from start/end positions, ``(c, c)`` from a
    commonPosition, or ``(first, last)`` from listPositions; ``None`` if the axis
    is absent. ``list`` is the explicit listPositions array (or ``None``). Mirrors
    MATLAB ``rxPositions``.
    """
    for pos in _find_all(dp, "positions"):
        if pos.get("axis") != axis:
            continue
        lp = _find_first(pos, "listPositions")
        if lp is not None and lp.text and lp.text.strip():
            arr = np.asarray(_float_list(lp, lp.text), dtype=float)
            return (float(arr[0]), float(arr[-1])), arr
        sp = _find_first(pos, "startPosition")
        ep = _find_first(pos, "endPosition")
        if sp is not None and ep is not None:
            return (_text_float(sp), _text_float(ep)), None
        cp = _find_first(pos, "commonPosition")
        if cp is not None:
            c = _text_float(cp)
            return (c, c), None
    return None, None


def _attenuation_factors(dp: ET.Element) -> NDArray[np.float64] | None:
    """Per-pixel ``<beamAttenuationFactors>`` for a dataPoints block (or None)."""
    el = _find_first(dp, "beamAttenuationFactors")
    if el is None or el.text is None:
        return None
    return np.asarray(_float_list(el, el.text), dtype=float)


def _attenuator_meta(root: ET.Element) -> tuple[float, str, float]:
    """Instrument ``<beamAttenuator>`` (factor, material, activateLevel)."""
    att = _find_first(root, "beamAttenuator")
    if att is None:
        return float("nan"), "", float("nan")
    mat = _find_first(att, "material")
    material = mat.text.strip() if (mat is not None and mat.text) else ""
    return (
        _text_float(_find_first(att, "factor")),
        material,
        _text_float(_find_first(att, "activateLevel")),
    )


def _tube_meta(root: ET.Element) -> dict[str, Any]:
    """``<xRayTube>`` anode / tension (kV) / current (mA); absent fields omitted."""
    tube = _find_first(root, "xRayTube")
    if tube is None:
        return {}
    out: dict[str, Any] = {}
    anode = _find_first(tube, "anodeMaterial")
    if anode is not None and anode.text and anode.text.strip():
        out["anode_material"] = anode.text.strip()
    for tag, key in (("tension", "tension_kV"), ("current", "current_mA")):
        try:
            v = _text_float(_find_first(tube, tag))
        except ValueError:
            continue
        if np.isfinite(v):
            out[key] = v
    return out
