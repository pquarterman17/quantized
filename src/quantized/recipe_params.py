"""Validation of a saved template's recorded step params, as the app validates
them before a replay -- the headless side of ``lib/transformResample.ts``
``resampleParamsOf`` and ``lib/transformSigop.ts`` ``sigopParamsOf`` -- plus
the input checks ``qz run`` reports as warnings (``recipe_run.py``).

A template is user-editable JSON, so nothing in it is trusted: each function
returns the normalized params the app would send, or raises ``ValueError``
with the app's message. Pure.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

import numpy as np

from quantized.datastruct import DataStruct

__all__ = [
    "UNRECORDED_NOTE",
    "conform_width",
    "input_check",
    "shifted_column_problem",
    "resample_params",
    "sigop_params",
    "step_params_problem",
]

#: Every parameter a recorded step of these kinds may carry. One that is not
#: listed would be skipped, so it refuses the recipe instead.
_STEP_KEYS = {
    # lib/fitStepParams.ts
    "fit": frozenset((
        "model", "p0", "yKey", "xKey", "range", "fitRange", "rowIds", "sourceRowCount",
        "rowXFingerprint", "nPoints", "lower", "upper", "fixed", "constraints", "autoStart",
        "smearing", "weight", "statsVersion", "fitTemplate",
    )),
    "correction": frozenset(("params", "bg")),  # store/correctionsRun.ts
    # store/computedColumnsRun.ts, computedErrorRun.ts, derivedColumnRun.ts
    # lib/transformResample.ts, transformSigop.ts, transformRun.recordedProvenance.
    # One not listed would be ignored (a range, a unit), so it refuses the recipe.
    "resample": frozenset((
        "op", "mode", "nPoints", "step", "start", "stop", "with", "method", "outOfRange",
        "sortUnsorted", "acceptedXUnits", "fitRange", "input", "inputIsTarget", "outputs",
    )),
    "sigop": frozenset((
        "op", "method", "channels", "args", "xUnit", "fitRange",
        "input", "inputIsTarget", "outputs",
    )),
    "expression": frozenset((
        "name", "expr", "errorOf", "errorSource", "derived", "unit", "unitExpr", "fits",
        "propagate", "sigmaName", "sigmaExpr", "sigmaUnit", "allowUnitMismatch",
    )),
}

#: Every correction parameter (the wire names of routes/corrections.CorrectionParams).
_CORRECTION_KEYS = frozenset((
    "xOff", "yOff", "bgSlope", "bgInt", "bgPoly", "xTrimMin", "xTrimMax", "isNeutron", "isMag",
    "fieldUnit", "momentUnit", "momentColumns", "sampleMass", "sampleVolume", "smoothEnabled",
    "smoothWindow", "smoothMethod", "smoothPolyOrder", "normMethod", "normReferenceValue",
    "normReferenceMin", "normReferenceMax", "detrendOrder", "derivativeMode", "signalChannels",
    "dropYUncertainty", "bgAnchors", "bgAnchorMethod", "footprintW", "footprintL",
    "footprintTwoTheta", "xScale", "yScale",
))  # fmt: skip

_RESAMPLE_METHODS = ("linear", "pchip", "spline", "makima")
_SIGOP_METHODS = (
    "median", "despike", "lowess", "convolve", "deconvolve", "hilbert", "ifft",
    "reduce-bin", "reduce-duplicates", "reduce-nth",
    "unwrap", "percentile", "binomial", "envelope-extrema", "coherence", "decimate-aa", "zoom-fft",
    "cwt", "dwt", "wavelet-reconstruct", "wavelet-smooth", "wavelet-denoise",
)  # fmt: skip


def _finite(v: Any) -> bool:
    return isinstance(v, int | float) and not isinstance(v, bool) and math.isfinite(v)


def _whole(v: Any) -> bool:
    return _finite(v) and float(v).is_integer()


def step_params_problem(kind: str, raw: Mapping[str, Any]) -> str | None:
    """Why a step's recorded params cannot all be honoured, or ``None``."""
    known = _STEP_KEYS.get(str(raw.get("op")) if kind == "transform" else kind)
    # A worksheet operation (no name/expr) is refused under its own message.
    if known is None or (kind == "expression" and "name" not in raw):
        return None
    unknown = sorted(str(k) for k in raw if k not in known)
    if unknown:
        return f"unsupported parameter(s) {', '.join(unknown)}: this version cannot replay them"
    if kind == "correction" and isinstance(raw.get("params"), Mapping):
        unknown = sorted(str(k) for k in raw["params"] if k not in _CORRECTION_KEYS)
        if unknown:
            listed = ", ".join(unknown)
            return f"unsupported correction(s) {listed}: this version cannot replay them"
    if kind != "fit":
        return None
    for key in ("p0", "lower", "upper", "fixed", "constraints", "autoStart"):
        if raw.get(key) is not None and not isinstance(raw[key], list):
            return f'the fit parameter "{key}" must be a list'
    ties = raw.get("constraints")
    if ties and not all(isinstance(t, str) for t in ties):
        return 'the fit parameter "constraints" must be a list of texts'
    if ties and any(t.strip() for t in ties):
        # lib/fitStepDecode.ts reads ties only beside the recorded channels and starts.
        if not isinstance(raw.get("p0"), list) or not isinstance(raw.get("yKey"), int):
            return "its tied parameters were recorded without the channels and start values"
        if len(ties) != len(raw["p0"]):
            return "its tied parameters do not match its start values"
    return None


