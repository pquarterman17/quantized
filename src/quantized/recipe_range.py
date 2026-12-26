"""The X unit and the subset range a recorded ``sigop`` / ``resample`` step
carries, applied headless as the app's replay applies them
(``lib/signalXUnit.ts``, ``lib/signalRange.ts``, ``transformResample.ts``
``computeResampleRanged``). Pure; raises ``ValueError`` rather than widening
to the whole data.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping
from typing import Any

import numpy as np

from quantized.calc.resample_align import align_resample
from quantized.calc.signal_ops import run_signal_op
from quantized.datastruct import DataStruct
from quantized.recipe_params import resample_params, sigop_params
from quantized.row_sidecars import slice_row_sidecars

__all__ = ["check_x_unit", "range_of", "replay_transform", "run_ranged"]

#: lib/signalRange.ts: methods that keep the rows (one output row per input row).
_ROW_KEEPING = frozenset((
    "median", "despike", "lowess", "convolve", "deconvolve", "hilbert", "unwrap",
    "percentile", "binomial", "wavelet-smooth", "wavelet-denoise",
))  # fmt: skip
_SIGOP_NEED = 4


def check_x_unit(p: Mapping[str, Any], data: DataStruct) -> None:
    """A filter whose range, width or frequency axis is in X units refuses data
    whose X unit is not the recorded one."""
    expected = p.get("xUnit")
    if not isinstance(expected, str) or p.get("op") != "sigop":
        return
    args = p.get("args") if isinstance(p.get("args"), Mapping) else {}
    assert isinstance(args, Mapping)

    def has(*keys: str) -> bool:
        return any(args.get(k) not in (None, "") for k in keys)

    method = p.get("method")
    needs = (
        has("xMin", "xMax")
        or (method in ("convolve", "deconvolve") and has("fwhm"))
        or (method == "zoom-fft" and has("fMin", "fMax"))
        or (method == "cwt" and args.get("axis") != "scale" and has("axisMin", "axisMax"))
    )
    if not needs:
        return
    meta = data.metadata or {}
    keys = ("xUnit", "x_column_unit", "xColumnUnit")
    actual = next((str(meta[k]).strip() for k in keys if str(meta.get(k) or "").strip()), "")
    if actual != expected.strip():
        raise ValueError(
            f"this step was recorded for X in {expected.strip() or 'an unknown unit'} but the "
            f"file's X is in {actual or 'an unknown unit'}"
        )


def _pair(v: Any) -> tuple[float, float] | None:
    if (
        isinstance(v, list)
        and len(v) == 2
        and all(isinstance(n, int | float) and not isinstance(n, bool) for n in v)
        and all(math.isfinite(n) for n in v)
    ):
        return float(v[0]), float(v[1])
    return None


def range_of(p: Mapping[str, Any]) -> dict[str, tuple[float, float]] | None:
    """The step's ``fitRange`` as ``{"x": ..., "rows": ...}``, or ``None``."""
    raw = p.get("fitRange")
    if raw is None:
        return None
    if not isinstance(raw, Mapping):
        raise ValueError("the recorded range is not valid: it is not an object")
    if "rowIds" in raw:
        raise ValueError("it ran on rows picked by hand, which belong to the recording worksheet")
    unknown = sorted(str(k) for k in set(raw) - {"x", "rows"})
    if unknown:
        raise ValueError(f"the recorded range has an unknown key: {unknown}")
    out: dict[str, tuple[float, float]] = {}
    if "x" in raw:
        x = _pair(raw["x"])
        if x is None or not x[0] < x[1]:
            raise ValueError("the recorded range's X needs two numbers, From below To")
        out["x"] = x
    if "rows" in raw:
        r = _pair(raw["rows"])
        if r is None or not (r[0].is_integer() and r[1].is_integer() and 0 <= r[0] <= r[1]):
            raise ValueError("the recorded range's rows are not valid")
        out["rows"] = r
    return out or None


def _take(data: DataStruct, rows: np.ndarray) -> DataStruct:
    return DataStruct.create(
        data.time[rows],
        data.values[rows],
        labels=data.labels,
        units=data.units,
        metadata=slice_row_sidecars(data.metadata, [int(r) for r in rows], int(data.time.size)),
        cat_levels=data.cat_levels,
        level_order=data.level_order,
    )


def _rows(data: DataStruct, rng: Mapping[str, tuple[float, float]], need: int) -> np.ndarray:
    n = int(data.time.size)
    keep = np.ones(n, dtype=bool)
    if "rows" in rng:
        first, last = int(rng["rows"][0]), int(rng["rows"][1])
        if last >= n:
            raise ValueError(f"the range's rows {first + 1}-{last + 1} are beyond the file's {n}")
        keep[:first] = False
        keep[last + 1 :] = False
    if "x" in rng:
        x = np.asarray(data.time, dtype=float)
        keep &= np.isfinite(x) & (x >= rng["x"][0]) & (x <= rng["x"][1])
    rows = np.flatnonzero(keep)
    if rows.size < need:
        raise ValueError(f"the range holds {rows.size} points, fewer than the {need} needed")
    return rows


Run = Callable[[DataStruct], tuple[DataStruct, list[str]]]


def run_ranged(p: Mapping[str, Any], data: DataStruct, run: Run) -> tuple[DataStruct, list[str]]:
    """``run`` over ``data`` read through the step's range: a row-keeping filter
    writes back on every row (blank outside the range); Resample's grid is
    bounded by the range; anything else takes the subset as its whole input."""
    rng = range_of(p)
    if rng is None:
        return run(data)
    resample = p.get("op") == "resample"
    rows = _rows(data, rng, 2 if resample else _SIGOP_NEED)
    subset = _take(data, rows)
    if resample and p.get("mode") == "range":
        x = np.asarray(subset.time, dtype=float)
        x = x[np.isfinite(x)]
        lo, hi = float(x.min()), float(x.max())
        if "x" in rng:
            lo, hi = max(lo, rng["x"][0]), min(hi, rng["x"][1])
        ends = [p[k] for k in ("start", "stop") if isinstance(p.get(k), int | float)]
        if any(v < lo or v > hi for v in ends):
            raise ValueError(f"the resample grid reaches outside the range (X {lo:g} to {hi:g})")
    out, warns = run(subset)
    if resample or p.get("method") not in _ROW_KEEPING:
        return out, warns
    if out.time.size != rows.size:
        raise ValueError("the filter did not return the rows of the range")
    values = np.full((data.time.size, out.values.shape[1]), np.nan)
    values[rows] = out.values
    metadata = dict(out.metadata)
    if "text_columns" in data.metadata:
        metadata["text_columns"] = data.metadata["text_columns"]
    full = DataStruct.create(
        data.time, values, labels=out.labels, units=out.units, metadata=metadata,
        cat_levels=out.cat_levels, level_order=out.level_order,
    )  # fmt: skip
    return full, warns


def replay_transform(data: DataStruct, p: Mapping[str, Any]) -> tuple[DataStruct, list[str]]:
    """One recorded ``resample`` / ``sigop`` step on ``data``: validated, its X
    unit checked and its range applied. ``(new dataset, warnings)``."""
    check_x_unit(p, data)

    def run(subset: DataStruct) -> tuple[DataStruct, list[str]]:
        if p["op"] == "resample":
            res = align_resample(subset, **resample_params(p))
            return res.data, [str(w.get("text", "")) for w in res.warnings]
        method, channels, args = sigop_params(p)
        sig = run_signal_op(subset, method, channels, args)
        return sig.data, list(sig.warnings)

    return run_ranged(p, data, run)
