"""Find the specular ridge in a stack of detector strips.

The ridge is where 2theta - 2 omega = ``offset`` (``delta`` below). The offset
is estimated from the data, with its uncertainty, and REPORTED: nothing here
moves a curve. For an ideal detector zero the offset is twice the sample
angle offset; a detector zero error adds to it, and the data cannot tell the
two apart.

Steps: a coarse peak per strip, the median of the bright ones, the pooled
ridge profile around it (which gives the band that holds the ridge and, later,
the angular spread of the beam), then a centroid per bright strip and the
weighted median of those with a robust error. The direct beam (a spike at a
fixed 2theta, not at 2 omega) is found first and masked everywhere.
Pure numpy.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace

import numpy as np

from quantized.calc.refl_map_offset import exit_angle_offset
from quantized.calc.refl_map_strips import F, Strip

__all__ = ["DirectBeam", "Ridge", "find_direct_beam", "find_ridge", "weighted_median"]


@dataclass
class DirectBeam:
    two_theta: float  # deg, absolute
    half_width: float  # deg

    def masks(self, s: Strip) -> np.ndarray:
        return np.asarray(np.abs(s.two_theta - self.two_theta) <= self.half_width, dtype=bool)


@dataclass
class Ridge:
    offset: float  # deg of 2theta (delta of the ridge centre)
    offset_err: float
    half_width: float  # deg: the band holding the pooled ridge profile
    profile_x: F  # deg from the ridge centre
    profile_p: F  # normalised pooled ridge profile (area 1)
    n_used: int
    scatter: float  # reduced chi-squared of the per-strip centres about the offset
    scatter_deg: float  # robust spread (MAD) of the per-strip centres, deg
    sigma_theta: float = float("nan")  # deg: spread of the incidence angle inside the band
    sigma_theta_range: tuple[float, float] = (float("nan"), float("nan"))  # 16 / 84 % over strips
    trend: tuple[float, float, float, float] = (
        0.0,
        0.0,
        0.0,
        0.0,
    )  # offset(omega): slope, its error, omega0, offset at omega0
    sigma_trend: tuple[float, float] = (
        0.0,
        0.0,
    )  # relative change of the ridge width per deg of omega, error
    omega_range: tuple[float, float] = (0.0, 0.0)  # angles the ridge was measured at
    centres: list[tuple[int, float, float]] = field(default_factory=list)  # (row, delta, err)
    notes: list[str] = field(default_factory=list)
    #: ``(position about offset, share, interpolation variance)``: the beam at fixed exit angle.
    beam: tuple[F, F, float] | None = None
    spread: float = 0.0  # deg of 2theta: the offset differs between ranges of exit angle, over noise

    @property
    def theta_offset(self) -> float:
        """The sample-angle offset implied if the detector zero is right (deg)."""
        return self.offset / 2.0

    @property
    def theta_offset_err(self) -> float:
        return self.offset_err / 2.0


def weighted_median(v: F, w: F) -> float:
    o = np.argsort(v)
    cw = np.cumsum(w[o])
    return float(v[o][int(np.searchsorted(cw, 0.5 * cw[-1]))])


def _rate_density(s: Strip) -> F:
    return np.asarray(s.counts * s.atten / s.time / s.width, dtype=float)


def _line(x: F, y: F) -> tuple[float, float, float, float]:
    """Robust straight line: slope, its error, x0, y at x0 (one 3-sigma clip pass)."""
    keep = np.ones(x.size, bool)
    for _ in range(2):
        x0 = float(np.mean(x[keep]))
        sl, ic = np.polyfit(x[keep] - x0, y[keep], 1)
        res = y - (ic + sl * (x - x0))
        mad = 1.4826 * float(np.median(np.abs(res[keep] - np.median(res[keep]))))
        keep = np.abs(res) <= 3.0 * max(mad, 1e-12)
        if keep.sum() < 4:
            keep = np.ones(x.size, bool)
            break
    x0 = float(np.mean(x[keep]))
    sl, ic = np.polyfit(x[keep] - x0, y[keep], 1)
    res = y[keep] - (ic + sl * (x[keep] - x0))
    sxx = float(np.sum((x[keep] - x0) ** 2))
    se = float(np.std(res) / np.sqrt(sxx)) if sxx > 0 else float("inf")
    return float(sl), se, x0, float(ic)


def _trends(
    om: F, centres: F, sig: F
) -> tuple[tuple[float, float, float, float], tuple[float, float]]:
    """How the ridge centre and its width change with the sample angle."""
    t = _line(om, centres)
    good = sig > 0
    if good.sum() >= 6:
        sl, se, _, ic = _line(om[good], sig[good])
        rel = (sl / ic, se / ic) if ic > 0 else (0.0, 0.0)
    else:
        rel = (0.0, 0.0)
    return t, rel


def _beam_variance(var: F, counts: F) -> float:
    """The beam's variance from the per-angle ones.

    A curved curve changes one angle's ridge variance by sigma^4 d2(ln R)/d(theta)2: wider at
    a fringe minimum, narrower at a maximum. That averages out over the angles in the MEAN; the
    median of the skewed values reads about 5 % low in sigma. Only well-counted angles enter, and
    wild values (a hundred-fold dip, a spike) are left out."""
    mid = float(np.median(var))
    good = (counts >= 1000.0) & (var > -mid) & (var < 5.0 * mid)
    return float(np.mean(var[good])) if good.sum() >= 5 else mid


def find_direct_beam(strips: list[Strip], *, max_search: float = 0.5) -> DirectBeam | None:
    """A spike at a fixed 2theta near 0 in strips whose ridge is elsewhere (beam spill).

    Pools the count rate of the strips that reach 2theta = 0 but whose ridge is more than
    ``max_search`` away; accepts a peak 8 standard errors above its floor."""
    sel = [
        s
        for s in strips
        if s.two_theta[0] < -0.1 and s.two_theta[-1] > 0.1 and 2 * s.omega > 1.5 * max_search
    ] or [
        s
        for s in strips
        if s.two_theta[0] <= 0.0 <= s.two_theta[-1] and 2 * s.omega > 1.5 * max_search
    ]
    if len(sel) < 2:
        return None
    step = float(np.median([np.median(np.diff(s.two_theta)) for s in sel]))
    if not step > 0:
        return None
    lo, hi = -max_search, max_search
    edges = np.arange(lo, hi + step, step)
    num = np.zeros(edges.size - 1)
    den = np.zeros(edges.size - 1)
    for s in sel:
        ok = np.isfinite(s.counts) & (np.abs(s.delta) > 0.6 * max_search)  # not the ridge itself
        k = np.clip(np.digitize(s.two_theta[ok], edges) - 1, 0, edges.size - 2)
        inside = (s.two_theta[ok] >= lo) & (s.two_theta[ok] < hi)
        np.add.at(num, k[inside], (s.counts[ok] * s.atten[ok] / s.time)[inside])
        np.add.at(den, k[inside], 1.0)
    have = den > 0
    if have.sum() < 8:
        return None
    r = np.where(have, num / np.maximum(den, 1), np.nan)
    floor = float(np.nanmedian(r))
    sd = 1.4826 * float(np.nanmedian(np.abs(r - floor)))
    sd = max(sd, 1e-9 + 0.05 * abs(floor))
    thr = floor + 8.0 * sd
    peak = int(np.nanargmax(r))
    if not r[peak] > thr:
        return None
    # Counting significance too: the peak bin must hold 20 counts and stand 8 sigma over its floor.
    cnt = np.zeros(edges.size - 1)
    for s in sel:
        ok = np.isfinite(s.counts) & (np.abs(s.delta) > 0.6 * max_search)
        kk = np.clip(np.digitize(s.two_theta[ok], edges) - 1, 0, edges.size - 2)
        inside = (s.two_theta[ok] >= lo) & (s.two_theta[ok] < hi)
        np.add.at(cnt, kk[inside], s.counts[ok][inside])
    fl = float(np.median(cnt[have]))
    if not (cnt[peak] >= 20.0 and cnt[peak] - fl > 8.0 * np.sqrt(max(fl, 1.0))):
        return None
    centres = 0.5 * (edges[1:] + edges[:-1])
    above = np.nonzero(np.nan_to_num(r, nan=-1.0) > floor + 5.0 * sd)[0]
    # the contiguous run of bins around the peak
    a = b = peak
    while a - 1 in above:
        a -= 1
    while b + 1 in above:
        b += 1
    # A direct beam is a spike that stands inside the window, near 2theta = 0. A rise that runs to
    # the edge of the window is the tail of a wide ridge.
    if a == 0 or b == centres.size - 1 or abs(centres[peak]) > 0.6 * max_search:
        return None
    w = r[a : b + 1] - floor
    c = float(np.sum(centres[a : b + 1] * w) / np.sum(w))
    half = max(abs(centres[a] - c), abs(centres[b] - c)) + 2.0 * step
    return DirectBeam(c, half)


def _filled(s: Strip) -> Strip:
    """A copy with isolated missing channels (dead, hot) filled by their neighbours, for finding the
    ridge only; the extraction never uses these values as data."""
    bad = ~np.isfinite(s.counts)
    if not bad.any() or bad.sum() > 0.1 * bad.size:
        return s
    good = ~bad
    c = s.counts.copy()
    c[bad] = np.interp(s.delta[bad], s.delta[good], s.counts[good])
    return replace(s, counts=c)


def _smooth(c: F, ok: np.ndarray) -> F:
    k = np.ones(3)
    num = np.convolve(np.where(ok, c, 0.0), k, mode="same")
    den = np.convolve(ok.astype(float), k, mode="same")
    return np.asarray(np.where(den > 0, num / np.maximum(den, 1), np.nan), dtype=float)


def _coarse(s: Strip, max_offset: float, direct: DirectBeam | None) -> tuple[float, float] | None:
    ok = np.isfinite(s.counts)
    if direct is not None:
        ok &= ~direct.masks(s)
    d = s.delta
    near = ok & (np.abs(d) <= max_offset)
    if near.sum() < 3 or ok.sum() < 12:
        return None
    sm = _smooth(s.counts * s.atten, ok)
    cand = np.where(near, sm, -np.inf)
    j = int(np.argmax(cand))
    med = float(np.nanmedian((s.counts * s.atten)[ok]))
    z = (sm[j] - med) / np.sqrt(max(med, 1.0) * 1.5 + 1.0)
    return float(d[j]), float(z)


def _frame_profile(
    s: Strip,
    centre: float,
    grid: F,
    p_max: float,
    direct: DirectBeam | None,
    flank: tuple[float, float] | None = None,
) -> tuple[F, float] | None:
    """Background-subtracted rate density of a strip on ``grid`` (deg from ``centre``),
    normalised to unit area; None if the strip does not span ``p_max`` either side."""
    d = s.delta - centre
    if d[0] > -p_max or d[-1] < p_max:
        return None
    ok = np.isfinite(s.counts)
    if direct is not None:
        ok &= ~direct.masks(s)
    dens = _rate_density(s)
    lo_f, hi_f = flank if flank is not None else (0.7 * p_max, p_max)
    outer = ok & (np.abs(d) > lo_f) & (np.abs(d) <= hi_f)
    if outer.sum() < 4:
        return None
    base = float(np.mean(dens[outer]))
    xs, ys = d[ok], dens[ok] - base
    prof = np.interp(grid, xs, ys)
    area = float(np.sum(prof) * (grid[1] - grid[0]))
    if not area > 0:
        return None
    return np.asarray(prof / area, dtype=float), area


def find_ridge(
    strips: list[Strip],
    *,
    max_offset: float = 0.3,
    direct: DirectBeam | None = None,
    min_z: float = 8.0,
) -> Ridge:
    """The ridge offset, its error and the pooled profile. ``ValueError`` if none is found."""
    strips = [_filled(s) for s in strips]
    coarse = [(s, _coarse(s, max_offset, direct)) for s in strips]
    bright = [(s, c[0]) for s, c in coarse if c is not None and c[1] >= min_z]
    if len(bright) < 3:
        raise ValueError(
            "no specular ridge was found: fewer than three sample angles show a clear peak "
            f"within {max_offset:g} deg of 2 x omega"
        )
    if direct is not None:  # strips whose ridge sits in the direct beam's reach teach nothing
        far = [
            (s, c)
            for s, c in bright
            if abs(s.two_theta[0] * 0 + 2 * s.omega + c - direct.two_theta)
            > 0.6 + direct.half_width
        ]
        bright = far if len(far) >= 3 else bright
    m = float(np.median([c for _, c in bright]))
    step = float(np.median([np.median(s.width) for s, _ in bright]))
    ext = float(np.median([min(abs(s.delta[0]), abs(s.delta[-1])) for s, _ in bright]))
    p_max = float(min(0.6, 0.8 * ext))
    if p_max < 0.15:
        raise ValueError("the strips are too short to see the ridge and its background")
    grid = np.arange(-p_max, p_max + 0.5 * step, step)

    def pooled(flank: tuple[float, float] | None) -> tuple[F, float, float] | None:
        profs = [
            p
            for s, _ in bright
            if (p := _frame_profile(s, m, grid, p_max, direct, flank)) is not None
        ]
        if len(profs) < 3:
            return None
        # The point-wise MEDIAN of the strips' unit-area profiles: a strip where the curve or the
        # footprint changes steeply across the beam (near the critical angle) distorts its own
        # profile, and the brightest strips are exactly those; one vote each outvotes them.
        pool = np.maximum(np.median([p for p, _ in profs], axis=0), 0.0)
        pool = pool / (np.sum(pool) * step)
        c = float(np.sum(grid * pool) * step)
        # The band: the run of bins around the peak above 1 % of it (3-bin smoothed) + a channel.
        sm = np.convolve(pool, np.ones(3) / 3.0, mode="same")
        pk = int(np.argmax(sm))
        thr = 0.01 * float(sm[pk])
        lo = hi = pk
        while lo > 0 and sm[lo - 1] > thr:
            lo -= 1
        while hi < sm.size - 1 and sm[hi + 1] > thr:
            hi += 1
        return pool, c, float(max(abs(grid[lo] - c), abs(grid[hi] - c)) + step)

    first = pooled(None)
    if first is None:
        raise ValueError("the strips are too short to see the ridge and its background")
    pool, cen, half = first
    # Second pass: the baseline of each strip from the channels just outside the band found, which
    # follows a diffuse background that is not flat (the far baseline leaves a pedestal
    # under the ridge).
    near = (half + 2.0 * step, half + 2.0 * step + 0.12)
    second = pooled(near) if near[1] <= p_max else None
    if second is not None:
        pool, cen, half = second
    notes: list[str] = []
    sigma_p = float(np.sqrt(max(np.sum(pool * (grid - cen) ** 2) * step, step**2 / 12.0)))
    centres: list[tuple[int, float, float]] = []
    levels: list[tuple[float, float]] = []
    variances: list[float] = []
    weights: list[float] = []  # net counts behind each variance
    for s, _ in bright:
        d = s.delta - (m + cen)
        ok = np.isfinite(s.counts) & (np.abs(d) <= half)
        if direct is not None:
            ok &= ~direct.masks(s)
        if ok.sum() < 3:
            continue
        dens = _rate_density(s)
        flank = (
            np.isfinite(s.counts) & (np.abs(d) > half + step) & (np.abs(d) <= half + 6 * step + 0.1)
        )
        if direct is not None:
            flank &= ~direct.masks(s)
        base = float(np.mean(dens[flank])) if flank.sum() >= 4 else 0.0
        net = (dens - base) * s.width
        net = np.where(ok, net, 0.0)
        tot = float(np.sum(net))
        counts_net = tot * s.time / float(np.mean(s.atten))
        if counts_net < 100.0:
            continue
        # The median of the net counts across the channel EDGES: exact for a flat-topped ridge at
        # any phase against the channel grid (a centroid of channel centres is biased by it).
        edges = np.concatenate([s.delta - 0.5 * s.width, [s.delta[-1] + 0.5 * s.width[-1]]])
        cum = np.concatenate([[0.0], np.cumsum(net)])
        c = float(np.interp(0.5 * tot, cum, edges))
        centres.append((s.row, c, 1.25 * sigma_p / np.sqrt(counts_net)))
        # Spread of the net counts inside the band about their own mean, less the channel box
        # (Sheppard: a channel of width w adds w^2 / 12); native channels, no interpolation.
        mean = float(np.sum(s.delta * net) / tot)
        var = float(np.sum(net * (s.delta - mean) ** 2) / tot) - float(np.mean(s.width)) ** 2 / 12.0
        variances.append(var)
        weights.append(counts_net)
        levels.append((s.omega, counts_net * float(np.mean(s.atten)) / s.time))
    if len(centres) < 3:
        raise ValueError(
            "no specular ridge was found: fewer than three sample angles are bright enough "
            "to place it"
        )
    # A falling curve is brighter on the low-angle side of the beam, so the ridge centre moves by
    # sigma_eps^2 d(ln R)/d(theta) (deg); take that shift out using the curve's own local slope.
    sig2 = max(sigma_p**2 - step**2 / 12.0, 0.0)
    om_l = np.array([x[0] for x in levels])
    ln_l = np.log(np.array([x[1] for x in levels]))
    shift = np.zeros(len(centres))
    for k in range(len(centres)):
        near = np.abs(om_l - om_l[k]) <= 0.035
        if near.sum() >= 4:
            shift[k] = sig2 * float(np.polyfit(om_l[near], ln_l[near], 1)[0])
    v = np.array([c[1] for c in centres]) - shift
    e = np.maximum(np.array([c[2] for c in centres]), 1e-6)
    w = 1.0 / e**2
    off = weighted_median(v, w)
    se_w = float(1.0 / np.sqrt(np.sum(w)))
    mad = 1.4826 * float(np.median(np.abs(v - np.median(v))))
    se_r = 1.253 * mad / np.sqrt(v.size)
    chi = float(np.sum(((v - off) / e) ** 2) / max(v.size - 1, 1))
    sig = float(np.sqrt(max(_beam_variance(np.array(variances), np.array(weights)), 0.0)))
    spread = 0.0
    beam: tuple[F, F, float] | None = None  # the profile the band's share, mean and width come from
    # The number reported: read at fixed exit angle, where no slope of the curve can move it.
    exact = exit_angle_offset(strips, off, half, sig, direct)
    if exact is None or abs(exact.offset - off) > half:
        err = max(se_w, se_r, float(np.max(np.abs(shift))), 0.25 * step)
        notes.append(
            "The angles of this map do not share a range of exit angle, so the falling curve may "
            "still pull the found angle offset low."
        )
    else:
        off = exact.offset
        err = exact.error
        beam = (exact.beam_x, exact.beam_m, exact.blur)
        spread = exact.spread
    if mad > 0.5 * step:
        notes.append(
            f"The ridge position changes from angle to angle (spread {mad:.3f} deg, more than half "
            "a channel): a bent sample or a drifting angle. One offset is only a summary."
        )
    sg = np.sqrt(np.maximum(np.array(variances), 0.0))
    kept = np.arange(v.size)
    trend, s_trend = _trends(om_l, v, sg)
    # The band's own window hides a ridge that walks out of it: measure the walk on the coarse
    # peak positions (searched over +-max_offset); the line is anchored on the fine offset.
    co = np.array([(s.omega, c) for s, c in bright])
    if co.shape[0] >= 6:
        sl_c, se_c, om0, _ = _line(co[:, 0], co[:, 1])
        trend = (sl_c, se_c, float(np.mean(om_l)), float(off))
    del kept
    rng = (float(np.percentile(sg, 16)), float(np.percentile(sg, 84)))
    return Ridge(
        off,
        err,
        half,
        grid - cen,
        pool,
        len(centres),
        chi,
        mad,
        sig,
        rng,
        trend,
        s_trend,
        (float(om_l.min()), float(om_l.max())),
        centres,
        notes,
        beam,
        spread,
    )