def resample_params(raw: Mapping[str, Any]) -> dict[str, Any]:
    """The ``align_resample`` keyword arguments a recorded ``resample`` step
    asks for (``n_points``/``step``/``range`` grids; ``match`` is refused --
    it needs another dataset)."""
    mode = str(raw.get("mode", ""))
    if mode == "match":
        raise ValueError("a resample onto another dataset's x has no headless equivalent")
    if mode not in ("n_points", "step", "range"):
        raise ValueError(f'unknown resample grid "{mode}"')
    method = str(raw.get("method", "linear"))
    if method not in _RESAMPLE_METHODS:
        raise ValueError(f'unknown resample method "{method}"')
    out_of_range = str(raw.get("outOfRange", "nan"))
    if out_of_range not in ("nan", "clip"):
        raise ValueError(f'unknown out-of-range rule "{out_of_range}"')

    def need(key: str) -> float:
        if not _finite(raw.get(key)):
            raise ValueError(f'resample "{mode}" needs a number "{key}"')
        return float(raw[key])

    kw: dict[str, Any] = {
        "mode": mode,
        "method": method,
        "out_of_range": out_of_range,
        "unsorted": "sort" if raw.get("sortUnsorted") is True else "refuse",
    }
    if mode == "n_points":
        n = need("nPoints")
        if not float(n).is_integer() or n < 2:
            raise ValueError('resample "nPoints" must be an integer >= 2')
        kw["n_points"] = int(n)
    elif mode == "step":
        kw["step"] = need("step")
    else:
        kw.update(start=need("start"), stop=need("stop"), step=need("step"))
    return kw


def sigop_params(raw: Mapping[str, Any]) -> tuple[str, list[int], dict[str, Any]]:
    """``(method, channels, args)`` of a recorded ``sigop`` step."""
    method = str(raw.get("method", ""))
    if method not in _SIGOP_METHODS:
        raise ValueError(f'unknown signal operation "{method}"')
    channels = raw.get("channels", [])
    if channels is None:
        channels = []
    if not isinstance(channels, list) or not all(_whole(c) for c in channels):
        raise ValueError(f'"{method}" needs integer "channels"')
    args = raw.get("args", {})
    if args is None:
        args = {}
    if not isinstance(args, Mapping):
        raise ValueError(f'"{method}" arguments must be an object')
    for k, v in args.items():
        if not isinstance(v, int | float | str | bool):
            raise ValueError(f'"{method}" argument "{k}" must be a number, text or yes/no')
    if method == "ifft":
        m: Any = args.get("magnitudeChannel")
        p: Any = args.get("phaseChannel")
        if not (_whole(m) and _whole(p) and m >= 0 and p >= 0 and m != p):
            raise ValueError(
                '"ifft" needs two different whole-number column indices '
                "(magnitudeChannel, phaseChannel)"
            )
    return method, [int(c) for c in channels], dict(args)


UNRECORDED_NOTE = "columns matched by position: this recipe has no recorded column names"


def _norm(v: Any) -> str:
    return str(v).strip().lower()


def _show(name: str, unit: str) -> str:
    return f"{name} ({unit})" if unit else name


