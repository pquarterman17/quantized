"""Inputs and per-point state for "Combine scans" (see ``combine_scans``).

A counted point has N detected counts in exposure t, with an attenuator factor
a already multiplied into the reported value (reported = a N / t as a rate).
A measured point (reduced data, or any point with an error column) has a
value and its own sigma and needs no count time. Pure numpy.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray

from quantized.calc.footprint_beam import Profile, XMode, beam_fraction, incidence_angle_deg

F = NDArray[np.float64]
Overlap = Literal["join", "first", "last", "both"]


@dataclass
class ScanInput:
    """One scan. ``exposure`` is seconds (or monitor counts), scalar or per point."""

    name: str
    x: F
    y: F
    y_unit: Literal["counts", "rate"] = "counts"
    exposure: float | F | None = None
    err: F | None = None  # measured error, same unit as y (wins over Poisson)
    attenuation: float | F = 1.0  # factor the importer already multiplied counts by
    x_unit: str = ""
    quantity: str = "intensity"
    curve: str = ""
    dx: F | None = None
    footprint_done: bool = False
    scale: float | None = None  # typed / locked absolute scale factor
    bg: list[int] | None = None  # indices of THIS scan's background scans
    scan: int | None = None  # which scan (file) this column is from: shared_scale


@dataclass
class Options:
    bg_factor: float = 1.0
    outside_bg: Literal["drop", "hold"] = "drop"
    footprint: bool = False
    x_mode: XMode = "theta"
    wavelength: float | None = None
    beam_width: float = 0.0
    sample_length: float = 0.0
    profile: Profile = "tophat"
    overlap: Overlap = "join"
    min_snr: float = 3.0
    min_pairs: int = 3
    max_shift_bias: float = 0.01  # pairs whose x differs on a slope worse than this are left out
    normalize: bool = False
    plateau: tuple[float, float] | None = None
    shared_scale: bool = False  # one scale per scan for all its curves


@dataclass
class Pts:
    """One scan after background and footprint (scale not yet applied)."""

    name: str
    x: F
    y: F  # rate minus background
    b: F  # background rate removed (reported units)
    t: F
    k0: F  # footprint multiplier 1/F
    n: F  # detected counts; nan for measured points
    a: F  # attenuation factor
    sm: F  # measured rate sigma; nan for counted points
    sb: F  # combined background sigma (rate)
    bw: F  # (n_bg, n_pts) weight of each background in the point's mean
    bs: F  # (n_bg, n_pts) sigma of each background at the point
    dx: F
    f: float = 1.0
    ferr: float = 0.0

    def var(self, f: float) -> F:
        """Variance of the corrected single point at scale f."""
        pois = self.a**2 * np.maximum(np.nan_to_num(self.n, nan=1.0), 1.0) / self.t**2
        v = np.where(np.isnan(self.n), self.sm**2, pois) + self.sb**2
        return np.asarray((f * self.k0) ** 2 * v, dtype=float)


def arr(v: float | F, n: int, what: str) -> F:
    a = np.asarray(v, dtype=float)
    if a.ndim == 0:
        return np.full(n, float(a))
    if a.size != n:
        raise ValueError(f"{what} has {a.size} values for {n} points")
    return a


def rate_of(s: ScanInput) -> tuple[F, F, F, F, F, F]:
    """-> x, rate, sigma_meas (nan if counted), t, N (nan if measured), attenuation."""
    x = np.asarray(s.x, float).ravel()
    y = np.asarray(s.y, float).ravel()
    n = x.size
    if y.size != n:
        raise ValueError(f"{s.name}: x and y differ in length")
    measured = s.err is not None
    if s.exposure is None and not measured:
        raise ValueError(f"{s.name}: the count time is not known; enter it")
    t = np.ones(n) if s.exposure is None else arr(s.exposure, n, f"{s.name}: exposure")
    if not np.all(t > 0):
        raise ValueError(f"{s.name}: count time must be positive")
    att = arr(s.attenuation, n, f"{s.name}: attenuation")
    if not np.all(att > 0):
        raise ValueError(f"{s.name}: attenuation factor must be positive")
    per_time = s.y_unit == "counts" and s.exposure is not None
    if measured:
        e = np.asarray(s.err, float).ravel()
        if e.size != n:
            raise ValueError(f"{s.name}: error column has the wrong length")
        div = t if per_time else 1.0
        return x, y / div, e / div, t, np.full(n, np.nan), att
    cnt = y * t if s.y_unit == "rate" else y
    return x, cnt / t, np.full(n, np.nan), t, np.clip(cnt, 0.0, None) / att, att


def _bg_curve(b: ScanInput) -> tuple[F, F, F]:
    bx, br, bsm, bt, bn, ba = rate_of(b)
    o = np.argsort(bx)
    bx, br, bsm, bt, bn, ba = (v[o] for v in (bx, br, bsm, bt, bn, ba))
    pois = ba**2 * np.maximum(np.nan_to_num(bn, nan=1.0), 1.0) / bt**2
    return bx, br, np.where(np.isnan(bn), bsm**2, pois)


def background_for(
    s: ScanInput, bgs: list[ScanInput], x: F, opt: Options
) -> tuple[F, F, F, F, int]:
    """This scan's own backgrounds at x: (mean, weights, sigmas, n covering, n one-sided)."""
    nb, n = len(bgs), x.size
    wts, sig, val = np.zeros((nb, n)), np.zeros((nb, n)), np.zeros((nb, n))
    listed = list(s.bg or [])
    for j in listed:
        if not 0 <= j < nb:
            raise ValueError(f"{s.name}: background {j} does not exist")
        if bgs[j].curve not in (s.curve, ""):
            raise ValueError(f"{s.name}: background {bgs[j].name} is another cross section")
        bx, br, bv = _bg_curve(bgs[j])
        inside = (x >= bx[0]) & (x <= bx[-1])
        val[j] = np.interp(x, bx, br)
        if bx.size > 1:
            hi = np.clip(np.searchsorted(bx, x), 1, bx.size - 1)
            lo = hi - 1
            w = np.clip((x - bx[lo]) / np.where(bx[hi] > bx[lo], bx[hi] - bx[lo], 1.0), 0.0, 1.0)
            sig[j] = np.sqrt((1 - w) ** 2 * bv[lo] + w**2 * bv[hi])
        else:
            sig[j] = np.sqrt(bv[0])
        wts[j] = inside.astype(float) if opt.outside_bg == "drop" else 1.0
    n_av = wts.sum(axis=0)
    one_sided = int(np.sum((n_av > 0) & (n_av < len(listed))))
    with np.errstate(invalid="ignore", divide="ignore"):
        wts = np.where(n_av > 0, wts / n_av, 0.0)
    mean = np.where(n_av > 0, (wts * val).sum(axis=0), np.nan)
    return mean, wts, sig, n_av, one_sided


