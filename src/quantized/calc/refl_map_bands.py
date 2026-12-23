"""``cut_strip`` for every sample angle at once, so a band can be dragged.

``refl_map_band.cut_strip`` is the definition. This computes the same record with
2-D arrays (angle x channel) for the REGULAR angle: the band inside the strip and
free of bad channels and the direct beam, a usable background window on both
sides. Every other angle goes through ``cut_strip`` itself, so no special case is
written twice. ``tests/test_refl_map_fast.py`` holds the two to each other. Pure numpy.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.refl_map_band import MIN_SIDE, MapOptions, cut_strip
from quantized.calc.refl_map_ridge import DirectBeam
from quantized.calc.refl_map_strips import F, Strip

__all__ = ["cut_strips"]

B = np.ndarray


def _sum(v: F, m: B) -> F:
    return np.asarray(np.sum(np.where(m, v, 0.0), axis=1))


def _max(v: F, m: B) -> F:
    return np.asarray(np.max(np.where(m, v, -np.inf), axis=1))


def _min(v: F, m: B) -> F:
    return np.asarray(np.min(np.where(m, v, np.inf), axis=1))


def _solve(a1: F, a2: F, n: F, wt: F) -> tuple[F, F, F, F, F, F]:
    """The 2x2 normal equations of every angle: matrix (m11, m12, m22), determinant, solution."""
    m11, m12, m22 = (np.sum(a1 * a1 * wt, 1), np.sum(a1 * a2 * wt, 1), np.sum(a2 * a2 * wt, 1))
    r1, r2 = np.sum(a1 * wt * n, 1), np.sum(a2 * wt * n, 1)
    det = m11 * m22 - m12 * m12
    safe = np.where(det != 0, det, 1.0)
    return m11, m12, m22, det, (m22 * r1 - m12 * r2) / safe, (m11 * r2 - m12 * r1) / safe


def _lines(n: F, expo: F, w: F, x: F, use: B, start: F) -> tuple[F, F, B]:
    """The Pearson-weighted straight-line density of every angle; the last array is False where
    the equations are singular."""
    a1 = np.where(use, w * expo, 0.0)
    a2 = np.where(use, a1 * x, 0.0)
    b0, b1 = start.copy(), np.zeros(start.size)
    live = np.arange(start.size)
    fine = np.ones(start.size, bool)
    for _ in range(12):
        if not live.size:
            break
        u1, u2 = a1[live], a2[live]
        mu = np.maximum(u1 * b0[live, None] + u2 * b1[live, None], 0.0)
        *_, det, n0, n1 = _solve(u1, u2, n[live], 1.0 / np.maximum(mu, 0.5))
        ok = (det != 0) & np.isfinite(n0) & np.isfinite(n1)
        fine[live[~ok]] = False
        close = (np.abs(n0 - b0[live]) <= 1e-12 + 1e-9 * np.abs(b0[live])) & (
            np.abs(n1 - b1[live]) <= 1e-12 + 1e-9 * np.abs(b1[live])
        )
        b0[live], b1[live] = n0, n1
        live = live[ok & ~close]
    return b0, b1, fine


def cut_strips(
    strips: list[Strip],
    offs: list[float],
    half: float,
    gap: float,
    win: float,
    opt: MapOptions,
    direct: DirectBeam | None,
    prof: tuple[np.ndarray, np.ndarray] | None = None,
) -> list[dict[str, Any]]:
    """``[cut_strip(s, off, ...) for s, off in zip(strips, offs)]``."""
    rows, width = len(strips), max(s.counts.size for s in strips)
    valid = np.zeros((rows, width), bool)
    d, w, two = np.zeros((rows, width)), np.zeros((rows, width)), np.zeros((rows, width))
    counts, atten, om = np.zeros((rows, width)), np.ones((rows, width)), np.zeros((rows, width))
    time = np.array([s.time for s in strips])[:, None]
    medw = np.array([s.median_width for s in strips])
    for i, (s, off) in enumerate(zip(strips, offs, strict=True)):
        k = s.counts.size
        valid[i, :k] = True
        d[i, :k], w[i, :k], two[i, :k] = s.delta - off, s.width, s.two_theta
        counts[i, :k], atten[i, :k] = s.counts, s.atten
        if s.omega_pt is not None:
            om[i, :k] = s.omega_pt
    dm = np.zeros_like(valid)
    if direct is not None:
        dm = valid & (np.abs(two - direct.two_theta) <= direct.half_width)
    ok = valid & np.isfinite(counts) & ~dm
    band = valid & (np.abs(d) <= half)
    left = ok & (d < -half - gap) & (d >= -half - gap - win)
    right = ok & (d > half + gap) & (d <= half + gap + win)
    last = valid.sum(axis=1) - 1
    at = np.arange(rows)
    edge = 0.5 * medw
    inside = (d[:, 0] - 0.5 * w[:, 0] <= -half + edge) & (
        d[at, last] + 0.5 * w[at, last] >= half - edge
    )
    raw = np.where(ok, counts, 0.0) / time
    dead = opt.dead_time if opt.dead_time is not None else 0.0
    xmax = np.max(raw * dead, axis=1)
    regular = (
        band.any(axis=1)
        & inside
        & ~(band & ~ok).any(axis=1)
        & (left.sum(axis=1) >= MIN_SIDE)
        & (right.sum(axis=1) >= MIN_SIDE)
        & (xmax < 0.5)
    )
    out: list[dict[str, Any] | None] = [None] * rows
    r = np.nonzero(regular)[0]
    if r.size:
        d, w, two, om = d[r], w[r], two[r], om[r]
        time, atten, ok, band, left, right = time[r], atten[r], ok[r], band[r], left[r], right[r]
        n = np.where(ok, counts[r], 0.0)
        raw, xmax = raw[r], xmax[r]
        max_rate = _max(raw, ok)
        g = 1.0 / (1.0 - raw * dead)
        sc = atten / time
        expo = time / (atten * g)
        sig = _sum(sc * g * n, band)
        nb = _sum(n, band)
        var_s = _sum((sc * g**2) ** 2 * n, band)
        var_s = np.where(nb == 0.0, _max(sc, band) ** 2, var_s)
        use = left | right
        n_use = use.sum(axis=1)
        phi = _sum(g**4, use) / n_use
        d_exp, tot = _sum(w * expo, use), _sum(n, use)
        dens = tot / d_exp
        wb, wxb = _sum(w, band), _sum(w * d, band)
        mu = dens[:, None] * w * expo
        chi2 = _sum((n - mu) ** 2 / np.maximum(mu, 1.0), use)
        total, var = dens * wb, np.maximum(tot, 1.0) * phi / d_exp**2 * wb**2
        density, slope = dens.copy(), np.zeros(r.size)
        nu = n_use - 1
        is_line = np.zeros(r.size, bool)
        singular = np.zeros(r.size, bool)
        if opt.background == "line":
            b0, b1, fine = _lines(n, expo, w, d, use, dens)
            singular = ~fine
            # a negative density somewhere: the line is not a possible background
            negative = ((use | band) & (b0[:, None] + b1[:, None] * d < 0)).any(axis=1)
            is_line = fine & ~negative & (n_use >= 6)
            a1 = np.where(use, w * expo, 0.0)
            a2 = a1 * d
            mu = np.maximum(a1 * b0[:, None] + a2 * b1[:, None], 0.0)
            m11, m12, m22, det, *_ = _solve(a1, a2, n, 1.0 / np.maximum(mu, 0.5))
            det = np.where(det != 0, det, 1.0)
            c11, c12, c22 = m22 / det * phi, -m12 / det * phi, m11 / det * phi
            line_var = wb * (c11 * wb + c12 * wxb) + wxb * (c12 * wb + c22 * wxb)
            line_chi2 = _sum((n - mu) ** 2 / np.maximum(mu, 1.0), use)
            total = np.where(is_line, wb * b0 + wxb * b1, total)
            var = np.where(is_line, line_var, var)
            chi2 = np.where(is_line, line_chi2, chi2)
            density, slope = np.where(is_line, b0, density), np.where(is_line, b1, slope)
            nu = np.where(is_line, n_use - 2, nu)
        red = chi2 / np.maximum(nu, 1)
        rough = (nu >= 3) & (tot >= 30.0) & (red > 1.0 + 3.0 * np.sqrt(2.0 / np.maximum(nu, 1)))
        err_scale = np.where(rough, np.sqrt(red), 1.0)
        var = np.where(rough, var * red, var)
        gm = ok & (np.abs(d) > half) & (np.abs(d) <= half + gap)
        g_n, g_exp = _sum(n, gm), _sum(w * expo, gm)
        g_exp_safe = np.where(g_exp > 0, g_exp, 1.0)
        tail = gm.any(axis=1) & (
            g_n / g_exp_safe - density
            > 4.0
            * np.hypot(
                np.sqrt(np.maximum(g_n, 1.0)) / g_exp_safe,
                np.sqrt(var) / np.maximum(wb, 1e-9),
            )
        )
        net = sig - total
        err = np.sqrt(var_s + var)
        side = []
        for m in (left, right):
            den, s_n = _sum(w * expo, m), _sum(n, m)
            side.append((s_n / den, np.sqrt(np.maximum(s_n, 1.0)) / den))
        side_z = (side[0][0] - side[1][0]) / np.hypot(side[0][1], side[1][1])
        # the median of the net counts across the band's channel edges
        pos = np.where(band, np.maximum(sc * g * n - density[:, None] * w, 0.0), 0.0)
        cum = np.cumsum(pos, axis=1)
        half_tot = 0.5 * cum[:, -1] * (1.0 + 1e-12)  # the tie-break of ``cut_strip``
        k = np.argmax(cum > half_tot[:, None], axis=1)
        row = np.arange(r.size)
        below = cum[row, k] - pos[row, k]
        lo = d[row, k] - 0.5 * w[row, k]
        nxt = np.minimum(k + 1, width - 1)
        more = (k + 1 < width) & band[row, nxt]
        hi = np.where(more, d[row, nxt] - 0.5 * w[row, nxt], d[row, k] + 0.5 * w[row, k])
        rel = lo + (half_tot - below) / np.where(pos[row, k] > 0, pos[row, k], 1.0) * (hi - lo)
        n_band = band.sum(axis=1)
        om_mean = _sum(om, band) / n_band
        om_var = _sum((om - om_mean[:, None]) ** 2, band) / n_band
        columns = {
            "max_rate": max_rate,
            "density_left": side[0][0],
            "density_right": side[1][0],
            "side_z": side_z,
            "signal": sig,
            "background": total,
            "net": net,
            "err": err,
            "snr": np.where(err > 0, net / np.where(err > 0, err, 1.0), np.nan),
            "counts_band": nb,
            "bg_chi2": chi2,
            "bg_error_scale": err_scale,
            "band_lo": _min(two, band),
            "band_hi": _max(two, band),
            "density": density,
            "slope": slope,
            "l_lo": _min(two, left),
            "l_hi": _max(two, left),
            "r_lo": _min(two, right),
            "r_hi": _max(two, right),
            "rel": rel,
            "om_var": om_var,
            "xmax": xmax,
            "total_pos": cum[:, -1],
        }
        cols = {key: v.tolist() for key, v in columns.items()}
        ints = {
            "n_band": n_band.tolist(),
            "n_left": left.sum(axis=1).tolist(),
            "n_right": right.sum(axis=1).tolist(),
            "bg_nu": np.asarray(nu).tolist(),
        }
        for j, i in enumerate(r.tolist()):
            if singular[j]:
                continue
            s = strips[i]
            flags = []
            if opt.dead_time is not None and cols["xmax"][j] >= 0.1:
                flags.append("dead_time_large")
            if rough[j]:
                flags.append("background_not_smooth")
            if tail[j]:
                flags.append("tail_in_gap")
            rec: dict[str, Any] = {
                "row": s.row,
                "omega": s.omega,
                "flags": flags,
                "reason": None,
                "centre": offs[i],
            }
            for key in ("max_rate", "density_left", "density_right", "side_z"):
                rec[key] = cols[key][j]
            if cols["total_pos"][j] > 0:
                rec["centre_rel"] = cols["rel"][j]
            if s.omega_pt is not None:
                rec["omega_var"] = cols["om_var"][j]
            for key in ("signal", "background", "net", "err", "snr"):
                rec[key] = cols[key][j]
            rec["n_band"], rec["n_left"] = ints["n_band"][j], ints["n_left"][j]
            rec["n_right"] = ints["n_right"][j]
            rec["counts_band"] = cols["counts_band"][j]
            rec["model"] = "line" if is_line[j] else "mean"
            rec["bg_chi2"], rec["bg_nu"] = cols["bg_chi2"][j], ints["bg_nu"][j]
            for key in ("bg_error_scale", "band_lo", "band_hi", "density", "slope"):
                rec[key] = cols[key][j]
            rec["left"] = [cols["l_lo"][j], cols["l_hi"][j]]
            rec["right"] = [cols["r_lo"][j], cols["r_hi"][j]]
            out[i] = rec
    return [
        rec if rec is not None else cut_strip(s, off, half, gap, win, opt, direct, prof)
        for rec, s, off in zip(out, strips, offs, strict=True)
    ]