def input_check(
    expects: Any, data: DataStruct, match: str = "name"
) -> tuple[list[str], list[str]]:
    """``(problems, notes)`` for running a recipe on ``data`` (``lib/recipeBatchBind.ts``).

    Recorded steps read columns BY POSITION, so a file whose column there is
    another quantity would be read wrong with no error. ``match="name"``
    (default): every required column must have the recorded name AND unit at
    its recorded position, present once, and X must have the recorded name and
    unit; anything else is a PROBLEM (the input fails, nothing is written for
    it; units are never converted). A column found under its name elsewhere is
    named as "in another order": the app's Batch... reorders such a file, the
    headless run does not. ``match="position"``: names are not compared (they
    legitimately differ per file), units still are; the pairs are a NOTE. A
    recipe with no recorded input runs by position and says so in a note.
    """
    if not isinstance(expects, Mapping) or not isinstance(expects.get("columns"), list):
        return [], [UNRECORDED_NOTE]
    problems: list[str] = []
    notes: list[str] = []
    renamed: list[str] = []
    for i, col in enumerate(expects["columns"]):
        if not isinstance(col, Mapping) or col.get("required") is not True:
            continue
        name, unit = str(col.get("name", "")), str(col.get("unit", ""))
        want = _show(name, unit)
        if i >= data.n_channels:
            problems.append(
                f"needs {want} as column {i + 1}; this file has only {data.n_channels} column(s)"
            )
            continue
        got, got_unit = data.labels[i], data.units[i]
        if match == "name":
            twice = [k + 1 for k, lbl in enumerate(data.labels) if _norm(lbl) == _norm(name)]
            if len(twice) > 1:
                problems.append(
                    f'has "{name}" {len(twice)} times (columns {twice}): cannot tell which'
                )
            elif _norm(got) != _norm(name):
                where = f' (it has "{name}" as column {twice[0]}: another order)' if twice else ""
                problems.append(
                    f"needs {want} as column {i + 1}; this file has {_show(got, got_unit)}{where}"
                )
                continue
        elif _norm(got) != _norm(name):
            renamed.append(f'"{got}" as "{name}"')
        if unit.strip() and got_unit.strip() and unit.strip() != got_unit.strip():
            problems.append(f"needs {want}; this file has {_show(got, got_unit)}")
    x = expects.get("x")
    if isinstance(x, Mapping):
        xn, xu = str(x.get("name", "")), str(x.get("unit", ""))
        meta = data.metadata or {}
        have_n = str(meta.get("x_column_name") or meta.get("x_column_long") or "x")
        have_u = str(meta.get("x_column_unit") or "")
        if (match == "name" and _norm(have_n) != _norm(xn)) or (
            xu.strip() and have_u.strip() and xu.strip() != have_u.strip()
        ):
            problems.append(
                f"needs X column {_show(xn, xu)}; this file has X column {_show(have_n, have_u)}"
            )
    if match == "position":
        notes.append(
            "columns matched by position (names not compared)"
            + (": " + ", ".join(renamed) if renamed else "")
        )
    return problems, notes


def conform_width(
    expects: Any, data: DataStruct
) -> tuple[DataStruct, list[str]]:
    """``data`` laid out as wide as the recording input, for a recipe that adds
    columns (``expects.fullWidth``, ``lib/recipeExpect.ts``): the recorded
    steps find the added columns right after that width, so extra columns are
    left out and missing (never read) ones are blank -- the app's working copy
    (``lib/recipePreflight.ts`` ``conformData``). Unchanged otherwise."""
    if not isinstance(expects, Mapping) or expects.get("fullWidth") is not True:
        return data, []
    columns = expects.get("columns")
    if not isinstance(columns, list) or len(columns) == data.n_channels:
        return data, []
    width, have = len(columns), data.n_channels
    keep = min(width, have)
    values = np.full((data.values.shape[0], width), np.nan)
    values[:, :keep] = data.values[:, :keep]
    pad = [c if isinstance(c, Mapping) else {} for c in columns[keep:]]
    notes = (
        [f"columns after {width} are left out: the recipe adds its own there"]
        if have > width
        else []
    )
    out = DataStruct.create(
        data.time,
        values,
        labels=[*data.labels[:keep], *(str(c.get("name", "")) for c in pad)],
        units=[*data.units[:keep], *(str(c.get("unit", "")) for c in pad)],
        metadata=data.metadata,
        cat_levels={k: v for k, v in (data.cat_levels or {}).items() if k < keep} or None,
        level_order={k: v for k, v in (data.level_order or {}).items() if k < keep} or None,
    )
    return out, notes


def shifted_column_problem(
    expects: Any, data: DataStruct, refs: set[int], adds: bool
) -> str | None:
    """For a recipe saved before ``fullWidth``: a step reading a position past
    the recorded columns reads a column the recipe ADDS; a file with its own
    column there would be read instead (``lib/recipeExpect.ts``
    ``shiftedColumnRefusal``)."""
    if not adds or not isinstance(expects, Mapping) or expects.get("fullWidth") is True:
        return None
    columns = expects.get("columns")
    if not isinstance(columns, list):
        return None
    for c in sorted(refs):
        if len(columns) <= c < data.n_channels:
            return (
                f"a step reads column {c + 1}, which was a column the recipe adds; this file "
                f'has its own column there ("{data.labels[c]}"). Save the recipe again to run '
                "it on files of another width"
            )
    return None
