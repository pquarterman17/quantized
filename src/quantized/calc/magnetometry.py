"""Magnetometry helpers. Ports of MATLAB +utilities magnetometry functions.

Pure calc layer. ``subtract_mag_background`` removes a linear (dia/paramagnetic)
background fit over a high-temperature window; ``convert_mag_units`` converts
field and (sample-aware) moment units.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .magnetometry_branches import split_branches
from .magnetometry_centre import half_and_mid, resolution_notes
from .magnetometry_crossing import _interp_crossing, robust_crossing
from .magnetometry_crossing import crossing_notes as _crossing_notes
from .magnetometry_highfield import check_background
from .magnetometry_loops import count_full_sweeps
from .magnetometry_sfd import compute_fwhm, merge_close_fields, sorted_unique
from .magnetometry_tails import check_tails
from .magnetometry_units import field_factor, moment_factor
from .processing import derivative, smooth_data

__all__ = [
    "convert_mag_units",
    "hysteresis_analysis",
    "subtract_hysteresis_background",
    "subtract_mag_background",
]

_EPS = float(np.finfo(float).eps)
#: A tail must span this share of the tail window ``(1 - hi_fraction) * max|H|`` to give a slope.
_MIN_TAIL_SPAN = 0.01

def subtract_mag_background(
    temperature: ArrayLike,
    moment: ArrayLike,
    *,
    fit_range: tuple[float, float] | None = None,
    auto_fraction: float = 0.1,
) -> tuple[NDArray[np.float64], float, float]:
    """Subtract a linear background fit over a high-T window. Port of subtractMagBackground.

    Fits ``M = slope*T + intercept`` over ``fit_range`` (or, by default, the top
    ``auto_fraction`` of the temperature span) and subtracts it from all points.
    Returns ``(corrected, slope, intercept)``. Falls back to the full range if the
    fit window has fewer than 2 points.
    """
    t = np.asarray(temperature, dtype=float).ravel()
    m = np.asarray(moment, dtype=float).ravel()
    n = t.size
    if n < 3:
        raise ValueError("need at least 3 data points")
    if m.size != n:
        raise ValueError("temperature and moment must be the same length")

    t_min, t_max = float(t.min()), float(t.max())
    if fit_range is None:
        mask = t >= (t_max - auto_fraction * (t_max - t_min))
    else:
        mask = (t >= fit_range[0]) & (t <= fit_range[1])
    if int(mask.sum()) < 2:
        mask = np.ones(n, dtype=bool)

    slope, intercept = np.polyfit(t[mask], m[mask], 1)
    corrected = m - (slope * t + intercept)
    return np.asarray(corrected, dtype=float), float(slope), float(intercept)


def subtract_hysteresis_background(
    h: ArrayLike,
    m: ArrayLike,
    *,
    hi_fraction: float = 0.7,
    min_points: int = 4,
) -> tuple[NDArray[np.float64], float, float]:
    """Remove a linear dia/paramagnetic background from an M-H hysteresis loop
    and vertically centre it.

    Both saturated tails (``|H| > hi_fraction * max|H|``) sit where
    ``M ~= +/-Ms + chi*H + offset``. Each tail is fit *separately* for its slope,
    the two are averaged, and that background susceptibility ``chi`` is removed
    (``M -= chi*H``). The loop is then centred on the midpoint of its two
    saturation plateaus so **no vertical offset remains** — the tails land
    symmetrically on ``+/-Ms`` about ``M = 0``.

    Fitting the tails separately matters: a single fit across *both* tails folds
    the +/-Ms jump between them into the slope (``chi + Ms/Hmax``), which
    over-subtracts and shears a well-saturated loop toward the origin. Per-tail
    slopes see only the constant ``+Ms`` or ``-Ms`` within one tail, so they
    recover the true background. A tail with no field spread gives no slope; the
    other tail's is then used. When neither gives one but both tails sit at the same
    ``|H|``, the loop is still centred (``chi = 0``).

    Improves on MATLAB ``bosonPlotter.hysteresis.subtractLinearBG`` (single
    both-tails fit, slope-only, offset kept — which left the loop vertically
    shifted). Falls back to that one tail's slope with no centring when high field
    is present on only one side (a minor loop — a symmetric centre is undefined).
    A no-op (``chi = offset = 0``, ``M`` unchanged) when fewer than
    ``min_points`` high-field points exist or the field span is degenerate.

    Distinct from :func:`subtract_mag_background` (M-vs-T, one-sided high-T
    window). Do not use that on a hysteresis loop.

    Returns ``(corrected, slope, offset)`` — ``slope`` = removed susceptibility
    ``chi``, ``offset`` = removed vertical shift.
    """
    hv = np.asarray(h, dtype=float).ravel()
    mv = np.asarray(m, dtype=float).ravel()
    if hv.size != mv.size:
        raise ValueError("h and m must be the same length")
    if hv.size == 0:
        raise ValueError("need at least 1 data point")

    h_max = float(np.nanmax(np.abs(hv)))
    if not np.isfinite(h_max) or h_max == 0.0:
        return mv.copy(), 0.0, 0.0
    thresh = hi_fraction * h_max
    pos = (hv > thresh) & np.isfinite(mv)  # a gap row is left out of its tail, not fitted
    neg = (hv < -thresh) & np.isfinite(mv)
    n_pos = int(np.count_nonzero(pos))
    n_neg = int(np.count_nonzero(neg))

    # A tail whose readings share (nearly) one field, e.g. a dwell or the doubled turning point,
    # gives no slope: polyfit then returns an arbitrary number.
    def slope_of(mask: NDArray[np.bool_]) -> float | None:
        if int(mask.sum()) < 2 or np.ptp(hv[mask]) <= _MIN_TAIL_SPAN * (h_max - thresh):
            return None
        value = float(np.polyfit(hv[mask], mv[mask], 1)[0])
        return value if np.isfinite(value) else None

    # Both saturated tails present: per-tail slope + vertical centring.
    if n_pos >= 2 and n_neg >= 2 and (n_pos + n_neg) >= min_points:
        slopes = [v for v in (slope_of(pos), slope_of(neg)) if v is not None]
        # No slope: the tail means still give the offset if the tails sit at matching |H|
        # (at unequal fields an unknown chi would bias it).
        mismatch = abs(float(np.mean(hv[pos]) + np.mean(hv[neg])))
        if not slopes and mismatch > _MIN_TAIL_SPAN * (h_max - thresh):
            return mv.copy(), 0.0, 0.0
        slope = sum(slopes) / len(slopes) if slopes else 0.0
        corrected = np.asarray(mv - slope * hv, dtype=float)
        offset = 0.5 * (float(np.mean(corrected[pos])) + float(np.mean(corrected[neg])))
        if not np.isfinite(offset):
            offset = 0.0
        return np.asarray(corrected - offset, dtype=float), slope, offset

    # High field on one side only (a minor loop): that tail's slope, no centring. A stray
    # point on the other side is left out, or the +/-Ms jump would be folded into the slope.
    side = pos if n_pos >= n_neg else neg
    one = slope_of(side) if int(side.sum()) >= min_points else None
    if one is None:
        return mv.copy(), 0.0, 0.0
    return np.asarray(mv - one * hv, dtype=float), one, 0.0


def _append_warn(s: str, msg: str) -> str:
    if not msg:
        return s
    return msg if not s else f"{s}\n{msg}"


def convert_mag_units(
    x: ArrayLike,
    y: ArrayLike,
    *,
    from_field: str = "Oe",
    to_field: str = "Oe",
    from_moment: str = "emu",
    to_moment: str = "emu",
    sample_mass: float = 0.0,
    sample_volume: float = 0.0,
) -> tuple[NDArray[np.float64], NDArray[np.float64], str, str, str]:
    """Convert field (x) and moment (y) units. Port of convertMagUnits.

    Returns ``(x_out, y_out, x_unit, y_unit, warning)``. Moment conversions are
    sample-aware (emu/g needs mass; emu/cm³, A/m, and kA/m need volume) and
    only from ``emu``. On a failed conversion the data is left unchanged, the
    unit label reverts to the source, and a message is appended to ``warning``.
    """
    x_out = np.asarray(x, dtype=float)
    y_out = np.asarray(y, dtype=float)
    x_unit, y_unit, warning = to_field, to_moment, ""

    x_factor, x_ok, x_reason = field_factor(from_field, to_field)
    if not x_ok:
        warning = _append_warn(warning, x_reason)
        x_unit = from_field
    elif x_out.size:
        x_out = x_out * x_factor

    y_factor, y_ok, y_reason = moment_factor(from_moment, to_moment, sample_mass, sample_volume)
    if not y_ok:
        warning = _append_warn(warning, y_reason)
        y_unit = from_moment
    elif y_out.size:
        y_out = y_out * y_factor

    return x_out, y_out, x_unit, y_unit, warning


def hysteresis_analysis(
    h: ArrayLike,
    m: ArrayLike,
    *,
    saturation_fraction: float = 0.8,
    pre_smooth: int = 0,
    virgin_detect: bool = True,
    field_unit: str = "",
) -> dict[str, Any]:
    """Analyze an M-H hysteresis loop. Port of utilities.hysteresisAnalysis.

    Splits the loop into ascending/descending branches (by sweep direction),
    extracts coercivity ``Hc`` (M=0 crossings), remanence ``Mr`` (H=0 crossings),
    saturation ``Ms`` (high-field average), squareness, loop area, and the
    switching-field distribution ``SFD`` (peak dM/dH). Returns a dict mirroring the
    MATLAB result struct (per-branch arrays, dM/dH, warnings).
    """
    hv = np.asarray(h, dtype=float).ravel()
    mv = np.asarray(m, dtype=float).ravel()
    if hv.size != mv.size:
        raise ValueError("h and m must be the same length")
    warnings: list[str] = []
    # A gap row (NaN) must not reach the branch split or the crossings: a NaN at the
    # M=0 crossing made a loop report no coercivity at all. Drop the pair and say so.
    finite = np.isfinite(hv) & np.isfinite(mv)
    if not bool(finite.all()):
        warnings.append(f"{int((~finite).sum())} rows with a missing field or moment were left out.")  # noqa: E501
        hv, mv = hv[finite], mv[finite]
    n = hv.size
    if n < 20:
        raise ValueError(f"need at least 20 data points (this loop has {n})")
    sweeps = count_full_sweeps(hv)
    if sweeps >= 4:
        raise ValueError(
            f"This data holds {sweeps // 2} loops ({sweeps} full field sweeps): one loop's branches "  # noqa: E501
            "would be paired with another's. Split it into single loops (detect_loops) and analyse each."  # noqa: E501
        )
    if pre_smooth > 0:
        mv = smooth_data_savgol(mv, pre_smooth)

    br = split_branches(hv, mv, virgin_detect=virgin_detect)
    asc_h, asc_m, desc_h, desc_m = br.asc_h, br.asc_m, br.desc_h, br.desc_m
    virgin = {"H": br.virgin_h, "M": br.virgin_m}
    warnings.extend(br.notes)
    if asc_h.size == 0:
        warnings.append("No ascending branch detected")
    if desc_h.size == 0:
        warnings.append("No descending branch detected")

    hc = np.array([np.nan, np.nan])
    spacing = [float("nan"), float("nan")]
    for k, (name, bh, bm, runs) in enumerate(
        (("ascending", asc_h, asc_m, br.asc_runs), ("descending", desc_h, desc_m, br.desc_runs))
    ):
        if not bh.size:
            continue
        pick = robust_crossing(bh, bm, 0.0)
        if math.isnan(pick.value):
            # The longest run misses M=0: a shorter run of the same direction may cross it.
            for a, b in runs[1:]:
                alt = robust_crossing(hv[a:b], mv[a:b], 0.0)
                if not math.isnan(alt.value):
                    pick = alt
                    warnings.append(f"The longest {name} run does not cross M=0; Hc is read from a shorter run.")  # noqa: E501
                    break
        hc[k], spacing[k] = pick.value, pick.spacing
        if math.isnan(hc[k]):
            warnings.append(f"No M=0 crossing on {name} branch")
        warnings.extend(_crossing_notes(name, pick))
    hc_mean, h_shift = half_and_mid(hc[0], hc[1])
    if not math.isfinite(hc_mean) and np.isfinite(hc).any():
        warnings.append(
            f"Only one branch crosses M=0 (at {float(hc[np.isfinite(hc)][0]):.4g}): Hc cannot be told from a loop shift."  # noqa: E501
        )
    hc_err, notes = resolution_notes(hc_mean, (spacing[0], spacing[1]), field_unit)
    warnings.extend(notes)
    if math.isfinite(hc_mean) and hc_mean > 0:
        asymm = abs(abs(hc[0]) - abs(hc[1])) / hc_mean
        if asymm > 0.1:
            warnings.append(f"Asymmetric loop: |Hc| differ by {asymm * 100:.0f}% (loop shift {h_shift:.4g} along the field)")  # noqa: E501

    mr = np.array([np.nan, np.nan])
    if asc_h.size:
        mr[0] = _interp_crossing(asc_m, asc_h, 0.0)
        if math.isnan(mr[0]):
            warnings.append("No H=0 crossing on ascending branch")
    if desc_h.size:
        mr[1] = _interp_crossing(desc_m, desc_h, 0.0)
        if math.isnan(mr[1]):
            warnings.append("No H=0 crossing on descending branch")
    mr_mean, v_shift = _size_and_shift(mr, warnings, "Mr", _MR_BRANCHES)

    hmax = float(np.max(np.abs(hv)))
    sat_thresh = saturation_fraction * hmax
    ms = np.array([np.nan, np.nan])
    if desc_h.size:
        hi = desc_h > sat_thresh
        if int(hi.sum()) >= 3:
            ms[0] = float(np.mean(desc_m[hi]))
    if asc_h.size:
        lo = asc_h < -sat_thresh
        if int(lo.sum()) >= 3:
            ms[1] = float(np.mean(asc_m[lo]))
    ms_mean, ms_mid = _size_and_shift(ms, warnings, "Ms", _MS_BRANCHES)
    if not math.isfinite(v_shift):
        v_shift = ms_mid

    # High-field check. Two different things look alike here: a loop that is still
    # OPEN at the field ends (branches not merged: not saturated), and a closed loop
    # whose M keeps changing linearly with field (a dia/paramagnetic background that
    # biases Hc, Mr and Ms read from the raw loop). MATLAB pooled both tails, whose
    # mean is ~0 on any symmetric loop, and flagged every loop; not ported.
    tails = check_tails(hv, mv)
    background_slope = float("nan")
    if desc_h.size and asc_h.size:
        if tails.open:
            warnings.append(tails.message)
        else:
            background_slope, notes = check_background(hv, mv, sat_thresh, ms_mean)
            warnings.extend(notes)

    # Squareness = Mr/Ms (MATLAB capped it at 1 with min). MATLAB's min ignores NaN, so
    # a loop with no H=0 crossing (Mr NaN) reported a perfectly square 1; the port
    # inherited that via np.fmin. Undefined inputs now give NaN honestly, and a ratio
    # above 1 is reported as is with a flag, not hidden as a perfectly square loop.
    if math.isfinite(mr_mean) and math.isfinite(ms_mean) and ms_mean > 0:
        squareness = mr_mean / ms_mean
        if squareness > 1.0:
            warnings.append(
                f"Mr/Ms = {squareness:.3g} is above 1: Ms was not reached (loop not saturated) or the "  # noqa: E501
                "background was taken from the wrong field range; the squareness is not meaningful."
            )
    else:
        squareness = float("nan")
        which, vals = ("Mr", mr) if not math.isfinite(mr_mean) else ("Ms", ms)
        if int(np.isfinite(vals).sum()) == 1:  # one branch read: its own warning names it
            why = f"{which} is not known from both branches"
        else:
            why = "no H=0 crossing (Mr)" if which == "Mr" else "no saturation (Ms)"
        warnings.append(f"Squareness undefined: {why}")

    sfd = {"peakH": float("nan"), "peakdMdH": float("nan"), "fwhm": float("nan")}
    dmdh_asc: NDArray[np.float64] = np.array([])
    dmdh_desc: NDArray[np.float64] = np.array([])
    if asc_h.size >= 5:
        hu, mu = merge_close_fields(*sorted_unique(asc_h, asc_m))
        if hu.size >= 5:
            dmdh_asc = derivative(hu, mu, pre_smooth=max(3, pre_smooth))
            pk = int(np.argmax(np.abs(dmdh_asc)))
            sfd = {
                "peakH": float(hu[pk]),
                "peakdMdH": float(dmdh_asc[pk]),
                "fwhm": compute_fwhm(hu, np.abs(dmdh_asc), pk),
            }
    if desc_h.size >= 5:
        hud, mud = merge_close_fields(*sorted_unique(desc_h, desc_m))
        if hud.size >= 5:
            dmdh_desc = derivative(hud, mud, pre_smooth=max(3, pre_smooth))

    loop_area = float("nan")
    if asc_h.size and desc_h.size:
        ha_u, ma_u = sorted_unique(asc_h, asc_m)
        hd_u, md_u = sorted_unique(desc_h, desc_m)
        hmin_ov = max(ha_u[0], hd_u[0])
        hmax_ov = min(ha_u[-1], hd_u[-1])
        if hmax_ov > hmin_ov and ha_u.size >= 2 and hd_u.size >= 2:
            hgrid = np.linspace(hmin_ov, hmax_ov, 500)
            m_asc_i = np.interp(hgrid, ha_u, ma_u, left=np.nan, right=np.nan)
            m_desc_i = np.interp(hgrid, hd_u, md_u, left=np.nan, right=np.nan)
            valid = ~np.isnan(m_asc_i) & ~np.isnan(m_desc_i)
            if int(valid.sum()) > 10:
                loop_area = abs(
                    float(np.trapezoid(m_desc_i[valid], hgrid[valid]))
                    - float(np.trapezoid(m_asc_i[valid], hgrid[valid]))
                )

    return {
        "Hc": hc,
        "HcMean": hc_mean,
        "HShift": h_shift,
        "HcUncertainty": hc_err,
        "MShift": v_shift,
        "Mr": mr,
        "MrMean": mr_mean,
        "Ms": ms,
        "MsMean": ms_mean,
        "squareness": squareness,
        "loopArea": loop_area,
        "SFD": sfd,
        "ascending": {"H": asc_h, "M": asc_m},
        "descending": {"H": desc_h, "M": desc_m},
        "virgin": virgin,
        "dMdH_asc": dmdh_asc,
        "dMdH_desc": dmdh_desc,
        "backgroundSlope": background_slope,
        "tailsOpen": tails.open,
        "tailOpening": tails.ratio,
        "warnings": warnings,
    }


#: The branch each of the two values of Mr and of Ms is read on, in the order of the arrays.
_MR_BRANCHES = ("ascending branch", "descending branch")
_MS_BRANCHES = ("descending branch at positive field", "ascending branch at negative field")


def _size_and_shift(
    v: NDArray[np.float64], warnings: list[str], name: str, branches: tuple[str, str]
) -> tuple[float, float]:
    """Half the distance of the two branch values and their midpoint.

    With one branch only the value is NOT passed on as the loop's: a vertical offset of the
    moment (sample holder, background) adds to it as much as the quantity itself, and only
    the two branches together separate them (half the distance keeps ``M``, the midpoint is
    the offset). So both numbers are NaN, and the one value that exists is named, with its
    branch, in the warning. ``branches`` names the branch of ``v[0]`` and ``v[1]``.
    """
    half, mid = half_and_mid(float(v[0]), float(v[1]))
    if math.isfinite(half):
        return half, mid
    one = np.flatnonzero(np.isfinite(v))
    if one.size == 0:
        return float("nan"), float("nan")
    k = int(one[0])
    warnings.append(
        f"{name} is known from the {branches[k]} only ({float(v[k]):.4g} as read). Without the "
        f"other one an offset of the moment cannot be told from {name}, so none is reported."
    )
    return float("nan"), float("nan")


def smooth_data_savgol(m: NDArray[np.float64], window: int) -> NDArray[np.float64]:
    """Savitzky-Golay presmooth used by the (default-off) PreSmooth path."""
    return smooth_data(m, method="savitzky-golay", window=window)
