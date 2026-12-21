"""Spectroscopy and thermal-tune tables of a Nanosurf ``.nid`` file (see
``nanosurf_nid`` for the layout, the order of the two sweeps and what is refused).

Pure layer.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.io._array_books import table_datastruct
from quantized.io._nid_layout import (
    _SPEC,
    _THERMAL,
    _TO_NM,
    _TO_NN,
    MAX_CURVES,
    _Array,
    _common_meta,
    _float,
    _info,
    _pick,
    _Sections,
    _unit_factor,
)

__all__ = ["read_spectroscopy", "read_thermal"]

_TURN_TOLERANCE = 0.05
_SPRING = re.compile(r"^D\[([-+0-9.eE]+)\]\*\[N/m\]$")


def _spring_constant(sections: _Sections) -> str | None:
    text = sections.get("DataSet\\Calibration\\Cantilever", {}).get("Prop0", "")
    m = _SPRING.match(text.strip())
    return f"{float(m.group(1)):g} N/m" if m else None


def _curve(
    zf: NDArray[np.float64],
    df: NDArray[np.float64],
    zb: NDArray[np.float64],
    db: NDArray[np.float64],
    number: int,
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """One curve in time order: the forward line, then the backward line (reversed
    when it is stored in the forward line's Z direction)."""
    up_f, up_b = zf[-1] > zf[0], zb[-1] > zb[0]
    if zf[-1] == zf[0] or zb[-1] == zb[0]:
        raise ValueError(f"curve {number}: Z does not change along a line")
    if up_f == up_b:
        zb, db = zb[::-1], db[::-1]
    z, d = np.concatenate([zf, zb]), np.concatenate([df, db])
    span = float(np.ptp(z))
    if abs(float(zf[-1] - zb[0])) > _TURN_TOLERANCE * span:
        raise ValueError(
            f"curve {number}: the forward and backward lines do not meet at the turn, so the "
            "stored order of the points is not the one this reader knows"
        )
    return z, d


def read_spectroscopy(
    path: Path, raw: bytes, sections: _Sections, arrays: list[_Array]
) -> DataStruct:
    zf_a, zb_a = (_pick(arrays, f, "Z-Axis Sensor") for f in _SPEC)
    df_a, db_a = (_pick(arrays, f, "Deflection") for f in _SPEC)
    if not (zf_a.lines == df_a.lines == zb_a.lines == db_a.lines):
        raise ValueError("the forward and backward channels differ in the number of lines")
    zfac = _unit_factor(zf_a.unit, _TO_NM, "Z sensor")
    if zb_a.unit != zf_a.unit or db_a.unit != df_a.unit:
        raise ValueError("the forward and backward channels differ in unit")
    dfac = _unit_factor(df_a.unit, _TO_NN, "deflection")
    zf, zb, df, db = (a.values(raw) for a in (zf_a, zb_a, df_a, db_a))
    last = zf_a.kv.get("CurLine", "")
    count = min(zf_a.lines, int(last) + 1) if last.lstrip("-").isdigit() else zf_a.lines
    curves: list[tuple[int, NDArray[np.float64], NDArray[np.float64]]] = []
    skipped: list[int] = []
    for k in range(max(count, 0)):
        nf, nb = zf_a.valid(k), zb_a.valid(k)
        if (
            min(nf, nb, df_a.valid(k), db_a.valid(k)) < 2
            or (nf != df_a.valid(k))
            or (nb != db_a.valid(k))
        ):
            skipped.append(k + 1)
            continue
        z, d = _curve(zf[k, :nf], df[k, :nf], zb[k, :nb], db[k, :nb], k + 1)
        curves.append((k + 1, z * zfac, d * dfac))
    if not curves:
        raise ValueError("the file holds no complete force curve")
    if len(curves) > MAX_CURVES:
        raise ValueError(f"the file holds {len(curves)} curves; a table takes at most {MAX_CURVES}")
    rows = max(len(z) for _, z, _ in curves)
    cols: list[tuple[str, NDArray[Any], str]] = []
    for number, z, d in curves:
        for label, arr, unit in (
            (f"Z sensor {number}", z, "nm"),
            (f"Deflection {number}", d, "nN"),
        ):
            pad = np.full(rows, np.nan)
            pad[: len(arr)] = arr
            cols.append((label, pad, unit))
    meta = _common_meta(path, sections)
    meta.update(nanosurf_curves=len(curves), nanosurf_points_per_line=zf_a.points)
    spring = _spring_constant(sections)
    if spring:
        meta["nanosurf_spring_constant"] = spring
    for key, out in (("Setpoint", "nanosurf_setpoint"),):
        if key in _info(sections):
            meta[out] = _info(sections)[key]
    grid = sections.get("DataSet\\SpecInfos\\SpecMapTable", {}).get("Map0")
    if grid:
        meta["nanosurf_map"] = grid
    notes = [
        "Rows are in time order: the forward line, then the backward line reversed (it is "
        "stored from the far end to the surface). Shorter curves end in empty cells.",
        "Z is the measured Z sensor and the deflection is the force the instrument "
        "calibrated; neither was re-scaled.",
    ]
    if skipped:
        notes.append(
            f"Lines without a complete forward and backward sweep were left out: {skipped}."
        )
    meta["notes"] = notes
    return table_datastruct(
        cols, x=np.arange(rows, dtype=float), x_name="Point", x_unit="", metadata=meta
    )


def read_thermal(path: Path, raw: bytes, sections: _Sections, arrays: list[_Array]) -> DataStruct:
    fft, fit = (_pick(arrays, f, "Amplitude Spectral Density") for f in _THERMAL)
    if fft.lines != 1 or fit.lines != 1:
        raise ValueError("a thermal tune is one line")
    axis_keys = ("Dim0Min", "Dim0Range", "Points", "Dim0Unit", "Dim2Unit")
    if any(fft.kv.get(k) != fit.kv.get(k) for k in axis_keys):
        raise ValueError("the spectrum and its fit are not on the same frequency axis")
    if fft.points < 2:
        raise ValueError("a thermal tune needs at least two points")
    lo, span = _float(fft.kv, "Dim0Min", fft.name), _float(fft.kv, "Dim0Range", fft.name)
    freq = lo + np.arange(fft.points) * (span / (fft.points - 1))
    unit = fft.unit
    meta = _common_meta(path, sections)
    for key, out in (
        ("Spring Constant:", "nanosurf_spring_constant"),
        ("Frequency:", "nanosurf_peak_frequency"),
        ("Peak Value:", "nanosurf_peak_value"),
        ("Q Factor:", "nanosurf_q_factor"),
        ("Cantilever temperature", "nanosurf_temperature"),
    ):
        if key in _info(sections):
            meta[out] = _info(sections)[key]
    meta["notes"] = ["Thermal tune: amplitude spectral density against frequency, with its fit."]
    return table_datastruct(
        [
            ("Amplitude spectral density", fft.values(raw)[0], unit),
            ("Fit", fit.values(raw)[0], unit),
        ],
        x=freq,
        x_name=fft.kv.get("Dim0Name", "Frequency"),
        x_unit=fft.kv.get("Dim0Unit", "Hz"),
        metadata=meta,
    )