_ANGSTROM = ("å", "a", "aa", "ang", "angs", "angstrom", "angstroms", "ångström", "ångstrom")
_NANOMETRE = ("nm", "nanometer", "nanometers", "nanometre", "nanometres")


def _per_angstrom(s: ScanInput) -> float:
    """The factor taking this scan's Q to Å⁻¹ (the wavelength's unit; ORSO and canSAS may use
    nm⁻¹). An empty unit is Å⁻¹; a unit that is neither is refused, never guessed."""
    # NFKC folds the angstrom sign and superscripts; spaces, braces and ^ are only spelling.
    unit = unicodedata.normalize("NFKC", s.x_unit).lower().replace("\u2212", "-")
    unit = re.sub(r"[\s{}()^*_]", "", unit)
    unit = unit.strip("[]").removesuffix(".") or unit  # "[1/nm]", "1/Ang."
    for lengths, factor in ((_ANGSTROM, 1.0), (_NANOMETRE, 0.1)):
        if any(unit in (f"1/{n}", f"{n}-1", f"inv{n}", f"inverse{n}", f"rad/{n}")
               for n in lengths):
            return factor
    if not unit:
        return 1.0
    raise ValueError(
        f"{s.name}: the footprint needs Q in inverse angstrom or inverse nm, but this scan's x "
        f"unit is {s.x_unit!r}")


def prepare(s: ScanInput, bgs: list[ScanInput], opt: Options) -> tuple[Pts, dict[str, Any]]:
    x, rate, sm, t, cnt, att = rate_of(s)
    npt = x.size
    info: dict[str, Any] = {"name": s.name, "n": int(npt), "nOutsideBackground": 0, "nOneSided": 0}
    nb = len(bgs)
    bw, bs = np.zeros((nb, npt)), np.zeros((nb, npt))
    b, sb = np.zeros(npt), np.zeros(npt)
    if s.bg:
        mean, bw, bs, n_av, info["nOneSided"] = background_for(s, bgs, x, opt)
        b = opt.bg_factor * mean
        bw = opt.bg_factor * bw
        sb = np.sqrt(np.sum((bw * bs) ** 2, axis=0))
        info["nOutsideBackground"] = int(np.sum(n_av == 0))
    k0 = np.ones(npt)
    if opt.footprint:
        if s.footprint_done:
            raise ValueError(f"{s.name}: the footprint was already corrected in this data")
        to_angstrom = _per_angstrom(s) if opt.x_mode == "q" else 1.0
        th = incidence_angle_deg(x * to_angstrom, opt.x_mode, opt.wavelength)
        k0 = 1.0 / beam_fraction(
            th, beam_width=opt.beam_width, sample_length=opt.sample_length, profile=opt.profile
        )
    r = rate - b
    keep = np.isfinite(r) & np.isfinite(x)
    dx = np.full(npt, np.nan) if s.dx is None else np.asarray(s.dx, float).ravel()
    o = np.argsort(x[keep], kind="stable")

    def pick(v: F) -> F:
        return np.asarray(v[..., keep][..., o], dtype=float)

    p = Pts(
        s.name,
        pick(x),
        pick(r),
        pick(b),
        pick(t),
        pick(k0),
        pick(cnt),
        pick(att),
        pick(sm),
        pick(sb),
        pick(bw),
        pick(bs),
        pick(dx),
    )
    info["nNegative"] = int(np.sum(p.y < 0))
    return p, info
