"""Combine scans: normalise to rate, subtract background scans, footprint,
scale to the overlap and join into one curve with honest error bars.

Order per scan: rate = counts / exposure -> minus ITS OWN background scans ->
footprint -> scale to the previous scan -> join. Counted points carry
sigma = sqrt(N) / effective exposure; N = 0 is given the error of ONE detected
count (never zero). Where scans overlap at the same x, counted points are
POOLED: sum of detected counts over sum of effective exposure
tau = t / (attenuation x scale x footprint factor); this is unbiased at few
counts, unlike 1/sigma^2 from each point's own counts. Measured points
(reduced data with an error column) combine by inverse variance; a group
with both pools the counted points first and then takes the inverse-variance
mean of that pooled value and the measured ones. A background scan used by
several points is one error shared by them (fully correlated); different
background scans are independent. The scale error is common to a whole scan:
it is reported, never added to each point.

Pure numpy; no web imports. ``routes/combine_scans`` is the thin adapter.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from itertools import pairwise
from typing import Any

import numpy as np

from quantized.calc.combine_pts import F, Options, Pts, ScanInput, prepare
from quantized.calc.combine_scale import _step, fit_shared

__all__ = [
    "Options",
    "ScanInput",
    "combine",
    "combine_by_curve",
    "looks_like_background",
    "plateau_of",
]

_BG_NAME = re.compile(r"(^|[^a-z])(bg|bkg|background|blank|dark|empty|offset)([^a-z]|$)", re.I)


def looks_like_background(names: list[str], scans: list[ScanInput]) -> list[int]:
    """Indices that LOOK like backgrounds (name, or a median rate under 1% of
    the median of the others). Only a suggestion; nothing is applied."""
    med = []
    for s in scans:
        t = float(np.mean(s.exposure)) if s.exposure is not None else 1.0
        med.append(float(np.median(np.asarray(s.y, float) / t)) if len(s.y) else 0.0)
    out = []
    for i, n in enumerate(names):
        others = [m for j, m in enumerate(med) if j != i and m > 0]
        if _BG_NAME.search(n) or (others and 0 < med[i] < 0.01 * float(np.median(others))):
            out.append(i)
    return out


def _group(x: F, src: F, tol: float, pool: bool) -> list[list[int]]:
    """Indices pooled at one x: at most one point per scan, within ``tol`` of
    the first point of the group."""
    groups: list[list[int]] = []
    for i in range(x.size):
        g = groups[-1] if groups else None
        if pool and g and x[i] - x[g[0]] <= tol and all(src[j] != src[i] for j in g):
            g.append(i)
        else:
            groups.append([i])
    return groups


def _join(pts: list[Pts], opt: Options, tol: float) -> dict[str, F]:
    masks = []
    for i, p in enumerate(pts):
        m = np.ones(p.x.size, bool)
        if opt.overlap == "first" and i > 0:
            m &= p.x > max(float(q.x.max()) for q in pts[:i] if q.x.size)
        if opt.overlap == "last" and i < len(pts) - 1:
            m &= p.x < min(float(q.x.min()) for q in pts[i + 1 :] if q.x.size)
        masks.append(m)

    def cat(fn: Any) -> F:
        return np.concatenate(
            [
                np.asarray(fn(i, p, m), float)
                for i, (p, m) in enumerate(zip(pts, masks, strict=True))
            ],
            axis=-1,
        )

    k = cat(lambda i, p, m: (p.f * p.k0)[m])
    cols = {
        "x": cat(lambda i, p, m: p.x[m]),
        "src": cat(lambda i, p, m: np.full(int(m.sum()), i)),
        "k": k,
        "y": cat(lambda i, p, m: (p.f * p.k0 * p.y)[m]),
        "t": cat(lambda i, p, m: p.t[m]),
        "n": cat(lambda i, p, m: p.n[m]),
        "a": cat(lambda i, p, m: p.a[m]),
        "sm": cat(lambda i, p, m: (p.f * p.k0 * p.sm)[m]),
        "dx": cat(lambda i, p, m: p.dx[m]),
        "bw": cat(lambda i, p, m: (p.f * p.k0 * p.bw)[:, m]),
        "bs": cat(lambda i, p, m: p.bs[:, m]),
    }
    o = np.argsort(cols["x"], kind="stable")
    c = {n: v[..., o] for n, v in cols.items()}
    out: dict[str, list[float]] = {n: [] for n in ("x", "y", "err", "source", "nPooled", "dx")}
    for g in _group(c["x"], c["src"], tol, opt.overlap == "join"):
        ga = np.array(g)
        counted = ~np.isnan(c["n"][ga])
        tau = c["t"][ga] / (c["a"][ga] * c["k"][ga])
        om = np.zeros(ga.size)  # weight of each point on the estimate
        wsum, num = 0.0, 0.0
        if counted.any():
            ts = float(np.sum(tau[counted]))
            nsum = max(float(np.sum(c["n"][ga][counted])), 1.0)
            mc = float(np.sum(tau[counted] * c["y"][ga][counted]) / ts)
            wc = ts**2 / nsum  # 1 / var_c
            wsum, num = wsum + wc, num + wc * mc
            om[counted] = wc * tau[counted] / ts
        meas = ~counted
        if meas.any():
            wm = 1.0 / c["sm"][ga][meas] ** 2
            wsum, num = wsum + float(np.sum(wm)), num + float(np.sum(wm * c["y"][ga][meas]))
            om[meas] = wm
        om = om / wsum
        bvar = 0.0
        for j in range(c["bw"].shape[0]):
            coef = float(np.sum(om * c["bw"][j][ga]))
            if coef != 0.0:
                wgt = np.abs(om * c["bw"][j][ga])
                bvar += coef**2 * float(np.sum(wgt * c["bs"][j][ga]) / np.sum(wgt)) ** 2
        dxg = c["dx"][ga]
        fin = np.isfinite(dxg)
        # Within the group: points at one x stay at exactly that x, not a rounding step off.
        xg = c["x"][ga]
        out["x"].append(float(np.clip(np.sum(om * xg), xg.min(), xg.max())))
        out["y"].append(num / wsum)
        out["err"].append(float(np.sqrt(1.0 / wsum + bvar)))
        out["source"].append(float(c["src"][ga][int(np.argmax(om))]))
        out["nPooled"].append(float(len(g)))
        out["dx"].append(
            float(np.sum(om[fin] * dxg[fin]) / np.sum(om[fin])) if fin.any() else float("nan")
        )
    return {n: np.asarray(v, float) for n, v in out.items()}


def plateau_of(res: dict[str, F], opt: Options, notes: list[str]) -> dict[str, Any] | None:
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


@dataclass
class _Curve:
    """One curve on its way to being joined, its scans by scan key."""

    name: str
    pts: dict[int, Pts] = field(default_factory=dict)
    infos: dict[int, dict[str, Any]] = field(default_factory=dict)
    ins: dict[int, ScanInput] = field(default_factory=dict)
    index: dict[int, int] = field(default_factory=dict)  # key -> place in the curve's input list
    notes: list[str] = field(default_factory=list)
    seams: list[dict[str, Any]] = field(default_factory=list)


def _check(scans: list[ScanInput], backgrounds: list[ScanInput], opt: Options) -> None:
    if not scans:
        raise ValueError("no scans to combine")
    for s in scans:
        if s.scale is not None and not (np.isfinite(s.scale) and s.scale > 0):
            raise ValueError(f"{s.name}: the scale must be a number above 0")
    for s in [*scans, *backgrounds]:
        if s.x_unit != scans[0].x_unit:
            raise ValueError(f"{s.name} has x in {s.x_unit}, not {scans[0].x_unit}")
        if s.quantity != scans[0].quantity:
            raise ValueError(f"{s.name} is {s.quantity}, not {scans[0].quantity}")
    if opt.footprint and (opt.beam_width <= 0 or opt.sample_length <= 0):
        raise ValueError("footprint needs a beam width and a sample length")


def _load(
    name: str,
    scans: list[ScanInput],
    keys: list[int],
    backgrounds: list[ScanInput],
    opt: Options,
    may_lack: bool,
) -> _Curve:
    """``scans`` prepared, each under its key. ``may_lack``: an input with no
    point at all is a scan this curve was not measured in, and is left out."""
    cur = _Curve(name)
    for i, (key, s) in enumerate(zip(keys, scans, strict=True)):
        p, info = prepare(s, backgrounds, opt)
        if may_lack and not np.asarray(s.x).size:
            continue
        if not p.x.size:
            raise ValueError(f"{s.name} has no points left (all outside the background?)")
        cur.pts[key], cur.infos[key], cur.ins[key], cur.index[key] = p, info, s, i
    if not cur.pts:
        raise ValueError(f"{name or 'the curve'} has no points")
    return cur


def _order(curves: list[_Curve]) -> list[int]:
    """Scan keys by where each scan starts, over all its curves."""
    lo: dict[int, float] = {}
    for c in curves:
        for key, p in c.pts.items():
            lo[key] = min(lo.get(key, np.inf), float(p.x.min()))
    return sorted(sorted(lo), key=lambda k: lo[k])


def _scale(curves: list[_Curve], keys: list[int], opt: Options, shared: bool) -> None:
    """One scale per scan key, along the chain, for every curve that has it."""
    chain: dict[int, tuple[float, float]] = {}
    for k, key in enumerate(keys):
        here = [c for c in curves if key in c.pts]
        typed = {c.ins[key].scale for c in here}
        if len(typed) > 1:
            raise ValueError(f"{here[0].ins[key].name}: one scale for all cross sections, "
                             "but the typed scales differ")
        given = typed.pop()
        ferr = 0.0
        if given is not None:
            f, source = float(given), "typed"
        elif k == 0:
            f, source = 1.0, "reference"
        else:
            prev = keys[k - 1]
            both = [c for c in here if prev in c.pts]
            fitted, err, fits = fit_shared([(c.pts[prev], c.pts[key]) for c in both], opt)
            on = [c.name for c, fi in zip(both, fits, strict=True) if fi["nPairs"]]
            total = sum(fi["nPairs"] for fi in fits)
            for c, fi in zip(both, fits, strict=True):
                seam: dict[str, Any] = {
                    "between": [c.pts[prev].name, c.pts[key].name],
                    **fi, "factor": fitted, "err": err,
                }
                if shared:
                    seam["nPairs"], seam["fittedOn"] = total, on
                c.seams.append(seam)
                if fi["nSlopeDropped"]:
                    c.notes.append(
                        f"{c.pts[key].name}: {fi['nSlopeDropped']} shared points left out "
                        "(steps differ on a steep slope)."
                    )
            if fitted is None:
                f, source = 1.0, "none"
                for c in here:
                    c.notes.insert(
                        len(c.notes) - sum(n.startswith(c.pts[key].name) for n in c.notes),
                        f"{c.pts[key].name}: too few shared points above background; "
                        "scale left at 1.",
                    )
            else:
                pf, pferr = chain[prev]
                f, source = fitted, "fitted"
                ferr = f * float(np.hypot(err / f, pferr / pf))
                if shared:
                    for c in here:
                        c.notes.append(
                            f"{c.pts[key].name}: one scale for all cross sections, "
                            f"fitted on {' and '.join(on)}."
                        )
        chain[key] = (f, ferr)
        for c in here:
            p, inf = c.pts[key], c.infos[key]
            p.f, p.ferr, inf["scaleSource"] = f, ferr, source
            inf["scale"], inf["scaleErr"] = f, ferr


def _whole_chain(curves: list[_Curve], keys: list[int], out: dict[str, dict[str, Any]]) -> None:
    """The scale belongs to the SCAN: every curve reports every scan of the chain
    (``allScans``, ``scan`` = its key), every seam and the one reference, also
    where the curve has no points in a scan."""
    scans: dict[int, dict[str, Any]] = {}
    seams: dict[tuple[str, str], dict[str, Any]] = {}
    for c in curves:
        for key, inf in c.infos.items():
            scans[key] = {n: inf[n] for n in ("name", "scale", "scaleErr", "scaleSource")}
        for seam in c.seams:
            seams.setdefault((seam["between"][0], seam["between"][1]), seam)
    chain = [{"scan": k, **scans[k]} for k in keys]
    at = {(scans[a]["name"], scans[b]["name"]): i for i, (a, b) in enumerate(pairwise(keys))}
    for c in curves:
        own = {(s["between"][0], s["between"][1]): s for s in c.seams}
        out[c.name]["allScans"] = chain
        out[c.name]["reference"] = chain[0]["name"]
        out[c.name]["seams"] = [
            own.get(b) or {**seams[b], "seam": [], "nSlopeDropped": 0}
            for b in sorted(seams, key=lambda b: at.get(b, 0))
        ]


def _finish(c: _Curve, keys: list[int], opt: Options) -> dict[str, Any]:
    present = [k for k in keys if k in c.pts]
    order = [c.index[k] for k in present]
    pts = [c.pts[k] for k in present]
    infos = [c.infos[k] for k in present]
    notes = c.notes
    for p, inf in zip(pts, infos, strict=True):
        if inf["nOneSided"]:
            notes.append(
                f"{p.name}: {inf['nOneSided']} points are covered by only some of "
                "its background scans."
            )
    steps = [_step(p.x) for p in pts if _step(p.x) > 0]
    tol = 0.5 * min(steps) if steps else 0.0
    res = _join(pts, opt, tol)
    plateau = plateau_of(res, opt, notes) if opt.normalize else None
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
        "seams": c.seams,
        "reference": infos[0]["name"],
        "notes": notes,
        "nNegative": n_neg,
        "nOutsideBackground": n_out,
        "plateau": plateau,
        "scaleErrorIsCommon": True,
        "scanCurves": [
            {"name": p.name, "x": p.x.tolist(), "y": (p.f * p.k0 * p.y).tolist()} for p in pts
        ],
    }


def combine(scans: list[ScanInput], backgrounds: list[ScanInput], opt: Options) -> dict[str, Any]:
    """Join ONE curve. Raises ValueError (one sentence) when it cannot."""
    _check(scans, backgrounds, opt)
    keys = list(range(len(scans)))
    cur = _load("", scans, keys, backgrounds, opt, False)
    order = _order([cur])
    _scale([cur], order, opt, False)
    return _finish(cur, order, opt)


def combine_by_curve(
    scans: list[ScanInput], backgrounds: list[ScanInput], opt: Options
) -> dict[str, dict[str, Any]]:
    """Join each curve (e.g. ++ and --) with its own scans and backgrounds.

    With ``opt.shared_scale`` each scan (``ScanInput.scan``) gets ONE scale,
    fitted on all its curves together; the order of the scans, the reference
    scan and the chain are then the same for every curve. A curve's ``order``
    and ``source`` index its own inputs, in the order given."""
    names = list(dict.fromkeys(s.curve for s in scans))
    mine = {c: [s for s in scans if s.curve == c] for c in names}
    if not (opt.shared_scale and len(names) > 1):
        return {c: combine(mine[c], backgrounds, opt) for c in names}
    _check(scans, backgrounds, opt)
    curves = []
    for name, group in mine.items():
        keys = [s.scan for s in group]
        if any(k is None for k in keys) or len(set(keys)) != len(keys):
            raise ValueError("one scale for all cross sections needs each input to say "
                             "which scan it is, once per cross section")
        curves.append(_load(name, group, [int(k) for k in keys if k is not None],
                            backgrounds, opt, True))
    order = _order(curves)
    _scale(curves, order, opt, True)
    out = {c.name: _finish(c, order, opt) for c in curves}
    _whole_chain(curves, order, out)
    return out
