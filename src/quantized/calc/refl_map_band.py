"""One sample angle of a detector map: cut the band around the ridge, take the background from the
windows beside it and propagate the counting errors. ``MapOptions`` (what the user may set) lives
here too. Pure numpy.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np

from quantized.calc.footprint_beam import Profile
from quantized.calc.refl_map_background import Background, estimate_background
from quantized.calc.refl_map_ridge import DirectBeam
from quantized.calc.refl_map_strips import Strip

__all__ = ["MIN_SIDE", "MapOptions", "cut_strip"]

#: Fewest channels a background window may hold.
MIN_SIDE = 4

Resolution = Literal["auto", "ridge", "slits", "given", "none"]


@dataclass
class MapOptions:
    wavelength: float | None = None  # A; the file's K-alpha 1 when None
    background: Literal["line", "mean"] = "line"
    band_half_width: float | None = None  # deg of 2theta; None = holds 99 % of the ridge
    gap: float | None = None  # deg between band and window; None = two channels
    window: float | None = None  # deg width of each window; None = twice the band
    ridge_offset: float | None = None  # deg; None = estimated from the map
    max_offset: float = 0.3  # deg: how far from 2 x omega the ridge may be looked for
    theta_offset: float | None = None  # deg, applied to every sample angle
    use_estimated_offset: bool = False
    dead_time: float | None = None  # s per count and channel; None = no correction
    incident_rate: float | None = None  # cps of the direct beam
    incident_rate_err: float = 0.0
    footprint: bool = False
    beam_width: float = 0.0
    sample_length: float = 0.0
    profile: Profile = "tophat"
    resolution: Resolution = "auto"
    divergence_sigma: float | None = None  # deg, 1 sigma spread of the incident angle
    direct_beam: bool = True  # look for and mask a direct beam / spill spike
    follow_trend: bool = False  # centre the band on the ridge's straight-line drift with the angle


def _band_window(
    s: Strip, off: float, half: float, gap: float, win: float
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    d = s.delta - off
    band = np.abs(d) <= half
    left = (d < -half - gap) & (d >= -half - gap - win)
    right = (d > half + gap) & (d <= half + gap + win)
    gap_m = (np.abs(d) > half) & (np.abs(d) <= half + gap)
    return band, left, right, gap_m


def cut_strip(
    s: Strip,
    off: float,
    half: float,
    gap: float,
    win: float,
    opt: MapOptions,
    direct: DirectBeam | None,
    prof: tuple[np.ndarray, np.ndarray] | None = None,
) -> dict[str, Any]:
    """Everything for one angle; ``reason`` is set (and no numbers) when it cannot be used."""
    rec: dict[str, Any] = {"row": s.row, "omega": s.omega, "flags": [], "reason": None}
    rec["centre"] = off  # deg of 2theta - 2 omega the band is centred on (moves with follow_trend)
    band, left, right, gapm = _band_window(s, off, half, gap, win)
    dm = direct.masks(s) if direct is not None else np.zeros(s.counts.size, bool)
    ok = np.isfinite(s.counts) & ~dm
    d = s.delta - off
    if int(band.sum()) < 1:
        rec["reason"] = "no channel lies in the band"
        return rec
    edge = 0.5 * s.median_width
    if d[0] - 0.5 * s.width[0] > -half + edge or d[-1] + 0.5 * s.width[-1] < half - edge:
        rec["reason"] = "the ridge is at the edge of the strip"
        return rec
    if (dm & band).any():
        rec["reason"] = "the direct beam is in the band"
        return rec
    # A dead or hot channel in the band is not guessed from its neighbours: the share of the ridge
    # it should hold comes from the pooled ridge profile, and the band is scaled up by
    # 1 / (1 - share).
    bo = band & ok
    miss = band & ~ok
    share = 0.0
    if miss.any():
        if prof is None:
            rec["reason"] = "a channel in the band has no data"
            return rec
        cdf = np.concatenate([[0.0], np.cumsum(prof[1])])
        cdf = cdf / cdf[-1]
        xe = np.concatenate(
            [
                prof[0] - 0.5 * float(prof[0][1] - prof[0][0]),
                [prof[0][-1] + 0.5 * float(prof[0][1] - prof[0][0])],
            ]
        )
        lo_e, hi_e = d[miss] - 0.5 * s.width[miss], d[miss] + 0.5 * s.width[miss]
        share = float(np.sum(np.interp(hi_e, xe, cdf) - np.interp(lo_e, xe, cdf)))
        if share > 0.35:
            rec["reason"] = "too much of the ridge has no data"
            return rec
        rec["flags"].append("channel_filled")
        rec["missing_share"] = share
    scale = 1.0 / (1.0 - share)
    raw_rate = s.counts / s.time
    rec["max_rate"] = float(np.nanmax(raw_rate[ok]))
    g = np.ones(s.counts.size)
    if opt.dead_time is not None:
        x = np.where(ok, raw_rate * opt.dead_time, 0.0)
        if float(np.max(x)) >= 0.5:
            rec["reason"] = "the count rate is too high for a dead-time correction"
            return rec
        g = 1.0 / (1.0 - x)
        if float(np.max(x)) >= 0.1:
            rec["flags"].append("dead_time_large")
    phi = g**4
    sc = s.atten / s.time  # rate per detected count
    nb = s.counts[bo]
    sig = float(np.sum(sc[bo] * g[bo] * nb))
    var_s = float(np.sum((sc[bo] * g[bo] ** 2) ** 2 * nb))
    if float(np.sum(nb)) == 0.0:
        var_s = float(np.max(sc[bo]) ** 2)  # one detected count
    sides = [m & ok for m in (left, right)]
    sides = [m if int(m.sum()) >= MIN_SIDE else np.zeros_like(m) for m in sides]
    use = sides[0] | sides[1]
    if not use.any():
        rec["reason"] = "there is no background window beside the ridge"
        return rec
    model = opt.background
    if not (sides[0].any() and sides[1].any()):
        rec["flags"].append("one_sided")
        model = "mean"
    expo = s.time / (s.atten * g)
    bg: Background = estimate_background(
        s.counts[use],
        expo[use],
        s.width[use],
        d[use],
        d[bo],
        s.width[bo],
        model=model,
        phi=float(np.mean(phi[use])),
    )
    if not bg.smooth:
        rec["flags"].append("background_not_smooth")
    if gapm.any() and (gapm & ok).sum() >= 1:
        gm = gapm & ok
        e_gap = float(np.sum(s.counts[gm])) / float(np.sum(s.width[gm] * expo[gm]))
        sd = math.sqrt(max(float(np.sum(s.counts[gm])), 1.0)) / float(
            np.sum(s.width[gm] * expo[gm])
        )
        if e_gap - bg.density > 4.0 * math.hypot(
            sd, math.sqrt(bg.var) / max(float(np.sum(s.width[band])), 1e-9)
        ):
            rec["flags"].append("tail_in_gap")
    net = (sig - bg.total) * scale
    err = math.sqrt(var_s + bg.var) * scale
    if (
        share > 0.0
    ):  # the share a missing channel should hold is known to about a tenth, plus a percent
        err = math.hypot(err, net * (0.1 * share + 0.01) * scale)
    if sides[0].any() and sides[1].any():
        dens = []
        for m in sides:
            den = float(np.sum(s.width[m] * expo[m]))
            dens.append(
                (
                    float(np.sum(s.counts[m])) / den,
                    math.sqrt(max(float(np.sum(s.counts[m])), 1.0)) / den,
                )
            )
        rec["density_left"], rec["density_right"] = dens[0][0], dens[1][0]
        rec["side_z"] = (dens[0][0] - dens[1][0]) / math.hypot(dens[0][1], dens[1][1])
    pos = np.maximum(
        sc[band] * g[band] * np.nan_to_num(s.counts[band]) - bg.density * s.width[band], 0.0
    )
    if float(np.sum(pos)) > 0:
        cum = np.cumsum(pos)
        edges = np.concatenate(
            [d[band] - 0.5 * s.width[band], [d[band][-1] + 0.5 * s.width[band][-1]]]
        )
        # The nudge settles an exact tie (equal counts either side of empty channels), which
        # rounding would otherwise decide.
        half_tot = 0.5 * cum[-1] * (1.0 + 1e-12)
        rec["centre_rel"] = float(np.interp(half_tot, np.concatenate([[0.0], cum]), edges))
    if (
        s.omega_pt is not None
    ):  # a coupled map: the points of one angle were measured at slightly different omega
        rec["omega_var"] = float(np.var(s.omega_pt[band]))
    rec.update(
        signal=sig * scale,
        background=bg.total * scale,
        net=net,
        err=err,
        snr=net / err if err > 0 else float("nan"),
        n_band=int(band.sum()),
        n_left=int(sides[0].sum()),
        n_right=int(sides[1].sum()),
        counts_band=float(np.sum(nb)),
        model=bg.model,
        bg_chi2=bg.chi2,
        bg_nu=bg.nu,
        bg_error_scale=bg.scale,
        band_lo=float(np.min(s.two_theta[band])),
        band_hi=float(np.max(s.two_theta[band])),
        density=bg.density,
        slope=bg.slope,
    )
    for name, m in (("left", sides[0]), ("right", sides[1])):
        rec[name] = (
            [float(np.min(s.two_theta[m])), float(np.max(s.two_theta[m]))] if m.any() else None
        )
    return rec
