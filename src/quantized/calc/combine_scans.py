"""Combine scans: normalise to rate, subtract background scans, footprint,
scale to the overlap and join into one curve with honest error bars.

Order per scan: rate = counts / exposure -> minus background (scaled) ->
footprint -> scale to the previous scan -> join. Counted points carry
sigma = sqrt(N) / exposure; N = 0 is given the error of ONE count (never a
zero error). A measured error column wins. Where scans overlap at the same x,
points are POOLED (sum of counts over sum of effective exposure), not
inverse-variance weighted from each point's own counts, which is biased low
for few counts. The scale error of a scan is common to the whole scan and is
reported, never added to each point.

Pure numpy; no web imports. The route in ``routes/combine_scans`` is thin.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from numpy.typing import NDArray

from quantized.calc.footprint_beam import Profile, XMode, beam_fraction, incidence_angle_deg

F = NDArray[np.float64]
Overlap = Literal["join", "first", "last", "both"]
_BG_NAME = re.compile(r"(^|[^a-z])(bg|bkg|background|blank|dark|empty|offset)([^a-z]|$)", re.I)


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
    x_unit: str = "deg"
    quantity: str = "intensity"
    curve: str = ""
    dx: F | None = None
    footprint_done: bool = False
    scale: float | None = None  # typed / locked absolute scale factor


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
    normalize: bool = False
    plateau: tuple[float, float] | None = None


@dataclass
class _Pts:
    """Per-point state of one scan after background and footprint."""

    name: str
    x: F
    r: F  # rate after background and footprint, before scale
    t: F  # exposure
    k0: F  # footprint multiplier 1/F
    cv: F  # att^2 * N_detected (Poisson counts variance, unfloored)
    cfloor: F  # att^2 (error of one count)
    sb: F  # background sigma in rate units (before k)
    sm: F  # measured rate sigma (before k), nan for Poisson points
    dx: F
    f: float = 1.0
    ferr: float = 0.0

    def var(self, f: float) -> F:
        k = f * self.k0
        pois = np.maximum(self.cv, self.cfloor) / self.t**2
        v = np.where(np.isnan(self.sm), pois, self.sm**2) + self.sb**2
        return np.asarray(k**2 * v, dtype=float)


def looks_like_background(names: list[str], scans: list[ScanInput]) -> list[int]:
    """Indices that LOOK like backgrounds (name, or a median rate under 1% of
    the median of the others). Only a suggestion; nothing is applied."""
    med = []
    for s in scans:
        t = s.exposure if s.exposure is not None else 1.0
        med.append(float(np.median(np.asarray(s.y, float) / np.mean(t))) if len(s.y) else 0.0)
    out = []
    for i, n in enumerate(names):
        others = [m for j, m in enumerate(med) if j != i and m > 0]
        if _BG_NAME.search(n) or (others and 0 < med[i] < 0.01 * float(np.median(others))):
            out.append(i)
    return out


def _arr(v: float | F, n: int, what: str) -> F:
    a = np.asarray(v, dtype=float)
    if a.ndim == 0:
        return np.full(n, float(a))
    if a.size != n:
        raise ValueError(f"{what} has {a.size} values for {n} points")
    return a


def _rate(s: ScanInput) -> tuple[F, F, F, F, F, F]:
    """-> x, rate, sigma_meas(rate or nan), t, cv, cfloor."""
    x = np.asarray(s.x, float).ravel()
    y = np.asarray(s.y, float).ravel()
    n = x.size
    if y.size != n:
        raise ValueError(f"{s.name}: x and y differ in length")
    if s.exposure is None:
        raise ValueError(f"{s.name}: the count time is not known; enter it")
    t = _arr(s.exposure, n, f"{s.name}: exposure")
    if not np.all(t > 0):
        raise ValueError(f"{s.name}: count time must be positive")
    att = _arr(s.attenuation, n, f"{s.name}: attenuation")
    if not np.all(att > 0):
        raise ValueError(f"{s.name}: attenuation factor must be positive")
    cnt = y * t if s.y_unit == "rate" else y
    sm = np.full(n, np.nan)
    if s.err is not None:
        e = np.asarray(s.err, float).ravel()
        if e.size != n:
            raise ValueError(f"{s.name}: error column has the wrong length")
        sm = e / t if s.y_unit == "counts" else e
    n_det = np.clip(cnt, 0.0, None) / att
    return x, cnt / t, sm, t, att**2 * n_det, att**2


def _background(bgs: list[ScanInput], x: F, opt: Options) -> tuple[F, F, int]:
    """Average of the background scans at x: (rate, sigma, n outside)."""
    n = x.size
    vals, vars_ = [], []
    for b in bgs:
        bx, br, bsm, bt, bcv, bcf = _rate(b)
        o = np.argsort(bx)
        bx, br, bsm, bt, bcv, bcf = (a[o] for a in (bx, br, bsm, bt, bcv, bcf))
        bv = np.where(np.isnan(bsm), np.maximum(bcv, bcf) / bt**2, bsm**2)
        inside = (x >= bx[0]) & (x <= bx[-1])
        v = np.interp(x, bx, br)
        # linear interpolation: var = (1-w)^2 v1 + w^2 v2
        j = np.clip(np.searchsorted(bx, x), 1, max(bx.size - 1, 1))
        if bx.size > 1:
            lo, hi = np.clip(j - 1, 0, bx.size - 1), np.clip(j, 0, bx.size - 1)
            den = np.where(bx[hi] > bx[lo], bx[hi] - bx[lo], 1.0)
            w = np.clip((x - bx[lo]) / den, 0.0, 1.0)
            iv = (1 - w) ** 2 * bv[lo] + w**2 * bv[hi]
        else:
            iv = np.full(n, bv[0])
        if opt.outside_bg == "drop":
            v = np.where(inside, v, np.nan)
            iv = np.where(inside, iv, np.nan)
        vals.append(v)
        vars_.append(iv)
    stack = np.vstack(vals)
    vstack = np.vstack(vars_)
    cnt = np.sum(~np.isnan(stack), axis=0)
    with np.errstate(invalid="ignore", divide="ignore"):
        mean = np.nansum(stack, axis=0) / cnt
        sig = np.sqrt(np.nansum(vstack, axis=0)) / cnt
    mean = np.where(cnt == 0, np.nan, mean)
    return mean, sig, int(np.sum(cnt == 0))


def _prepare(s: ScanInput, bgs: list[ScanInput], opt: Options) -> tuple[_Pts, dict[str, Any]]:
    x, rate, sm, t, cv, cf = _rate(s)
    n = x.size
    info: dict[str, Any] = {"name": s.name, "n": int(n), "nOutsideBackground": 0}
    bg = np.zeros(n)
    sb = np.zeros(n)
    if bgs:
        b, sg, nout = _background(bgs, x, opt)
        bg, sb = opt.bg_factor * b, abs(opt.bg_factor) * sg
        info["nOutsideBackground"] = nout
    k0 = np.ones(n)
    if opt.footprint:
        if s.footprint_done:
            raise ValueError(f"{s.name}: the footprint was already corrected in this data")
        th = incidence_angle_deg(x, opt.x_mode, opt.wavelength)
        k0 = 1.0 / beam_fraction(
            th, beam_width=opt.beam_width, sample_length=opt.sample_length, profile=opt.profile
        )
    r = rate - bg
    keep = np.isfinite(r) & np.isfinite(sb) & np.isfinite(x)
    dx = np.full(n, np.nan) if s.dx is None else np.asarray(s.dx, float).ravel()
    o = np.argsort(x[keep], kind="stable")

    def pick(a: F) -> F:
        return np.asarray(a[keep][o], dtype=float)

    p = _Pts(
        s.name,
        pick(x),
        pick(r),
        pick(t),
        pick(k0),
        pick(cv),
        pick(cf),
        pick(sb),
        pick(sm),
        pick(dx),
    )
    info["nNegative"] = int(np.sum(p.r < 0))
    return p, info


def _step(x: F) -> float:
    d = np.diff(x)
    d = d[d > 0]
    return float(np.median(d)) if d.size else 0.0


def _fit_scale(
    ref: _Pts, p: _Pts, ref_f: float, opt: Options
) -> tuple[float | None, float, dict[str, Any]]:
    """Weighted LSQ factor f with ref ~ f * p over shared points (or None)."""
    steps = [s for s in (_step(ref.x), _step(p.x)) if s > 0]
    tol = 0.5 * min(steps) if steps else 0.0
    ra, va = ref.r * ref_f * ref.k0, ref.var(ref_f)
    rb, vb = p.r * p.k0, p.var(1.0)
    xa, xb = [], []
    for i in range(p.x.size):
        j = int(np.argmin(np.abs(ref.x - p.x[i])))
        if abs(ref.x[j] - p.x[i]) <= tol:
            good = ra[j] > opt.min_snr * np.sqrt(va[j]) and rb[i] > opt.min_snr * np.sqrt(vb[i])
            if good:
                xa.append(j)
                xb.append(i)
    info: dict[str, Any] = {"nPairs": len(xa), "seam": []}
    if len(xa) < opt.min_pairs:
        return None, 0.0, info
    ja, ib = np.array(xa), np.array(xb)
    a, b, sa2, sb2 = ra[ja], rb[ib], va[ja], vb[ib]
    f = float(np.sum(a * b / (sa2 + sb2)) / np.sum(b * b / (sa2 + sb2)))
    for _ in range(5):
        w = 1.0 / (sa2 + f * f * sb2)
        f = float(np.sum(w * a * b) / np.sum(w * b * b))
    w = 1.0 / (sa2 + f * f * sb2)
    err = float(1.0 / np.sqrt(np.sum(w * b * b)))
    info["seam"] = [[float(p.x[i]), float(a[n] / (f * b[n]))] for n, i in enumerate(ib)]
    return f, err, info


def _group(x: F, src: F, tol: float, pool: bool) -> list[list[int]]:
    """Indices (into the sorted concatenation) pooled at one x: at most one
    point per scan, within ``tol`` of the first point of the group."""
    groups: list[list[int]] = []
    for i in range(x.size):
        g = groups[-1] if groups else None
        if pool and g and x[i] - x[g[0]] <= tol and all(src[j] != src[i] for j in g):
            g.append(i)
        else:
            groups.append([i])
    return groups


def _join(pts: list[_Pts], opt: Options, tol: float) -> dict[str, F]:
    keep_mask = []
    for i, p in enumerate(pts):
        m = np.ones(p.x.size, bool)
        if opt.overlap == "first" and i > 0:
            m &= p.x > max(float(q.x.max()) for q in pts[:i] if q.x.size)
        if opt.overlap == "last" and i < len(pts) - 1:
            m &= p.x < min(float(q.x.min()) for q in pts[i + 1 :] if q.x.size)
        keep_mask.append(m)

    def cat(fn: Any) -> F:
        return np.concatenate(
            [
                np.asarray(fn(i, p, m), float)
                for i, (p, m) in enumerate(zip(pts, keep_mask, strict=True))
            ]
        )

    x = cat(lambda i, p, m: p.x[m])
    src = cat(lambda i, p, m: np.full(int(m.sum()), i))
    k = cat(lambda i, p, m: (p.f * p.k0)[m])
    r = cat(lambda i, p, m: (p.f * p.k0 * p.r)[m])
    t = cat(lambda i, p, m: p.t[m])
    cv = cat(lambda i, p, m: p.cv[m])
    cf = cat(lambda i, p, m: p.cfloor[m])
    sb = cat(lambda i, p, m: p.sb[m])
    sm = cat(lambda i, p, m: p.sm[m])
    dx = cat(lambda i, p, m: p.dx[m])
    o = np.argsort(x, kind="stable")
    x, src, k, r, t, cv, cf, sb, sm, dx = (a[o] for a in (x, src, k, r, t, cv, cf, sb, sm, dx))
    tau = t / k
    out: dict[str, list[float]] = {n: [] for n in ("x", "y", "err", "source", "nPooled", "dx")}
    for g in _group(x, src, tol, opt.overlap == "join"):
        ga = np.array(g)
        w = tau[ga]
        pois = np.isnan(sm[ga])  # Poisson points carry no measured error
        cvs = float(np.sum(cv[ga][pois]))
        if pois.any() and cvs <= 0:
            cvs = float(np.max(cf[ga][pois]))
        meas = float(np.sum((t[ga][~pois] * sm[ga][~pois]) ** 2))
        var = (cvs + meas + float(np.sum(t[ga] * sb[ga])) ** 2) / float(np.sum(w)) ** 2
        dxg = dx[ga]
        fin = np.isfinite(dxg)
        out["x"].append(float(np.sum(w * x[ga]) / np.sum(w)) if len(g) > 1 else float(x[g[0]]))
        out["y"].append(float(np.sum(w * r[ga]) / np.sum(w)))
        out["err"].append(float(np.sqrt(var)))
        out["source"].append(float(src[ga][int(np.argmax(w))]))
        out["nPooled"].append(float(len(g)))
        dxv = float(np.sum(w[fin] * dxg[fin]) / np.sum(w[fin])) if fin.any() else float("nan")
        out["dx"].append(dxv)
    return {n: np.asarray(v, float) for n, v in out.items()}


def _plateau(res: dict[str, F], opt: Options, notes: list[str]) -> dict[str, Any] | None:
    x, y, e = res["x"], res["y"], res["err"]
    if opt.plateau is not None:
        m = (x >= opt.plateau[0]) & (x <= opt.plateau[1])
    else:
        head = y[: max(3, min(10, y.size))]
        top = float(np.max(head)) if head.size else 0.0
        below = np.nonzero(y < 0.8 * top)[0] if top > 0 else np.array([0])
        end = int(below[0]) if below.size else y.size
        m = np.zeros(y.size, bool)
        m[:end] = True
    if int(m.sum()) < 3:
        notes.append("Too few points on the plateau; the curve is not normalised.")
        return None
    w = 1.0 / e[m] ** 2
    val = float(np.sum(w * y[m]) / np.sum(w))
    if not val > 0:
        notes.append("The plateau is not positive; the curve is not normalised.")
        return None
    return {
        "lo": float(x[m].min()),
        "hi": float(x[m].max()),
        "n": int(m.sum()),
        "value": val,
        "err": float(1.0 / np.sqrt(np.sum(w))),
    }


def combine(scans: list[ScanInput], backgrounds: list[ScanInput], opt: Options) -> dict[str, Any]:
    """Join ONE curve. Raises ValueError (one sentence) when it cannot."""
    if not scans:
        raise ValueError("no scans to combine")
    for s in [*scans, *backgrounds]:
        if s.x_unit != scans[0].x_unit:
            raise ValueError(f"{s.name} has x in {s.x_unit}, not {scans[0].x_unit}")
        if s.quantity != scans[0].quantity:
            raise ValueError(f"{s.name} is {s.quantity}, not {scans[0].quantity}")
    if opt.footprint and (opt.beam_width <= 0 or opt.sample_length <= 0):
        raise ValueError("footprint needs a beam width and a sample length")
    prepared = [_prepare(s, backgrounds, opt) for s in scans]
    order = sorted(
        range(len(scans)),
        key=lambda i: float(prepared[i][0].x.min()) if prepared[i][0].x.size else 0.0,
    )
    pts = [prepared[i][0] for i in order]
    infos = [prepared[i][1] for i in order]
    ins = [scans[i] for i in order]
    notes: list[str] = []
    seams: list[dict[str, Any]] = []
    for i, (p, s, inf) in enumerate(zip(pts, ins, infos, strict=True)):
        if not p.x.size:
            raise ValueError(f"{s.name} has no points left (all outside the background?)")
        if s.scale is not None:
            p.f, p.ferr, inf["scaleSource"] = float(s.scale), 0.0, "typed"
        elif i == 0:
            p.f, inf["scaleSource"] = 1.0, "reference"
        else:
            f, err, fi = _fit_scale(pts[i - 1], p, pts[i - 1].f, opt)
            seams.append({"between": [pts[i - 1].name, p.name], **fi, "factor": f, "err": err})
            if f is None:
                p.f, inf["scaleSource"] = 1.0, "none"
                notes.append(f"{p.name}: too few shared points above background; scale left at 1.")
            else:
                p.f, p.ferr, inf["scaleSource"] = f, err, "fitted"
        inf["scale"], inf["scaleErr"] = p.f, p.ferr
    steps = [_step(p.x) for p in pts if _step(p.x) > 0]
    tol = 0.5 * min(steps) if steps else 0.0
    res = _join(pts, opt, tol)
    plateau = _plateau(res, opt, notes) if opt.normalize else None
    if plateau:
        res["y"], res["err"] = res["y"] / plateau["value"], res["err"] / plateau["value"]
    n_out = sum(i["nOutsideBackground"] for i in infos)
    if n_out:
        notes.append(f"{n_out} points lie outside the background and were left out.")
    n_neg = int(np.sum(res["y"] < 0))
    if n_neg:
        notes.append(f"{n_neg} points are negative; they are kept (a log plot hides them).")
    return {
        "x": res["x"].tolist(),
        "y": res["y"].tolist(),
        "err": res["err"].tolist(),
        "source": [order[int(v)] for v in res["source"]],
        "nPooled": res["nPooled"].tolist(),
        "dx": res["dx"].tolist(),
        "scans": infos,
        "order": order,
        "seams": seams,
        "reference": infos[0]["name"],
        "notes": notes,
        "nNegative": n_neg,
        "nOutsideBackground": n_out,
        "plateau": plateau,
    }


def combine_by_curve(
    scans: list[ScanInput], backgrounds: list[ScanInput], opt: Options
) -> dict[str, dict[str, Any]]:
    """Join each curve (e.g. ++ and --) with its own scans and backgrounds."""
    out: dict[str, dict[str, Any]] = {}
    for c in dict.fromkeys(s.curve for s in scans):
        out[c] = combine(
            [s for s in scans if s.curve == c],
            [b for b in backgrounds if b.curve in (c, "")],
            opt,
        )
    return out
