"""Correction pipeline for a dataset. Port of bosonPlotter.applyCorrections.

Pure calc layer. Applies, in order: trim -> x-offset -> beam-footprint scale
(GOTO #7b) -> background subtraction (+ y-offset, or neutron R-scale; an
anchor-point baseline (GOTO #2) beats the polynomial/slope forms) -> optional
reference-background subtraction -> magnetometry unit conversion -> smoothing
-> normalization -> derivative. Composes the already-ported processing/units
helpers; operates on a DataStruct + a params dict mirroring the MATLAB
``params`` struct (the GOTO additions are new keys, absent from MATLAB).
Categorical value channels are level-code carriers rather than measured
quantities: trim selects their rows, while every y transform skips them and
their level metadata is preserved (BUG-005).
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from quantized.heavy_import import heavy_imports

from ..cat_levels import surviving_level_order
from ..datastruct import DataStruct
from ..row_sidecars import slice_row_sidecars
from ..x_units import x_unit_of
from .backgrounds import anchor_baseline, footprint_factor
from .corrections_errors import (
    LINEAR_DERIVATIVE_MODES,
    correlated_mark,
    drop_bound_y_errors,
    parse_error_bindings,
    propagate_linear_errors,
)
from .corrections_mag import apply_mag_units
from .linear_uncertainty import Operator, smoothing_operator
from .processing import (
    check_savgol_window,
    cumulative_integral,
    derivative,
    log_derivative,
    normalize,
    smooth_data,
)
from .signal_corrections import detrend_channels, reference_divisors
from .transform_units import derived_labels as _derived_labels
from .transform_units import unit_product as _unit_product
from .transform_units import unit_quotient as _unit_quotient

__all__ = ["apply_corrections"]


def _finite_scale(raw: Any, name: str) -> float:
    """Validate a MAIN_PLAN #37 rescale factor, returning 1.0 when unset.

    A zero factor would collapse the axis to a point and a non-finite one would
    poison every downstream stage, so both fail loudly here rather than
    producing a silently ruined dataset. Error text stays ASCII — non-ASCII in
    an exception crashes Windows cp1252 log handlers.
    """
    if raw is None:
        return 1.0
    try:
        scale = float(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a number, got {raw!r}") from exc
    if not math.isfinite(scale):
        raise ValueError(f"{name} must be finite, got {scale}")
    if scale == 0.0:
        raise ValueError(f"{name} must be non-zero (a zero factor collapses the axis)")
    return scale


def _matlab_round(x: float) -> int:
    return int(math.copysign(math.floor(abs(x) + 0.5), x))


def _interp_zero_fill(
    bgx: np.ndarray, bgy: np.ndarray, xnew: np.ndarray, method: str
) -> np.ndarray:
    """interp1(bgx, bgy, xnew, method, 0): interpolate with 0 outside the range.

    The background may be scanned in either direction: it is sorted by x first, as
    ``interp1`` does (``np.interp`` returns nonsense on a descending x)."""
    if method not in ("linear", "spline", "pchip"):  # anything else used to run as pchip
        raise ValueError(f"bg_interp must be linear, spline or pchip, got {method!r}")
    order = np.argsort(bgx, kind="stable")
    order = order[np.isfinite(bgx[order])]  # a blank x sorts last and NaNs the top of the range
    bgx, bgy = bgx[order], bgy[order]
    if method == "linear":
        return np.asarray(np.interp(xnew, bgx, bgy, left=0.0, right=0.0), dtype=float)
    with heavy_imports("scipy.interpolate"):
        from scipy.interpolate import CubicSpline, PchipInterpolator

    if method == "spline":
        out = CubicSpline(bgx, bgy, bc_type="not-a-knot", extrapolate=False)(xnew)
    else:  # pchip
        out = PchipInterpolator(bgx, bgy, extrapolate=False)(xnew)
    return np.asarray(np.nan_to_num(out, nan=0.0), dtype=float)


def apply_corrections(
    data: DataStruct,
    params: dict[str, Any],
    *,
    bg_dataset: DataStruct | None = None,
    bg_interp: str = "linear",
    error_bindings: list[dict[str, Any]] | None = None,
) -> DataStruct:
    """Apply the correction pipeline to ``data``. Port of bosonPlotter.applyCorrections.

    ``params`` keys (all optional, with sensible defaults): xOff, yOff, bgSlope,
    bgInt, bgPoly, xTrimMin, xTrimMax, isNeutron, isMag, fieldUnit, momentUnit,
    sampleMass, sampleVolume, momentColumns (``corrections_mag``), smoothEnabled,
    smoothWindow, smoothMethod, normMethod, derivativeMode, dropYUncertainty
    (worksheet audit #9: blank the transformed channels' bound Y errors instead
    of propagating them).
    Bound Y errors propagate through smoothing, dY/dX, d2Y/dX2 and the
    cumulative integral (``corrections_errors``). GOTO additions (new, beyond MATLAB parity):
    bgAnchors + bgAnchorMethod (anchor-point baseline subtraction, #2) and
    footprintW + footprintL + footprintTwoTheta (XRR/NR beam-footprint scale,
    #7b — skips channels labelled ``dq``, like the neutron R-scale). MAIN_PLAN
    #37 adds xScale + yScale (arbitrary multiplicative rescaling, applied FIRST
    — see step 0). Returns a new DataStruct.

    Raises ``ValueError`` on a zero or non-finite xScale/yScale (the route
    turns that into a 422 rather than a 500).
    """
    time = np.asarray(data.time, dtype=float).copy()
    values = np.asarray(data.values, dtype=float).copy()
    # BUG-005: a categorical channel stores LEVEL CODES, not a measured
    # quantity. Every y correction below therefore applies only to numeric
    # channels. The categorical columns still follow row selection (trim) but
    # otherwise pass through bit-for-bit with their level tables. Keeping this
    # mask at the pipeline boundary is safer than asking each transform whether
    # its arithmetic happened to leave a code unchanged: zero-valued codes can
    # survive a derivative, normalization, or scale by coincidence while their
    # meaning has still been destroyed.
    categorical = set(data.cat_levels or ())
    error_roles = parse_error_bindings(error_bindings, values.shape[1])
    error_channels = set(error_roles)
    if categorical & error_channels:
        raise ValueError("a categorical channel cannot also be an uncertainty channel")
    numeric = [
        k
        for k in range(values.shape[1])
        if k not in categorical and k not in error_channels
    ]
    measured = set(numeric)
    requested_signal_channels = params.get("signalChannels")
    if requested_signal_channels is None:
        signal_numeric = list(numeric)
    else:
        if not isinstance(requested_signal_channels, list):
            raise ValueError("signalChannels must be a list of measured channel indices")
        signal_numeric = []
        for raw_channel in requested_signal_channels:
            if isinstance(raw_channel, bool) or not isinstance(raw_channel, int):
                raise ValueError("signalChannels must contain integer channel indices")
            if raw_channel not in measured:
                raise ValueError(
                    f"signal channel {raw_channel} is not a measured value channel"
                )
            if raw_channel not in signal_numeric:
                signal_numeric.append(raw_channel)
    for channel, (target, axis, _) in error_roles.items():
        if axis == "y" and target not in measured:
            raise ValueError(
                f"Y-error channel {channel} must target a measured value channel"
            )
    labels = list(data.labels)
    units = list(data.units)

    def set_signal_unit(channel: int, unit: str) -> None:
        units[channel] = unit
        for error_channel, (target, axis, _) in error_roles.items():
            if axis == "y" and target == channel:
                units[error_channel] = unit

    def scale_errors(axis: str, factor: float | np.ndarray, target: int | None = None) -> None:
        """Scale bound uncertainty magnitudes without changing their sign.

        Error channels are independent data columns and may be asymmetric; both
        halves obey the same magnitude rule.  ``target`` restricts a Y scale to
        the measured channel whose transform produced it.
        """

        magnitude = np.abs(factor)
        for channel, (bound_target, bound_axis, _) in error_roles.items():
            if bound_axis == axis and (target is None or bound_target == target):
                values[:, channel] = values[:, channel] * magnitude

    has_y_errors = any(
        axis == "y" and target in signal_numeric
        for target, axis, _ in error_roles.values()
    )
    # Worksheet audit #9: "drop uncertainty for this output" blanks the bound
    # Y errors of the transformed channels, so no step below has to refuse.
    dropped: list[int] = []
    propagated: list[int] = []
    if has_y_errors and params.get("dropYUncertainty", False):
        dropped = drop_bound_y_errors(values, error_roles, signal_numeric)
        has_y_errors = False
    # The smoothing operator, kept so a later derivative/integral propagates
    # through ONE composed operator (smoothed points are correlated).
    smooth_op: Operator | None = None

    # 0. Arbitrary X/Y rescaling (MAIN_PLAN #37) — a non-destructive unit
    # re-expression, so it runs FIRST and everything downstream is expressed in
    # the new units. That ordering is the whole design:
    #   * xTrimMin/Max, xOff, bgSlope/bgInt and bgAnchors are all picked by the
    #     user FROM THE PLOT, i.e. in displayed coordinates. Scaling later would
    #     silently redefine every one of them.
    #   * step 8's derivative then differentiates scaled y against scaled x, so
    #     d(y·sy)/d(x·sx) = (sy/sx)·dy/dx falls out correctly. Scaling at the END
    #     instead would multiply the derivative by sy alone — plainly wrong.
    #   * step 7's normalizations are scale-invariant, so they don't interact.
    # yScale multiplies measured channels and bound Y-error magnitudes by the
    # absolute factor. Categorical channels carry codes and are excluded by
    # BUG-005's mask below.
    x_scale = _finite_scale(params.get("xScale"), "xScale")
    y_scale = _finite_scale(params.get("yScale"), "yScale")
    if x_scale != 1.0:
        time = time * x_scale
        scale_errors("x", x_scale)
    if y_scale != 1.0:
        if numeric:
            values[:, numeric] = values[:, numeric] * y_scale
        scale_errors("y", y_scale)

    # 1. Trim on x.
    x_min = params.get("xTrimMin", float("nan"))
    x_max = params.get("xTrimMax", float("nan"))
    kept_rows: list[int] | None = None
    if not (math.isnan(x_min) and math.isnan(x_max)):
        mask = np.ones(time.size, dtype=bool)
        if not math.isnan(x_min):
            mask &= time >= x_min
        if not math.isnan(x_max):
            mask &= time <= x_max
        time = time[mask]
        values = values[mask, :]
        # BUG-006 site 7. This is the ONLY step here that changes the ROW COUNT,
        # so it is the only one whose row-indexed metadata sidecars need to move
        # -- and they were riding through unsliced, which is strictly worse than
        # the Extract/Split cases the bug started from: those produce a derived
        # copy, while this response is written straight back into the dataset and
        # the .dwk. Trim the first 50 of 100 rows and `text_columns` still held
        # 100 cells starting at row 0, so every visible text cell described a
        # row 50 places away. (An earlier version of this comment said "the code
        # below already reasons about `excludedRows` shifting under this same
        # trim" -- there is no `excludedRows` anywhere in this module; that
        # reasoning is in the FRONTEND, `store/corrections.ts`.)
        kept_rows = [int(i) for i in np.flatnonzero(mask)]

    # 2. X offset.
    time = time - params.get("xOff", 0.0)

    # 2b. XRR/NR beam-footprint scale (GOTO #7b): divide by the illuminated
    # fraction below the spill-over angle, unity above. Applied before any
    # background handling (it corrects the RAW measured intensity); skips
    # resolution channels labelled "dq" like the neutron R-scale below.
    fp_w = params.get("footprintW", 0.0)
    fp_l = params.get("footprintL", 0.0)
    if fp_w > 0 and fp_l > 0:
        theta = time / 2.0 if params.get("footprintTwoTheta", False) else time
        factor = footprint_factor(theta, beam_width=fp_w, sample_length=fp_l)
        for k in numeric:
            if labels[k].lower() != "dq":
                values[:, k] = values[:, k] / factor
                scale_errors("y", 1.0 / factor, k)

    # 3. Neutron R-scale, or background subtraction + y-offset.
    y_off = params.get("yOff", 0.0)
    if params.get("isNeutron", False):
        for k in numeric:
            if labels[k].lower() != "dq":
                values[:, k] = values[:, k] * y_off
                scale_errors("y", y_off, k)
    else:
        # An anchor-point baseline (GOTO #2) beats the polynomial/slope forms.
        bg_anchors = params.get("bgAnchors")
        anchor_bg = (
            anchor_baseline(
                time,
                values[:, numeric[0]] if numeric else time,
                bg_anchors,
                method=str(params.get("bgAnchorMethod", "pchip")),
            )
            if bg_anchors is not None and len(bg_anchors) >= 2
            else None
        )
        bg_poly = params.get("bgPoly")
        poly_coeffs = (
            np.asarray(bg_poly, dtype=float)
            if bg_poly is not None and len(bg_poly) > 2
            else None
        )
        for k in numeric:
            if anchor_bg is not None:
                y_bg = anchor_bg
            elif poly_coeffs is not None:
                y_bg = np.polyval(poly_coeffs, time)
            else:
                y_bg = params.get("bgSlope", 0.0) * time + params.get("bgInt", 0.0)
            values[:, k] = values[:, k] - y_bg - y_off

    # 4. Optional reference-background dataset subtraction.
    if bg_dataset is not None:
        bgx = np.asarray(bg_dataset.time, dtype=float)
        bgy = np.asarray(bg_dataset.values, dtype=float)[:, 0]
        bg_vals = _interp_zero_fill(bgx, bgy, time, bg_interp)
        for k in numeric:
            values[:, k] = values[:, k] - bg_vals

    # 5. Magnetometry unit conversion (values and their unit labels).
    converted_x: str | None = None
    mag_note: str | None = None
    if params.get("isMag", False):
        time, converted_x, mag_note = apply_mag_units(
            params, time, values, numeric, units, labels, scale_errors, set_signal_unit,
            error_channels=error_roles.keys(),
        )
        if converted_x is not None:  # x-bound errors were rescaled with x
            for channel, (_, axis, _) in error_roles.items():
                if axis == "x":
                    units[channel] = converted_x

    # 6. Smoothing (linear: bound Y errors propagate, see corrections_errors).
    if params.get("smoothEnabled", False) and signal_numeric:
        win = max(1, _matlab_round(params.get("smoothWindow", 5)))
        method = str(params["smoothMethod"]).lower()
        # ``savgol`` was the value shipped by the original Corrections UI.
        # Keep it as a wire-compatible alias for saved projects/macros while
        # using the canonical processing-layer spelling internally.
        if method == "savgol":
            method = "savitzky-golay"
        # A Savitzky-Golay window longer than the data is refused (not clamped).
        if method == "savitzky-golay":
            check_savgol_window(values.shape[0], win)
        poly_order = params.get("smoothPolyOrder", 2)
        if isinstance(poly_order, bool) or not isinstance(poly_order, int):
            raise ValueError("smoothPolyOrder must be a non-negative integer")
        if poly_order < 0:
            raise ValueError("smoothPolyOrder must be a non-negative integer")
        smoothed = smooth_data(
            values[:, signal_numeric],
            method=method,
            window=win,
            poly_order=poly_order,
        )
        values[:, signal_numeric] = smoothed
        if has_y_errors:
            smooth_op = smoothing_operator(
                values.shape[0], method=method, window=win, poly_order=poly_order
            )

    # 6b. Detrending. This is an analysis transform, not the correction
    # pipeline's physical background model: fit only the selected signal and
    # subtract its constant/linear/polynomial trend. Bound uncertainty is not
    # propagated through the fitted trend, so refuse rather than implying it
    # remained exact.
    detrend_order = params.get("detrendOrder")
    if detrend_order is not None:
        detrend_channels(
            time,
            values,
            signal_numeric,
            labels,
            detrend_order,
            has_y_errors=has_y_errors,
        )

    # 7. Normalization.
    norm = params.get("normMethod", "None")
    if norm in ("Range [0,1]", "Peak (max=1)", "Z-score"):
        method = {
            "Range [0,1]": "range",
            "Peak (max=1)": "peak",
            "Z-score": "zscore",
        }[norm]
        for k in signal_numeric:
            col = values[:, k].copy()
            if method == "range":
                span = float(np.nanmax(col) - np.nanmin(col)) if col.size else 0.0
                norm_factor = 1.0 if span == 0 else 1.0 / span
            elif method == "peak":
                peak = float(np.nanmax(np.abs(col))) if col.size else 0.0
                norm_factor = 1.0 if peak == 0 else 1.0 / peak
            else:
                sigma = float(np.nanstd(col, ddof=1)) if col.size else 0.0
                norm_factor = 1.0 if sigma == 0 else 1.0 / sigma
            values[:, k] = normalize(col, method=method)
            scale_errors("y", norm_factor, k)
            set_signal_unit(k, "")
    elif norm == "Area (integral=1)":
        normalized_unit = _unit_quotient("", converted_x or x_unit_of(data))
        for k in signal_numeric:
            area = float(np.trapezoid(values[:, k], time))
            if len(time) > 1 and time[-1] < time[0]:
                area = -area  # X running down (2-theta, wavelength): the area is still positive
            if not np.isfinite(area) or area == 0:
                raise ValueError(
                    f"cannot normalize channel {labels[k]!r} by area: "
                    "integral is zero or non-finite"
                )
            values[:, k] = values[:, k] / area
            scale_errors("y", 1.0 / area, k)
            set_signal_unit(k, normalized_unit)
    elif norm == "Reference":
        divisors = reference_divisors(
            time,
            values,
            signal_numeric,
            labels,
            explicit=params.get("normReferenceValue"),
            lower=params.get("normReferenceMin"),
            upper=params.get("normReferenceMax"),
        )
        for k, divisor in divisors.items():
            values[:, k] = values[:, k] / divisor
            scale_errors("y", 1.0 / divisor, k)
            set_signal_unit(k, "")

    # 8. Derivative / integral transforms. The finite differences and the
    # trapezoid integral are linear, so bound Y errors propagate; the log
    # derivative is not, and still refuses.
    deriv = params.get("derivativeMode", "None")
    if deriv == "dlog/dlog" and has_y_errors:
        raise ValueError(
            "the logarithmic derivative cannot propagate bound Y uncertainty; "
            "drop the uncertainty for this output or unassign the error columns"
        )
    integrand = (
        values[:, signal_numeric].copy() if has_y_errors and deriv == "∫Y dx" else None
    )
    x_unit = converted_x or x_unit_of(data)
    if deriv == "dY/dX" and signal_numeric:
        values[:, signal_numeric] = derivative(time, values[:, signal_numeric], order=1)
        for k in signal_numeric:
            set_signal_unit(k, _unit_quotient(units[k], x_unit))
    elif deriv == "d²Y/dX²" and signal_numeric:
        values[:, signal_numeric] = derivative(time, values[:, signal_numeric], order=2)
        for k in signal_numeric:
            set_signal_unit(k, _unit_quotient(units[k], x_unit, 2))
    elif deriv == "∫Y dx" and signal_numeric:
        values[:, signal_numeric] = cumulative_integral(time, values[:, signal_numeric])
        for k in signal_numeric:
            set_signal_unit(k, _unit_product(units[k], x_unit))
    elif deriv == "dlog/dlog" and signal_numeric:
        values[:, signal_numeric] = log_derivative(time, values[:, signal_numeric])
        for k in signal_numeric:
            set_signal_unit(k, "")
    if has_y_errors and (smooth_op is not None or deriv in LINEAR_DERIVATIVE_MODES):
        propagated = propagate_linear_errors(
            values,
            error_roles,
            signal_numeric,
            time=time,
            smooth_op=smooth_op,
            derivative_mode=deriv,
            integrand=integrand,
            labels=labels,
            correlated=data.metadata,
        )

    metadata = (
        dict(data.metadata)
        if kept_rows is None
        else slice_row_sidecars(data.metadata, kept_rows, int(data.time.size))
    )
    if converted_x is not None:
        metadata = {**metadata, "x_column_unit": converted_x}
        if "xUnit" in metadata:  # `x_unit_of` reads this key first
            metadata["xUnit"] = converted_x
    metadata = correlated_mark(metadata, labels, propagated=propagated, dropped=dropped)
    metadata = {k: v for k, v in metadata.items() if k != "correction_notes"}
    if mag_note:
        metadata["correction_notes"] = [mag_note]
    return DataStruct.create(
        time,
        values,
        labels=_derived_labels(deriv, labels, signal_numeric, data.metadata),
        units=units,
        metadata=metadata,
        cat_levels=data.cat_levels,
        level_order=surviving_level_order(
            data.level_order,
            data.cat_levels,
            np.array_equal(time, np.asarray(data.time, dtype=float)),
        ),
    )
