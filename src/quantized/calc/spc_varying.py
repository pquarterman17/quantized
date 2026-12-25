"""X-bar/R and X-bar/S charts for UNEQUAL subgroup sizes, and Phase I / Phase II limits.

Convention (Montgomery, *Introduction to Statistical Quality Control*, Ch. 6,
"variable sample size": per-subgroup limits, A2/A3, B3/B4, D3/D4 looked up at each
subgroup's own n_i; Minitab and JMP document the same per-point-limit scheme).

Estimator (one sigma-hat, every limit a function of it and n_i), with w_i = n_i - 1
over the subgroups that have n_i >= 2:

* X-bar/S:  sigma_hat = sum w_i (s_i / c4(n_i)) / sum w_i
* X-bar/R:  sigma_hat = sum w_i (R_i / d2(n_i)) / sum w_i
* centre   x_dd = sum n_i xbar_i / sum n_i   (weighted by subgroup size)

Each term s_i/c4(n_i) or R_i/d2(n_i) is an unbiased estimate of sigma, so the
weighted mean is too, and for EQUAL sizes it reduces exactly to the existing
s-bar/c4 or R-bar/d2 (this module is nevertheless only used when sizes differ or a
baseline is in play; equal-size data keep ``spc_charts._xbar`` byte for byte).
This differs from Montgomery's pooled s-bar = sqrt(sum (n_i-1) s_i^2 / sum (n_i-1)),
which is biased low by c4 and does not reduce to s-bar/c4; the unbiased form is
chosen deliberately.

Limits at subgroup i (3 sigma of the plotted statistic):

* X-bar:   x_dd +/- 3 sigma_hat / sqrt(n_i)   (= A2(n_i) d2(n_i) sigma_hat
  = A3(n_i) c4(n_i) sigma_hat)
* S chart: centre c4(n_i) sigma_hat, limits B3(n_i), B4(n_i) times that centre
* R chart: centre d2(n_i) sigma_hat, limits D3(n_i), D4(n_i) times that centre

Constants are ``calc.spc_constants`` (published table n = 2..25, gamma/Montgomery
Appendix VI), so a subgroup of size n has the same constants here as in the
equal-size path. Missing observations are dropped from their subgroup (n_i is
reduced; a subgroup left empty is removed and listed). A SINGLETON subgroup
(n_i = 1) has no s or R: it is excluded from the dispersion estimate and its
dispersion point is blank (null), and its X-bar point is plotted against
x_dd +/- 3 sigma_hat (the limit formula needs only sigma_hat, not a constant).

Phase I / II: ``baseline = (start, stop)`` computes sigma_hat and x_dd from the
subgroups ``start <= i < stop`` ONLY and freezes them as a limit set
(``limit_set``); the limits are then applied unchanged to every subgroup. With
``frozen`` a previously frozen set is applied and nothing is recomputed. Phase
labels: ``before`` (< start), ``I`` (baseline), ``II`` (>= stop); an applied frozen
set labels every point ``II``. Run rules never chain across a phase boundary: each
phase is evaluated on its own and the indices merged. Rules 2-4 use the per-point
sigma (``sigma_hat / sqrt(n_i)``) so the zones follow the varying limits; rules 5-8
are not meaningful against varying limits on the dispersion panels (only rule 1 is
applied there, as in the equal-size chart).
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from quantized.calc import spc_constants as K
from quantized.calc.spc_rules import check_rules

MIN_BASELINE = 2
LIMIT_SET_VERSION = 1
# Version 2 is version 1 plus the measured column; the caller states what it applies the set to.
NAMED_LIMIT_SET_VERSION = 2

_ESTIMATOR = {
    "xbar-s": "sigma_hat = sum (n_i-1) s_i/c4(n_i) / sum (n_i-1)",
    "xbar-r": "sigma_hat = sum (n_i-1) R_i/d2(n_i) / sum (n_i-1)",
}


def clean_subgroups(
    subgroups: list[list[float | None]],
) -> tuple[list[np.ndarray], list[int], int]:
    """Drop missing (None / NaN) observations within each subgroup.

    Returns ``(groups, kept_positions, n_missing)``; a subgroup that ends up empty is
    removed (its position is absent from ``kept_positions``). Infinite values are refused.
    """
    groups: list[np.ndarray] = []
    kept: list[int] = []
    missing = 0
    for pos, g in enumerate(subgroups):
        raw = np.asarray([math.nan if v is None else v for v in g], dtype=float)
        if raw.ndim != 1 or np.any(np.isinf(raw)):
            raise ValueError("subgroups must be flat lists of finite numbers (or blank)")
        ok = ~np.isnan(raw)
        missing += int(np.sum(~ok))
        if ok.any():
            groups.append(raw[ok])
            kept.append(pos)
    return groups, kept, missing


def needs_varying(groups: list[np.ndarray], baseline: Any, frozen: Any) -> bool:
    return baseline is not None or frozen is not None or len({len(g) for g in groups}) != 1


def _const(chart: str, n: int) -> tuple[float, float, float]:
    """(centre factor, lower factor, upper factor) of the dispersion chart at size n."""
    if chart == "xbar-s":
        return K.c4(n), K.b3(n), K.b4(n)
    return K.d2(n), K.d3_lower(n), K.d4_upper(n)


def _estimate(
    chart: str, n: np.ndarray, disp: np.ndarray, xbar: np.ndarray
) -> tuple[float, float, float]:
    use = n >= 2
    if not use.any():
        raise ValueError(
            "every subgroup is a single observation: sigma cannot be estimated "
            "(use the individuals chart)"
        )
    w = n[use] - 1.0
    unb = np.array([_const(chart, int(k))[0] for k in n[use]])
    sigma = float(np.sum(w * disp[use] / unb) / np.sum(w))
    center = float(np.sum(n * xbar) / np.sum(n))
    dmean = float(np.mean(disp[use]))
    return center, sigma, dmean


def _phases(k: int, start: int, stop: int | None) -> list[str]:
    if stop is None:
        return ["II"] * k
    return ["before"] * start + ["I"] * (stop - start) + ["II"] * (k - stop)


def _segments(phases: list[str] | None, k: int) -> list[tuple[int, int]]:
    if phases is None:
        return [(0, k)]
    out, a = [], 0
    for i in range(1, k + 1):
        if i == k or phases[i] != phases[a]:
            out.append((a, i))
            a = i
    return out


def _panel(
    name: str,
    y: np.ndarray,
    center: np.ndarray,
    ucl: np.ndarray,
    lcl: np.ndarray,
    sigma: np.ndarray,
    rules: list[str],
    run_length: int,
    phases: list[str] | None,
    full_rules: bool,
) -> dict[str, Any]:
    """One panel. Rules run per phase segment (never chaining across a boundary).

    The X-bar panel has one centre (full rule set). The dispersion panel's centre
    varies with n_i, so only rule 1 applies and is evaluated on ``y - centre``.
    """
    rule_ids = list(dict.fromkeys(r for r in rules if r == "we1" or full_rules))
    merged: dict[str, dict[str, Any]] = {}
    for a, b in _segments(phases, len(y)):
        if full_rules:
            vals, c0 = y[a:b], float(center[a])
        else:
            vals, c0 = y[a:b] - center[a:b], 0.0
        for v in check_rules(vals, c0, sigma[a:b], rule_ids, run_length):
            slot = merged.setdefault(
                v["rule"], {"rule": v["rule"], "label": v["label"], "indices": []}
            )
            slot["indices"].extend(a + i for i in v["indices"])
    viol = [merged[r] for r in rule_ids if r in merged]
    flagged = sorted({i for v in viol for i in v["indices"]})
    with np.errstate(invalid="ignore"):
        beyond = [i for i in range(len(y)) if y[i] > ucl[i] or y[i] < lcl[i]]
    out: dict[str, Any] = {
        "name": name,
        "values": y.tolist(),
        "center": float(np.nanmean(center)),
        "ucl": ucl.tolist(),
        "lcl": lcl.tolist(),
        "beyond_limits": beyond,
        "violations": viol,
        "flagged": flagged,
    }
    if not full_rules:
        out["center_line"] = center.tolist()
    return out


def _check_frozen(frozen: dict[str, Any], chart: str) -> tuple[float, float]:
    version = frozen.get("version")
    if version not in (LIMIT_SET_VERSION, NAMED_LIMIT_SET_VERSION):
        raise ValueError("unknown frozen limit-set version")
    if version == NAMED_LIMIT_SET_VERSION and not (
        isinstance(frozen.get("measured"), dict) and isinstance(frozen.get("applied_to"), dict)
    ):
        raise ValueError(
            "a version 2 limit set must say what was measured and what it is applied to"
        )
    if frozen.get("chart") != chart:
        raise ValueError(
            f"the frozen limit set is for the {frozen.get('chart')!r} chart, not {chart!r}"
        )
    try:
        c, s = float(frozen["center"]), float(frozen["sigma_hat"])
    except (KeyError, TypeError, ValueError) as exc:
        raise ValueError("the frozen limit set lacks a numeric center and sigma_hat") from exc
    if not (math.isfinite(c) and math.isfinite(s) and s > 0):
        raise ValueError("the frozen limit set needs a finite center and a positive sigma_hat")
    return c, s


def xbar_varying(
    chart: str,
    groups: list[np.ndarray],
    kept: list[int],
    n_missing: int,
    n_input: int,
    rules: list[str],
    run_length: int,
    *,
    baseline: list[int] | None = None,
    frozen: dict[str, Any] | None = None,
    source: dict[str, Any] | None = None,
    revision: int = 1,
) -> dict[str, Any]:
    if baseline is not None and frozen is not None:
        raise ValueError("give a baseline range to compute limits OR a frozen limit set, not both")
    k = len(groups)
    if k < (1 if frozen is not None else 2):
        raise ValueError("need at least 2 subgroups")
    n = np.array([len(g) for g in groups], dtype=float)
    if n.max() > K.N_MAX:
        raise ValueError(
            f"subgroup size {int(n.max())} is outside the published constants table "
            f"({K.N_MIN}..{K.N_MAX}); split or aggregate the subgroups"
        )
    xbar = np.array([g.mean() for g in groups])
    two = n >= 2
    disp = np.full(k, np.nan)
    for i, g in enumerate(groups):
        if two[i]:
            ptp = float(g.max() - g.min())
            disp[i] = ptp if chart == "xbar-r" else float(K.row_std(g[None, :])[0])

    start, stop = 0, k
    if frozen is not None:
        center, sigma = _check_frozen(frozen, chart)
        dmean = float(frozen.get("dispersion_mean", math.nan))
        limit_set = dict(frozen)
        mode = "frozen"
    else:
        if baseline is not None:
            if len(baseline) != 2:
                raise ValueError("baseline must be [start, stop) subgroup positions")
            pos = {p: j for j, p in enumerate(kept)}  # input position -> cleaned index
            lo = [j for p, j in pos.items() if baseline[0] <= p < baseline[1]]
            if not (0 <= baseline[0] < baseline[1] <= n_input) or len(lo) < MIN_BASELINE:
                raise ValueError(
                    f"the baseline must cover at least {MIN_BASELINE} non-empty subgroups "
                    f"inside 0..{n_input}"
                )
            start, stop = min(lo), max(lo) + 1
            sel = np.zeros(k, dtype=bool)
            sel[start:stop] = True
        else:
            sel = np.ones(k, bool)
        center, sigma, dmean = _estimate(chart, n[sel], disp[sel], xbar[sel])
        if sigma <= 0:
            raise ValueError("the estimated sigma is 0: the baseline has no within-subgroup spread")
        mode = "baseline" if baseline is not None else "computed"
        limit_set = {
            "version": LIMIT_SET_VERSION,
            "revision": int(revision),
            "chart": chart,
            "center": center,
            "sigma_hat": sigma,
            "dispersion_mean": dmean,
            "estimator": _ESTIMATOR[chart],
            "limits": "X-bar: center +/- 3 sigma_hat/sqrt(n_i); "
            + (
                "S: c4(n_i) sigma_hat x B3/B4(n_i)"
                if chart == "xbar-s"
                else "R: d2(n_i) sigma_hat x D3/D4(n_i)"
            ),
            "constants": "calc.spc_constants, published table n=2..25",
            "baseline": {
                "start": int(kept[start]),
                "stop": int(kept[stop - 1]) + 1,
                "n_subgroups": int(stop - start),
                "subgroup_sizes": [int(v) for v in n[start:stop]],
            }
            if baseline is not None
            else None,
            "source": dict(source or {}),
        }

    phases = None if mode == "computed" else _phases(k, start, None if mode == "frozen" else stop)
    half = 3.0 * sigma / np.sqrt(n)
    xb_ucl, xb_lcl = center + half, center - half
    cl = np.full(k, np.nan)
    d_lo = np.full(k, np.nan)
    d_hi = np.full(k, np.nan)
    for j in map(int, np.flatnonzero(two)):
        f, lo_f, hi_f = _const(chart, int(n[j]))
        cl[j] = f * sigma
        d_lo[j], d_hi[j] = lo_f * cl[j], hi_f * cl[j]
    panels = [
        _panel(
            "X-bar",
            xbar,
            np.full(k, center),
            xb_ucl,
            xb_lcl,
            sigma / np.sqrt(n),
            rules,
            run_length,
            phases,
            True,
        ),
        _panel(
            "R" if chart == "xbar-r" else "S",
            disp,
            cl,
            d_hi,
            d_lo,
            (d_hi - cl) / 3.0,
            rules,
            run_length,
            phases,
            False,
        ),
    ]
    out_n = len({(p["name"], i) for p in panels for i in p["flagged"] + p["beyond_limits"]})
    return {
        "chart": chart,
        "n_subgroups": k,
        "subgroup_size": float(n.mean()),
        "subgroup_sizes": [int(v) for v in n],
        "subgroup_index": [int(p) for p in kept],
        "panels": panels,
        "sigma_within": sigma,
        "grand_mean": center,
        "dispersion_mean": None if not math.isfinite(dmean) else dmean,
        "constants": None,
        "constants_by_n": {
            str(int(v)): K.published_constants(int(v)) for v in sorted(set(n[two].tolist()))
        },
        "out_of_control": out_n,
        "limits_mode": mode,
        "phases": phases,
        "limit_set": limit_set,
        "singleton_subgroups": [int(i) for i in np.flatnonzero(~two)],
        "missing_observations": n_missing,
    }
