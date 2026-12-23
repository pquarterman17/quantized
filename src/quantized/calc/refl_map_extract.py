"""One reflectivity curve from a low-angle detector map.

At every sample angle the channels inside a band around the specular ridge are
summed and the background under the band, estimated from windows on both
sides in the SAME strip, is subtracted (``calc.refl_map_background``). The
result is a ``DataStruct`` with Q, R, dR and dQ ready for Combine scans and the
Reflectometry window, plus a details record with everything a window needs to
draw the band and the windows over the map and to explain every number.

What is estimated and what is only reported:

* the ridge offset (2theta - 2 omega) is estimated with its error and
  REPORTED; Q uses the nominal omega unless ``theta_offset`` is given or
  ``use_estimated_offset`` is set. Nothing is shifted silently.
* net counts are kept with their sign (a negative net rate has an error bar;
  nothing is clipped).
* errors are counting errors including the background's, the attenuator and
  the count time; a count of zero has the error of one count.
* R is in counts per second unless ``incident_rate`` (the direct beam, cps at
  the same attenuation convention) is given.

Not done, on purpose: dead-time correction without a dead time the user
gives; any shift of the curve; any smoothing. Pure numpy; ``routes`` adapts.
"""

from __future__ import annotations

import math
from collections import Counter
from typing import Any

import numpy as np

from quantized.calc.combine_scans import Options, plateau_of
from quantized.calc.footprint_beam import beam_fraction, reflected_footprint
from quantized.calc.refl_map_band import MapOptions
from quantized.calc.refl_map_bands import cut_strips
from quantized.calc.refl_map_checks import band_scale_check, build_checks
from quantized.calc.refl_map_prepare import Prepared, prepare_map
from quantized.calc.refl_map_resolution import (
    band_beam,
    gauss_profile,
    q_sigma,
    sigma_theta_deg,
    tophat_profile,
)
from quantized.calc.refl_map_ridge import Ridge
from quantized.calc.refl_map_strips import Strip
from quantized.datastruct import DataStruct
from quantized.io._refl_columns import refl_fit_role_metadata

__all__ = ["MapOptions", "extract_reflectivity"]




def _lam(opt: MapOptions, ds_lam: float | None) -> float:
    lam = opt.wavelength if opt.wavelength is not None else ds_lam
    if lam is None or not lam > 0:
        raise ValueError("the wavelength is not in the file; enter it (in angstrom)")
    return float(lam)


def _pick_resolution(
    opt: MapOptions, ridge: Ridge, pixel: float, half: float, md: dict[str, Any], notes: list[str]
) -> tuple[str, float | None, float | None]:
    """(source, sigma_theta deg, geometric slit estimate deg or None)."""
    step = pixel / 8.0  # model profiles are drawn finer than a channel
    geo: float | None = None
    ang = md.get("divergence_slit_angle_deg")
    if ang is not None and float(ang) > 0:
        x, p = tophat_profile(float(ang), pixel, step)
        geo = sigma_theta_deg(x, p, half, pixel)
    # The band the ridge was measured in gives its own spread; a narrower band keeps less of it.
    meas = _band(ridge, half, pixel)[0]
    if not math.isfinite(meas):
        meas = (
            ridge.sigma_theta
            if half >= ridge.half_width
            else sigma_theta_deg(ridge.profile_x, ridge.profile_p, half, pixel)
        )
    # A beam narrower than a channel cannot be measured: the channel is then the limit.
    if math.isfinite(meas):
        meas = max(meas, pixel / math.sqrt(12.0))
    want = opt.resolution
    if want == "none":
        return "none", None, geo
    if want in ("auto", "ridge") and math.isfinite(meas):
        return "ridge", meas, geo
    if want == "given" or (want == "auto" and opt.divergence_sigma is not None):
        if opt.divergence_sigma is None:
            raise ValueError("give the spread of the incident angle (1 sigma, in degrees)")
        x, p = gauss_profile(opt.divergence_sigma, pixel, step)
        return "given", sigma_theta_deg(x, p, half, pixel), geo
    if want in ("auto", "slits") and geo is not None:
        notes.append(
            "The resolution is the slit's geometric opening; the ridge could not be measured."
        )
        return "slits", geo, geo
    return "none", None, geo


