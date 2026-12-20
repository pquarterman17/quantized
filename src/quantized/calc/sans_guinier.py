"""Guinier analysis of small-angle scattering: radius of gyration and I(0).

Pure calc layer (no fastapi / pydantic). The three classic Guinier forms, each a
straight line in ``Q^2``:

=======  ====================  ==========================  ==================
form     plotted               slope                       size reported
=======  ====================  ==========================  ==================
sphere   ``ln I``              ``-Rg^2 / 3``               Rg (globular)
rod      ``ln(Q I)``           ``-Rc^2 / 2``               Rc (cross-section)
disc     ``ln(Q^2 I)``         ``-Rt^2``                   Rt (thickness)
=======  ====================  ==========================  ==================

The fit is a weighted straight line (weights from ``dI``; an unweighted line
when there are no errors). The limit on ``Q * size`` at the upper end of the
range is the usual rule of thumb, 1.3 for a globular particle and 1.0 for the
rod and disc forms; a range past it is flagged, never silently accepted. A
curvature test (a ``Q^4`` term) and a low-Q upturn test are run on every range.

Slit-smeared data (a ``dQl`` column) are refused by the route: a slit changes
the shape of the curve and this module does not desmear.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["FORMS", "GuinierForm", "guinier_fit", "valid_points"]

F64 = NDArray[np.float64]

MIN_POINTS = 5
AUTO_MIN_POINTS = 6
CURVATURE_T = 3.0
AUTO_LIMIT_FRACTION = 0.77
CURVATURE_MIN_EFFECT = 0.01  # ln I; a curvature smaller than this is real but harmless


@dataclass(frozen=True)
class GuinierForm:
    name: str
    limit: float  # largest sensible Q * size at the top of the range
    size_name: str  # what the fitted radius is called
    intercept_name: str  # what exp(intercept) is called


FORMS: dict[str, GuinierForm] = {
    "sphere": GuinierForm("sphere", 1.3, "Rg", "I(0)"),
    "rod": GuinierForm("rod", 1.0, "Rc", "Q·I at Q = 0"),
    "disc": GuinierForm("disc", 1.0, "Rt", "Q²·I at Q = 0"),
}


def valid_points(q: F64, i: F64, di: F64 | None) -> NDArray[np.bool_]:
    """Points that can go on a log plot: finite, ``Q > 0``, ``I > 0`` (and ``dI > 0``)."""
    ok = np.isfinite(q) & np.isfinite(i) & (q > 0) & (i > 0)
    if di is not None:
        ok &= np.isfinite(di) & (di > 0)
    return ok


def _transform(form: str, q: F64, i: F64) -> tuple[F64, F64]:
    x = q * q
    if form == "sphere":
        return x, np.log(i)
    if form == "rod":
        return x, np.log(q * i)
    return x, np.log(q * q * i)


def _line(x: F64, y: F64, sy: F64 | None) -> dict[str, Any]:
    """Weighted straight line ``y = a + b x`` with covariance and fit quality."""
    n = x.size
    w = np.ones(n) if sy is None else 1.0 / (sy * sy)
    sw = w.sum()
    xm = (w * x).sum() / sw
    sxx = (w * (x - xm) ** 2).sum()
    if not sxx > 0:
        raise ValueError("the range has no spread in Q")
    b = (w * (x - xm) * y).sum() / sxx
    a = (w * y).sum() / sw - b * xm
    res = y - (a + b * x)
    chi2 = float((w * res * res).sum())
    dof = n - 2
    s2 = 1.0 if sy is not None else chi2 / dof if dof > 0 else float("nan")
    var_b = s2 / sxx
    var_a = s2 * (1.0 / sw + xm * xm / sxx)
    chi2_red = chi2 / dof if dof > 0 else float("nan")
    tot = float((w * (y - (w * y).sum() / sw) ** 2).sum())
    return {
        "a": float(a),
        "b": float(b),
        "sa": math.sqrt(var_a),
        "sb": math.sqrt(var_b),
        "chi2_red": chi2_red if sy is not None else None,
        "rms": math.sqrt(float((res * res).mean())),
        "r2": 1.0 - chi2 / tot if tot > 0 else float("nan"),
        "res": res,
        "w": w,
        "s2": s2,
        "n": n,
    }


def _curvature_t(x: F64, y: F64, sy: F64 | None) -> tuple[float, float]:
    """(t value, size in ln I) of the ``x^2`` term of a weighted quadratic through the range.

    The size is the largest the term gets inside the range; a term that is significant but
    below 1 % of the intensity does not make the range unusable."""
    n = x.size
    nan = (float("nan"), 0.0)
    if n < 5:
        return nan
    xc = x - x.mean()
    design = np.column_stack([np.ones(n), xc, xc * xc])
    w = np.ones(n) if sy is None else 1.0 / (sy * sy)
    wd = design * w[:, None]
    try:
        cov = np.linalg.inv(design.T @ wd)
    except np.linalg.LinAlgError:
        return nan
    beta = cov @ (wd.T @ y)
    res = y - design @ beta
    s2 = 1.0 if sy is not None else float((w * res * res).sum()) / (n - 3)
    se = math.sqrt(max(s2 * cov[2, 2], 0.0))
    effect = float(abs(beta[2]) * np.max(xc * xc))
    return (float(beta[2] / se) if se > 0 else float("nan")), effect


def _upturn(res: F64, sy: F64 | None, rms: float) -> tuple[bool, float]:
    """Do the lowest-Q points sit above the line? (a low-Q upturn: aggregates, a structure peak
    at tiny Q)."""
    k = max(3, res.size // 4)
    sigma = sy[:k] if sy is not None else np.full(k, max(rms, 1e-300))
    z = float(np.mean(res[:k] / sigma) * math.sqrt(k))
    return z > 2.5, z


def _size(form: str, b: float, sb: float) -> tuple[float, float]:
    """Radius and its error from the slope (nan when the slope is not negative)."""
    if b >= 0:
        return float("nan"), float("nan")
    k = {"sphere": 3.0, "rod": 2.0, "disc": 1.0}[form]
    r = math.sqrt(-k * b)
    return r, k * sb / (2.0 * r)


def _assess(form: str, q: F64, i: F64, di: F64 | None, lo: int, hi: int) -> dict[str, Any]:
    qs, i_s = q[lo:hi], i[lo:hi]
    sy = None if di is None else di[lo:hi] / i_s
    x, y = _transform(form, qs, i_s)
    ln = _line(x, y, sy)
    size, size_err = _size(form, ln["b"], ln["sb"])
    out: dict[str, Any] = {"line": ln, "size": size, "size_err": size_err, "x": x, "y": y, "sy": sy}
    out["curv_t"], out["curv_effect"] = _curvature_t(x, y, sy)
    out["upturn"], out["upturn_z"] = _upturn(ln["res"], sy, ln["rms"])
    out["qr_max"] = float(qs[-1] * size) if size == size else float("nan")
    out["qr_min"] = float(qs[0] * size) if size == size else float("nan")
    return out


def _problems(a: dict[str, Any]) -> list[str]:
    """What is wrong with a range, in words: curvature, a low-Q upturn, a poor fit (empty = ok)."""
    found: list[str] = []
    if (
        a["curv_t"] == a["curv_t"]
        and abs(a["curv_t"]) > CURVATURE_T
        and a["curv_effect"] > CURVATURE_MIN_EFFECT
    ):
        found.append("the points curve away from a straight line")
    if a["upturn"]:
        found.append("the lowest points sit above the line (an upturn)")
    c2 = a["line"]["chi2_red"]
    if c2 is not None and c2 > 2.5:
        found.append(f"reduced chi-squared is {c2:.1f}")
    return found


def _skip_note(form: str, q: F64, i: F64, di: F64 | None, lo: int, hi: int) -> str:
    """Why the automatic range does not start at the lowest point: what the chosen range avoids."""
    try:
        reasons = _problems(_assess(form, q, i, di, 0, hi))
    except ValueError:
        reasons = []
    if reasons:
        return f"The {lo} lowest-Q point(s) were left out: with them in, {' and '.join(reasons)}."
    return (
        f"The {lo} lowest-Q point(s) were left out because a range that starts there "
        "holds more points that lie on one line."
    )


def _auto_window(form: str, q: F64, i: F64, di: F64 | None) -> tuple[int, int, int]:
    """Longest range that is straight and stays under the Q*size limit; returns (lo, hi,
    skipped)."""
    n = q.size
    limit = (
        FORMS[form].limit * AUTO_LIMIT_FRACTION
    )  # the automatic range keeps clear of the rule-of-thumb limit
    best: tuple[int, int, int] | None = None
    best_score = -1.0
    max_start = max(0, min(n // 3, n - 2 * AUTO_MIN_POINTS, 45))
    starts = [*range(0, min(max_start, 10) + 1), *range(12, max_start + 1, 2)]
    for lo in starts:
        # A first guess of the size from a short window bounds how far up the range can go.
        try:
            first = _assess(form, q, i, di, lo, min(n, lo + 2 * AUTO_MIN_POINTS))
        except ValueError:
            continue
        top = n
        if first["size"] == first["size"] and first["size"] > 0:
            top = int(np.searchsorted(q, 1.6 * limit / first["size"], side="right"))
        top = max(min(top, n), lo + AUTO_MIN_POINTS)
        for hi in range(top, lo + AUTO_MIN_POINTS - 1, -1):
            try:
                a = _assess(form, q, i, di, lo, hi)
            except ValueError:
                continue
            if not a["size"] == a["size"] or a["qr_max"] > limit:
                continue
            if a["qr_min"] > 1.0:  # the range starts too far out to see the plateau
                break
            if _problems(a):
                continue
            score = float(hi - lo) - 0.25 * lo  # many points, preferring to start at the lowest Q
            if score > best_score:
                best, best_score = (lo, hi, lo), score
            break  # the longest valid range for this start
    if best is None:
        raise ValueError(
            "no stretch of the data is straight below the Q times size limit; give the range"
            " by hand"
            " or check the low-Q points"
        )
    return best


def guinier_fit(
    q: F64,
    i: F64,
    di: F64 | None = None,
    form: str = "sphere",
    q_min: float | None = None,
    q_max: float | None = None,
    auto: bool = False,
) -> dict[str, Any]:
    """Fit a Guinier line to ``I(Q)``.

    ``q_min`` / ``q_max`` pick the range by hand (inclusive); ``auto=True`` searches for it.
    Q and I are in any one consistent set of units; the size comes back in 1/(Q unit).
    The result carries the indices into the INPUT arrays (``index_first`` .. ``index_last``).
    """
    if form not in FORMS:
        raise ValueError(f"unknown Guinier form: {form}")
    q = np.asarray(q, dtype=float)
    i = np.asarray(i, dtype=float)
    d = None if di is None else np.asarray(di, dtype=float)
    if q.shape != i.shape or (d is not None and d.shape != q.shape):
        raise ValueError("q, I and dI must have the same length")
    ok = valid_points(q, i, d)
    idx = np.flatnonzero(ok)
    if idx.size < MIN_POINTS:
        raise ValueError(
            f"only {idx.size} usable points (Q > 0, I > 0); a Guinier fit needs at least "
            f"{MIN_POINTS}"
        )
    order = np.argsort(q[idx], kind="stable")
    idx = idx[order]
    qv, iv = q[idx], i[idx]
    dv = None if d is None else d[idx]
    notes: list[str] = []
    skipped = 0
    if auto:
        sel = np.ones(qv.size, dtype=bool)
        if q_min is not None:
            sel &= qv >= q_min
        if q_max is not None:
            sel &= qv <= q_max
        sub = np.flatnonzero(sel)
        if sub.size < AUTO_MIN_POINTS:
            raise ValueError("too few points inside the given Q limits for an automatic range")
        base = int(sub[0])
        lo, hi, skipped = _auto_window(form, qv[sub], iv[sub], None if dv is None else dv[sub])
        lo, hi = lo + base, hi + base
        if skipped:
            sd = None if dv is None else dv[sub]
            notes.append(_skip_note(form, qv[sub], iv[sub], sd, skipped, hi - base))
    else:
        sel = np.ones(qv.size, dtype=bool)
        if q_min is not None:
            sel &= qv >= q_min
        if q_max is not None:
            sel &= qv <= q_max
        sub = np.flatnonzero(sel)
        if sub.size < MIN_POINTS:
            raise ValueError(
                f"only {sub.size} points inside the range; a Guinier fit needs at least "
                f"{MIN_POINTS}"
            )
        lo, hi = int(sub[0]), int(sub[-1]) + 1
    a = _assess(form, qv, iv, dv, lo, hi)
    ln = a["line"]
    spec = FORMS[form]
    warnings: list[str] = []
    if not a["size"] == a["size"]:
        warnings.append(
            "The slope is not negative, so there is no radius. The range is not a Guinier region."
        )
    if a["qr_max"] == a["qr_max"] and a["qr_max"] > spec.limit:
        warnings.append(
            f"Q·{spec.size_name} is {a['qr_max']:.2f} at the top of the range, over the usual "
            f"limit of {spec.limit:g}"
            f" for the {form} form. Lower the upper Q."
        )
    if (
        a["curv_t"] == a["curv_t"]
        and abs(a["curv_t"]) > CURVATURE_T
        and a["curv_effect"] > CURVATURE_MIN_EFFECT
    ):
        warnings.append(
            "The points curve away from a straight line in this range (the Q⁴ term is significant)."
        )
    if a["upturn"]:
        warnings.append(
            "The lowest-Q points sit above the line, an upturn that can come from clusters or a "
            "large structure. Start the range higher."
        )
    if a["qr_min"] == a["qr_min"] and a["qr_min"] > 1.0:
        warnings.append(
            f"The range starts at Q·{spec.size_name} = {a['qr_min']:.2f}, so it does not reach "
            f"the plateau and I(0) is an extrapolation."
        )
    if ln["n"] < 8:
        warnings.append(f"Only {ln['n']} points in the range.")
    c2 = ln["chi2_red"]
    scale = math.sqrt(max(1.0, c2)) if c2 is not None and c2 == c2 else 1.0
    if c2 is not None and c2 > 2.0:
        warnings.append(
            f"Reduced χ² is {c2:.1f}: the line does not fit within the errors, or the errors are "
            f"too small."
        )
    size, size_err = a["size"], a["size_err"]
    i0 = math.exp(ln["a"])
    first = int(idx[lo])
    last = int(idx[hi - 1])
    res = ln["res"]
    sy = a["sy"]
    return {
        "form": form,
        "size_name": spec.size_name,
        "intercept_name": spec.intercept_name,
        "size": size,
        "size_err": size_err,
        "size_err_scaled": size_err * scale,
        "i0": i0,
        "i0_err": i0 * ln["sa"],
        "i0_err_scaled": i0 * ln["sa"] * scale,
        "slope": ln["b"],
        "slope_err": ln["sb"],
        "intercept": ln["a"],
        "intercept_err": ln["sa"],
        "q_first": float(qv[lo]),
        "q_last": float(qv[hi - 1]),
        "qsize_min": a["qr_min"],
        "qsize_max": a["qr_max"],
        "qsize_limit": spec.limit,
        "over_limit": bool(a["qr_max"] == a["qr_max"] and a["qr_max"] > spec.limit),
        "n_points": int(ln["n"]),
        "index_first": first,
        "index_last": last,
        "used_indices": [int(k) for k in idx[lo:hi]],
        "chi2_red": c2,
        "r2": ln["r2"],
        "weighted": di is not None,
        "curvature_t": a["curv_t"] if a["curv_t"] == a["curv_t"] else None,
        "upturn": bool(a["upturn"]),
        "auto": bool(auto),
        "points_skipped_low_q": int(skipped),
        "x": [float(v) for v in a["x"]],
        "y": [float(v) for v in a["y"]],
        "y_err": None if sy is None else [float(v) for v in sy],
        "residuals": [float(v) for v in (res if sy is None else res / sy)],
        "warnings": warnings,
        "notes": notes,
        "thickness": size * math.sqrt(12.0) if form == "disc" and size == size else None,
        "radius_uniform": (
            size * math.sqrt(5.0 / 3.0)
            if form == "sphere"
            else size * math.sqrt(2.0)
            if form == "rod"
            else None
        )
        if size == size
        else None,
    }
