"""Entry-level metadata and unit spelling for canSAS / NXcanSAS files.

Everything here reads *small* things (text and scalar datasets) from the
``SASentry`` that holds a ``SASdata`` group: title, run, sample name, the
instrument and its wavelength, the reduction notes. Read-only, hard links
only, bounded; a missing or odd item is simply left out.

NXcanSAS (https://manual.nexusformat.org/classes/applications/NXcanSAS.html)
names: ``ENTRY/title`` and ``ENTRY/run``; ``SASinstrument`` (``name`` here is
the NCNR VSANS extension) with ``SASsource/incident_wavelength`` and
``radiation``; ``SASsample/name``, ``thickness``, ``transmission``;
``SASprocess/name`` and ``note*`` text. The group names are suggestions, so
children are found by their ``canSAS_class`` attribute first and by the
conventional name second.

Pure layer.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.io._hdf5_walk import Budget, attr_str, resolve_child
from quantized.io._refl_columns import angstrom_unit

__all__ = ["entry_metadata", "normalise_unit"]

_MAX_TEXT = 1000
_MAX_NOTES = 20

# Inverse-length spellings seen in canSAS files. "1/angstrom" is the standard's
# own; the rest are what reduction software writes. Å and nm stay distinct:
# a file in nm^-1 is spelled nm⁻¹, never converted.
_INVERSE_ANGSTROM = frozenset({
    "1/angstrom", "1/angstroms", "1/a", "1/å", "1/ang", "a-1", "a^-1", "a^{-1}",
    "å-1", "å^-1", "å⁻¹", "angstrom-1", "angstrom^-1", "ang-1", "ang^-1",
})  # fmt: skip
_INVERSE_NM = frozenset({"1/nm", "nm-1", "nm^-1", "nm^{-1}", "nm⁻¹"})


def normalise_unit(unit: str) -> str:
    """The app's spelling of ``unit``: ``Å⁻¹`` / ``nm⁻¹`` for the inverse-length
    variants, the refl1d table's Å spellings otherwise, anything else unchanged."""
    text = unit.strip()
    key = text.lower()
    if key in _INVERSE_ANGSTROM:
        return "Å⁻¹"
    if key in _INVERSE_NM:
        return "nm⁻¹"
    return angstrom_unit(text)


def _text(h5py: Any, group: Any, name: str, budget: Budget) -> str:
    """A short string dataset (``""`` when absent, not text, or oversized)."""
    dset = resolve_child(h5py, group, name, follow_soft=False, budget=budget)
    if not isinstance(dset, h5py.Dataset) or dset.size > 8 or dset.dtype.kind not in "OSU":
        return ""
    try:
        raw = np.asarray(dset[()]).reshape(-1)
    except (OSError, ValueError, TypeError):
        return ""
    if raw.size == 0:
        return ""
    item = raw[0]
    out = item.decode("utf-8", "replace") if isinstance(item, (bytes, np.bytes_)) else str(item)
    return out.strip()[:_MAX_TEXT]


def _scalar(h5py: Any, group: Any, name: str, budget: Budget) -> tuple[float, str] | None:
    dset = resolve_child(h5py, group, name, follow_soft=False, budget=budget)
    if not isinstance(dset, h5py.Dataset) or dset.size != 1 or dset.dtype.kind not in "fiu":
        return None
    raw = np.asarray(dset[()]).reshape(-1)[0]
    value = float(f"{float(raw):.7g}") if raw.dtype.itemsize <= 4 else float(raw)  # float32 noise
    return (value, normalise_unit(attr_str(dset, "units"))) if np.isfinite(value) else None


def _child_group(h5py: Any, parent: Any, canSAS: str, fallback: str, budget: Budget) -> Any:
    """First child group whose ``canSAS_class`` is ``canSAS`` (any case), else
    the one named like ``fallback`` (``sassample``, ``sas...``)."""
    named = None
    for name in parent:
        child = resolve_child(h5py, parent, name, follow_soft=False, budget=budget)
        if not isinstance(child, h5py.Group):
            continue
        if attr_str(child, "canSAS_class").lower() == canSAS.lower():
            return child
        if named is None and str(name).lower().startswith(fallback):
            named = child
    return named


def entry_metadata(h5py: Any, data_group: Any, budget: Budget) -> dict[str, Any]:
    """Flat Inspector-friendly keys from the entry above ``data_group`` (its
    parent), mirroring ``io/orso.py``: ``title``, ``sample_name``, ``run``,
    ``instrument``, ``probe``, ``wavelength`` (+ ``wavelength_unit``), ...
    Empty strings (NCNR writes blank-padded titles) are left out."""
    entry = data_group.parent
    meta: dict[str, Any] = {}

    def put(key: str, value: Any) -> None:
        if value not in ("", None):
            meta[key] = value

    put("title", _text(h5py, entry, "title", budget))
    put("run", _text(h5py, entry, "run", budget))
    sample = _child_group(h5py, entry, "SASsample", "sassample", budget)
    if sample is not None:
        name = _text(h5py, sample, "name", budget)
        put("sample_name", name)
        for key, field in (
            ("sample_thickness", "thickness"),
            ("sample_temperature", "temperature"),
        ):
            got = _scalar(h5py, sample, field, budget)
            if got:
                meta[key], meta[f"{key}_unit"] = got
        got = _scalar(h5py, sample, "transmission", budget)
        if got:
            meta["sample_transmission"] = got[0]
    instrument = _child_group(h5py, entry, "SASinstrument", "sasinstrument", budget)
    if instrument is not None:
        put("instrument", _text(h5py, instrument, "name", budget))
        source = _child_group(h5py, instrument, "SASsource", "sassource", budget)
        if source is not None:
            put("probe", _text(h5py, source, "radiation", budget))
            got = _scalar(h5py, source, "incident_wavelength", budget)
            if got:
                meta["wavelength"], meta["wavelength_unit"] = got
    process = _child_group(h5py, entry, "SASprocess", "sasprocess", budget)
    if process is not None:
        put("process", _text(h5py, process, "name", budget))
        notes = [
            t
            for n in sorted(str(k) for k in process if str(k).lower().startswith("note"))
            if (t := _text(h5py, process, n, budget))
        ]
        if notes:
            meta["process_notes"] = notes[:_MAX_NOTES]
    return meta