def _band(
    ridge: Ridge, half: float, pixel: float, gap: float = math.inf, win: float = 0.0
) -> tuple[float, float, float]:
    """``(spread, mean, share)`` of the beam in the band; ``(nan, 0, 1)`` when no beam profile."""
    if ridge.beam is None:
        return float("nan"), 0.0, 1.0
    x, m, blur = ridge.beam
    spread, mean, share = band_beam(x, m, half, pixel, gap, win, blur)
    return spread, mean, share if share > 0.05 else 1.0


def _intensity_of(q: np.ndarray, r: np.ndarray, dr: np.ndarray) -> dict[str, Any]:
    """The level a curve in counts per second starts from: its plateau below the critical edge
    (the rule of Combine scans' "Normalise to 1"), else its highest point."""
    found = plateau_of({"x": q, "y": r, "err": dr}, Options(), [])
    level = float(found["value"]) if found else float(np.max(r, initial=0.0))
    # An estimate, unlike a fitted intensity a file states: the fit has to vary the scale.
    return {"intensity": level, "intensity_estimate": True} if level > 0 else {}


def extract_reflectivity(
    ds: DataStruct,
    opt: MapOptions | None = None,
    *,
    checks: bool = True,
    prepared: Prepared | None = None,
) -> tuple[DataStruct, dict[str, Any]]:
    """The reflectivity curve of a detector map and the record behind it.

    ``ValueError`` (one plain sentence) when the map is not a low-angle strip map, has no ridge,
    or lacks what an error needs. ``checks=False`` leaves ``details["checks"]`` None and skips
    the two extra passes over the map they need (for a live preview). ``prepared`` is
    ``prepare_map(ds, opt)`` kept from an earlier call with the same map and ``prepare_key``."""
    opt = opt or MapOptions()
    md = dict(ds.metadata)
    prepared = prepared or prepare_map(ds, opt)
    sset, direct, ridge = prepared.strips, prepared.direct, prepared.ridge
    lam = _lam(opt, sset.wavelength)
    strips = sset.strips
    warnings: list[str] = list(sset.notes)
    warnings += ridge.notes
    pixel = float(np.median([s.median_width for s in strips]))
    half = opt.band_half_width if opt.band_half_width is not None else ridge.half_width
    if not half > 0:
        raise ValueError("the band half width must be positive")
    gap = opt.gap if opt.gap is not None else 2.0 * pixel
    win = opt.window if opt.window is not None else max(2.0 * half, 8.0 * pixel)
    sl, _, om0, off0 = ridge.trend

    def centre(s: Strip) -> float:
        return (
            off0 + sl * (s.omega - om0)
            if opt.follow_trend and opt.ridge_offset is None
            else ridge.offset
        )

    def run(scale: float) -> list[dict[str, Any]]:
        offs = [centre(s) for s in strips]
        prof = (ridge.profile_x, ridge.profile_p)
        out = cut_strips(strips, offs, half * scale, gap, win, opt, direct, prof)
        share = _band(ridge, half * scale, pixel, gap, win)[2]
        for r in out:  # R is the reflectivity of the whole beam, not of the part the band holds
            if r["reason"] is None:
                r["net"], r["err"] = r["net"] / share, r["err"] / share
        return out

    recs = run(1.0)
    used = [(s, r) for s, r in zip(strips, recs, strict=True) if r["reason"] is None]
    if len(used) < 3:
        common = Counter(r["reason"] for r in recs if r["reason"]).most_common(1)
        channels = ", ".join(str(j + 1) for j, _ in sset.bad_channels)
        raise ValueError(
            "fewer than three sample angles could be used"
            + (f": at most of them {common[0][0]}" if common else "")
            + (f" (dead or hot channels {channels})" if channels else "")
        )
    applied = (
        opt.theta_offset
        if opt.theta_offset is not None
        else (ridge.theta_offset if opt.use_estimated_offset else 0.0)
    )
    src, sig_t, geo = _pick_resolution(opt, ridge, pixel, half, md, warnings)
    # A band that does not hold the whole beam evenly holds rays at another mean angle.
    tilt = _band(ridge, half, pixel)[1]
    theta = np.array([s.omega + applied + tilt for s, _ in used])
    keep = theta > 0
    if not keep.all():
        for (_, r), k in zip(used, keep, strict=True):
            if not k:
                r["reason"] = "the grazing angle is not positive"
        used = [u for u, k in zip(used, keep, strict=True) if k]
        theta = theta[keep]
    q = 4.0 * math.pi * np.sin(np.radians(theta)) / lam
    net = np.array([r["net"] for _, r in used])
    err = np.array([r["err"] for _, r in used])
    fp, fp_unc = np.ones(theta.size), np.zeros(theta.size)
    if opt.footprint:
        if opt.beam_width <= 0 or opt.sample_length <= 0:
            raise ValueError("the footprint correction needs a beam width and a sample length")
        fp = beam_fraction(
            theta, beam_width=opt.beam_width, sample_length=opt.sample_length, profile=opt.profile
        )
    if opt.footprint and sig_t is not None:
        # The footprint factor changes across the beam's angular spread; correcting with its value
        # at the mean angle is then approximate. Flag every point where it moves by more than 1 %.
        spread = np.asarray(
            beam_fraction(
                theta + sig_t,
                beam_width=opt.beam_width,
                sample_length=opt.sample_length,
                profile=opt.profile,
            )
        ) - np.asarray(
            beam_fraction(
                np.maximum(theta - sig_t, 1e-6),
                beam_width=opt.beam_width,
                sample_length=opt.sample_length,
                profile=opt.profile,
            )
        )
        for (_, r), sp, f_ in zip(used, spread, fp, strict=True):
            if abs(float(sp)) / (2.0 * float(f_)) > 0.01:
                r["flags"].append("footprint_varies")
    if opt.footprint and sig_t is not None:
        fp, fp_unc = reflected_footprint(
            theta,
            net,
            sig_t,
            beam_width=opt.beam_width,
            sample_length=opt.sample_length,
            profile=opt.profile,
        )
    r_val = net / fp
    r_err = np.hypot(err / fp, r_val * fp_unc)
    normalized = opt.incident_rate is not None
    if normalized:
        i0 = float(opt.incident_rate or 0.0)
        if not i0 > 0:
            raise ValueError("the incident rate must be positive")
        r_err = r_err / i0
        r_val = r_val / i0
    # The incident rate's error moves every point together: it is a scale error, reported once and
    # NOT part of dR (a fit would treat it as independent point noise).
    scale_err = opt.incident_rate_err / opt.incident_rate if opt.incident_rate else 0.0
    if scale_err > 0:
        warnings.append(
            f"The direct-beam rate is uncertain by {scale_err * 100:.2g} %: that scales the whole "
            "curve and is not in dR."
        )
    extra = np.array([r.get("omega_var", 0.0) for _, r in used])
    dq = (
        q_sigma(theta, np.sqrt(sig_t**2 + extra), lam)
        if sig_t is not None
        else np.full(theta.size, np.nan)
    )
    for (_, r), t_, qq, fr in zip(used, theta, q, fp, strict=True):
        r.update(theta=float(t_), q=float(qq), footprint=float(fr), included=True)
    n_neg = int(np.sum(net < 0))
    if n_neg:
        warnings.append(f"{n_neg} points have a negative net rate; they are kept with their error.")
    n_flag = sum(1 for _, r in used if "background_not_smooth" in r["flags"])
    if n_flag:
        warnings.append(
            f"{n_flag} angles have a background that is not smooth beside the ridge; their "
            "errors are scaled up."
        )
    n_one = sum(1 for _, r in used if "one_sided" in r["flags"])
    if n_one:
        warnings.append(
            f"{n_one} angles have a background window on one side only; its slope is unknown."
        )
    n_ex = len(strips) - len(used)
    if n_ex:
        warnings.append(f"{n_ex} sample angles were left out; each has its reason in the details.")
    peak = max((r.get("max_rate", 0.0) for r in recs), default=0.0)
    if opt.dead_time is None and peak * 1e-6 > 0.05:
        warnings.append(
            f"The strongest channel counts {peak:.3g} per second: a dead time of one microsecond "
            "would already lose 5 % there. No dead-time correction was made; give the dead "
            "time to correct."
        )
    n_fp = sum(1 for _, r in used if "footprint_varies" in r["flags"])
    if n_fp:
        warnings.append(
            f"{n_fp} points are below the angle where the beam is fully on the sample: the "
            "footprint "
            "factor changes across the beam, so the correction is approximate there. Fit "
            "above them."
        )
    if sig_t is None:
        warnings.append("The Q resolution is unknown for this map; the dQ column is empty.")
    if not normalized:
        warnings.append(
            "R is in counts per second: no direct-beam rate was given, so it is not scaled to 1."
        )
    if opt.footprint is False:
        warnings.append("No footprint correction was made.")
    report: dict[str, Any] | None = None
    if checks:
        by_scale = {1.0: recs, 0.7: run(0.7), 1.5: run(1.5)}
        report = build_checks(
            ridge,
            recs,
            half=half,
            pixel=pixel,
            band_scale=band_scale_check(by_scale),
            resolution_range=ridge.sigma_theta_range,
            resolution_source=src,
            sigma_theta=sig_t,
            n_angles=len(strips),
            bad_channels=sset.bad_channels,
            unsure_channels=sset.unsure_channels,
            layout=sset.kind,
            direct=None
            if direct is None
            else {"two_theta_deg": direct.two_theta, "half_width_deg": float(direct.half_width)},
            intensity_tag=str(md.get("intensity_tag") or ""),
            dead_time=opt.dead_time,
            follow_trend=opt.follow_trend,
            max_rate=peak,
        )
        if report["verdict"] != "ok":
            bad = [c["title"] for c in report["checks"] if c["status"] != "ok"]
            warnings.append("Check before using the curve: " + "; ".join(bad) + ".")
    labels = ["R", "dR", "dQ", "Theta"]
    units = ["" if normalized else "cps", "" if normalized else "cps", "Å⁻¹", "deg"]
    values = np.column_stack([r_val, r_err, dq, theta])
    meta: dict[str, Any] = {
        "source": md.get("source"),
        "parser_name": "refl_map",
        "x_column_name": "Q",
        "x_column_unit": "Å⁻¹",
        "wavelength_a": lam,
        "dq_kind": "sigma",
        "scan_kind": "reflectivity",
        "normalized": normalized,
        "offset_applied_deg": applied,
        "scale_rel_err": scale_err,
        # Declared, so the plot draws the bars and a fit weighs by dR without guessing.
        "error_roles": [
            {"channel": 1, "target": 0, "axis": "y", "side": "both"},
            {"channel": 2, "target": -1, "axis": "x", "side": "both"},
        ],
        **refl_fit_role_metadata(labels),
    }
    if opt.theta_offset is None and opt.use_estimated_offset and ridge.theta_offset_err > 0:
        # One shift shared by every point, so it is not in dR: a fit starts with it free.
        meta["theta_offset_uncertainty_deg"] = ridge.theta_offset_err
    if opt.footprint:
        meta["footprint_corrected"] = True  # Combine scans must not correct it again
    if not normalized:
        # The reflectometry workspace starts a fit's scale from a file's stated intensity.
        meta.update(_intensity_of(q, r_val, r_err))
    out = DataStruct.create(q, values, labels=labels, units=units, metadata=meta)
    details: dict[str, Any] = {
        "ridge": {
            "offset_deg": ridge.offset,
            "offset_err_deg": ridge.offset_err,
            "theta_offset_deg": ridge.theta_offset,
            "theta_offset_err_deg": ridge.theta_offset_err,
            "half_width_deg": ridge.half_width,
            "n_angles": ridge.n_used,
            "scatter_chi2": ridge.scatter,
            "scatter_deg": ridge.scatter_deg,
            "applied_theta_offset_deg": applied,
        },
        "band": {"half_width_deg": half, "gap_deg": gap, "window_deg": win, "channel_deg": pixel},
        "resolution": {
            "source": src,
            "sigma_theta_deg": sig_t,
            "ridge_sigma_theta_range_deg": list(ridge.sigma_theta_range),
            "slit_sigma_theta_deg": geo,
            "wavelength_spread_included": False,
        },
        "direct_beam": None
        if direct is None
        else {"two_theta_deg": direct.two_theta, "half_width_deg": direct.half_width},
        "angles": [
            {k: v for k, v in r.items() if k not in ("reason",)}
            | {"included": r["reason"] is None, "reason": r["reason"]}
            for r in recs
        ],
        "warnings": warnings,
        "checks": report,
        "normalized": normalized,
        "scale_rel_err": scale_err,
        "n_points": int(theta.size),
    }
    for a in details["angles"]:
        a["two_theta_ridge"] = 2.0 * a["omega"] + ridge.offset
    return out, details
