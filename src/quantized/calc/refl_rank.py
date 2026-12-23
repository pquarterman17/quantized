r"""Rank several saved fits of the SAME data: which does the data prefer, and by how much.

Pure calc layer, the second form of "do I need this?" (``calc.refl_layercheck``): the models need
not be nested (a graded layer against two slabs, three layers against four). Each saved fit is
polished from its own values, then compared with the others by the same statistic as the check,
information criteria (quick) or the evidence (thorough), and the same verdict wording per fit
against the best.

Refused, in one sentence (:class:`RankRefused`): fits whose data differ, whose points used
differ (a Q range, a mask) or whose weighting differs. An information criterion or an evidence
compares models of ONE data set; two Q ranges are two data sets and no number says which
model is better.
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

import numpy as np

from quantized.calc.refl_evidence import build, importance, laplace, likelihood_form
from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.refl_layercheck_stats import error_scale, information
from quantized.calc.refl_layercheck_verdict import CUTS
from quantized.calc.refl_model import ReflChannel

__all__ = ["RankRefused", "rank_fits", "same_data"]


class RankRefused(ValueError):
    """The fits cannot be ranked against one another; the message says why in one sentence."""


def _signature(channels: list[dict[str, Any]], weighting: str) -> list[tuple[Any, ...]]:
    sig = []
    for i, c in enumerate(channels):
        ch = ReflChannel(c, i)
        m = ch.points(weighting)
        sig.append((ch.sample, ch.spin_label, ch.q_all[m].tobytes(), ch.r_all[m].tobytes(),
                    b"" if ch.dr is None else ch.dr[m].tobytes(),
                    b"" if ch.dq is None else ch.dq[m].tobytes(), str(ch.resolution),
                    float(ch.q_all[m].min()), float(ch.q_all[m].max()), int(m.sum())))
    return sorted(sig, key=lambda s: (s[0], str(s[1]), s[7], s[8]))


def same_data(a: dict[str, Any], b: dict[str, Any]) -> str | None:
    """None when two saved fits used the same data, else why not (one sentence)."""
    if a["weighting"] != b["weighting"]:
        return (f"{a['name']} was fitted with {a['weighting']} weighting and {b['name']} with "
                f"{b['weighting']}: their objectives are not on one scale")
    sa, sb = _signature(a["channels"], a["weighting"]), _signature(b["channels"], b["weighting"])
    if len(sa) != len(sb):
        return (f"{a['name']} has {len(sa)} curve(s) and {b['name']} has {len(sb)}: they were "
                "not fitted to the same data")
    for x, y in zip(sa, sb, strict=True):
        if (x[7], x[8]) != (y[7], y[8]):
            return (f"{a['name']} and {b['name']} use different Q ranges ({x[7]:.4g} to "
                    f"{x[8]:.4g} against {y[7]:.4g} to {y[8]:.4g}): refit one with the other's "
                    "range first")
        if x[9] != y[9]:
            return f"{a['name']} and {b['name']} use different numbers of points"
        if x[:7] != y[:7]:
            return f"{a['name']} and {b['name']} were fitted to different data"
    return None


def rank_fits(fits: list[dict[str, Any]], *, thorough: bool = False, seed: int = 0,
              max_nfev: int = 200, abort_check: Callable[[], bool] | None = None,
              progress: Callable[[float, str], None] | None = None) -> dict[str, Any]:
    """``fits``: dicts with ``name``, ``parameters``, ``channels``, ``weighting`` (and
    ``graded``, ``repeats``). Returns the models best first with the differences to the best."""
    t0 = time.monotonic()
    if len(fits) < 2:
        raise RankRefused("ranking needs at least two saved fits")
    names = [str(f["name"]) for f in fits]
    if len(set(names)) != len(names):
        raise RankRefused("the saved fits need different names")
    for f in fits[1:]:
        why = same_data(fits[0], f)
        if why:
            raise RankRefused(why)
    weighting = fits[0]["weighting"]
    done: list[dict[str, Any]] = []
    for i, f in enumerate(fits):
        if progress:
            progress(0.8 * i / len(fits), f"fitting {f['name']}")
        res = fit_reflectivity(f["parameters"], f["channels"], weighting=weighting,
                               graded=f.get("graded"), repeats=f.get("repeats"),
                               max_nfev=max_nfev, abort_check=abort_check)
        done.append(res)
    n = int(done[0]["n_points"])
    obj = [float(r["chi2"] if r["chi2"] is not None else r["sum_sq_log"]) for r in done]
    k = [int(r["n_free"]) for r in done]
    best_fit = int(np.argmin([o / max(n - kk, 1) for o, kk in zip(obj, k, strict=True)]))
    scale = error_scale(obj[best_fit], n, k[best_fit], weighting)
    form = scale["form"]
    infos = [information(obj[i], k[i], obj[best_fit], k[best_fit], n, form)
             for i in range(len(fits))]
    bic = [infos[i]["full"]["bic"] for i in range(len(fits))]
    aicc = [infos[i]["full"]["aicc"] for i in range(len(fits))]
    stat, kind = [-b / 2.0 for b in bic], "quick"
    ev: list[dict[str, Any] | None] = [None] * len(fits)
    if thorough:
        out: list[dict[str, Any]] = []
        for i, f in enumerate(fits):
            if progress:
                progress(0.8 + 0.2 * i / len(fits), f"the evidence of {f['name']}")
            got = {p["name"]: float(p["value"]) for p in done[i]["parameters"]}
            pars = [{**p, "value": got.get(str(p["name"]), p["value"])} for p in f["parameters"]]
            m = build(pars, f["channels"], weighting=weighting, graded=f.get("graded"),
                      repeats=f.get("repeats"), form=form)
            lap = laplace(m, m.x0)
            imp = importance(m, m.x0, seed=seed + i) if m.dim else lap
            out.append({"log_z": imp.log_z, "log_z_err": imp.log_z_err, "method": imp.method,
                        "laplace": lap.log_z, "ess": imp.ess})
        ev = [*out]
        stat, kind = [o["log_z"] for o in out], "thorough"
    top = float(max(stat))
    cuts = CUTS[kind]
    rows = []
    for i in range(len(fits)):
        d = top - stat[i]
        if not scale["judge"]:
            state = "cannot_tell"
        elif d >= cuts["support"]:
            state = "worse"
        else:
            state = "best" if d == 0 else "indistinguishable"
        rows.append({"name": names[i], "objective": obj[i], "n_free": k[i], "n_points": n,
                     "reduced": obj[i] / max(n - k[i], 1), "bic": bic[i], "aicc": aicc[i],
                     "evidence": ev[i], "statistic": stat[i], "behind_best": d, "state": state,
                     "weight": math.exp(-d), "converged": bool(done[i]["success"]),
                     "strength": None if state != "worse" else (
                         "strong" if d >= cuts["strong"] else "clear")})
    rows.sort(key=lambda r: -r["statistic"])
    total = sum(r["weight"] for r in rows)
    for r in rows:
        r["weight"] /= total
    warnings = [scale["note"]] if scale["note"] else []
    warnings += [f"{r['name']} did not converge: its place is only as good as its fit"
                 for r in rows if not r["converged"]]
    return {"kind": kind, "form": form, "error_scale": scale, "ranking": rows,
            "warnings": warnings, "seconds": time.monotonic() - t0,
            "likelihood_form": likelihood_form(scale["reduced"] or 1.0, n, weighting)}
