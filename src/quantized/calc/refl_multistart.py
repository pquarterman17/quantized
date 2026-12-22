r"""Multi-start reflectivity fit: try several starting points, report honestly.

Pure calc layer. A reflectivity fit is a LOCAL search (``calc.refl_fit``): the
thickness landscape has one minimum per fringe order, so a start far from the
truth can end in a wrong one that the optimiser reports as converged. This
module runs :func:`quantized.calc.refl_fit.fit_reflectivity` from the user's
starting values plus ``starts - 1`` further points drawn uniformly (seeded)
inside the free parameters' ``[min, max]`` bounds, then reports

* the best fit (its full result, as ``fit_reflectivity`` returns it),
* how many starts reached it,
* every other distinct minimum, with its chi-squared difference ``delta_chi2``
  to the best, flagging those the data cannot tell apart from it.

It never chooses silently: when another clearly different solution fits about
as well, ``multistart.ambiguous`` is true, a warning lists them, and the
best-by-chi2 fit is still returned (so the caller has a value) but labelled
ambiguous.

"About as well": ``delta_chi2 <= equivalent_delta(n_free)``, the chi2 rise
that bounds the 99.73 % (3-sigma) JOINT confidence region of ``n_free``
parameters (``chi2.isf(0.0027, n_free)``: 9.0 for one parameter, ~22 for nine).
A second minimum inside that rise cannot be rejected by the data at 3 sigma.
With ``log`` weighting there is no chi-square; the residual variance of the
best fit stands in for the unit sigma (``delta = (obj - best) * dof / best``).

Two minima are the SAME solution when no free parameter differs by more than
``SAME_SPAN`` (2 %) of its bound span.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.special import gammainccinv

from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.refl_fit import fit_reflectivity, residual_function
from quantized.calc.refl_fit_verdict import fit_verdict
from quantized.calc.refl_model import ReflParams

__all__ = ["MAX_STARTS", "SAME_SPAN", "equivalent_delta", "multistart_reflectivity", "start_values"]

MAX_STARTS = 24
SAME_SPAN = 0.02
SEPARATION = 0.05  # starts closer than this (bound-normalised, any one axis ok) are the same start
SCREEN_PER_START = 300  # screened draws per requested start
REFINE_TOP = 10  # best screened points that get a local resample
REFINE_DRAWS = 40  # resamples per refined point
REFINE_SIGMA = 0.03  # of each bound span (about one fringe width of a thickness)
EQUIVALENT_P = 0.0027  # 3 sigma, two-sided


def equivalent_delta(n_free: int) -> float:
    """The chi2 rise bounding the 3-sigma joint region of ``n_free`` parameters."""
    return float(2.0 * gammainccinv(max(n_free, 1) / 2.0, EQUIVALENT_P))


def _objective(res: dict[str, Any]) -> float:
    return float(res["chi2"] if res["chi2"] is not None else res["sum_sq_log"])


def start_values(
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]], starts: int, seed: int,
    *, weighting: str = "dr", graded: list[dict[str, Any]] | None = None,
    repeats: list[dict[str, Any]] | None = None,
    screen: int = SCREEN_PER_START, screen_budget_s: float | None = None,
    abort_check: Callable[[], bool] | None = None,
    on_evaluation: Callable[[int], None] | None = None,
) -> list[dict[str, float]]:
    """``starts`` value maps for the free parameters (tied and fixed ones are
    untouched): the user's own, then ``starts - 1`` points chosen from a seeded
    uniform screen inside the [min, max] bounds.

    Raw uniform starts almost never land in the right basin (each fringe order
    of a thickness is a minimum ~2*pi/Qmax wide, a few percent of a typical
    bound), so ``screen * starts`` seeded draws are first scored by the
    objective (one model evaluation each, no optimiser) and the best-scoring
    ones that are at least ``SEPARATION`` apart (in bound-normalised units) and
    away from the user's start become the starts. All draws stay inside the
    bounds; the same seed gives the same starts."""
    params, _chans, _masks, _stack, residuals, _n = residual_function(
        parameters, channels, weighting, graded, repeats)
    names = [params.names[i] for i in params.free]
    x0 = params.x0()

    def values(x: NDArray[np.float64]) -> dict[str, float]:
        return {n: float(params.lo[k] + x[k] * params.span[k]) for k, n in enumerate(names)}

    out = [values(x0)]
    if starts == 1 or not names:
        return out
    rng = np.random.default_rng(seed)
    pool = rng.random((screen * starts, len(names)))
    t_end = None if screen_budget_s is None else time.monotonic() + screen_budget_s
    scores: list[float] = []
    for n, x in enumerate(pool, 1):
        if t_end is not None and n > starts and time.monotonic() >= t_end:
            break
        if abort_check is not None and abort_check():
            raise FitAborted("the fit was cancelled")
        if on_evaluation is not None:
            on_evaluation(n)
        s = float(np.sum(residuals(x) ** 2))
        scores.append(s if np.isfinite(s) else np.inf)
    # Refine: perturb the best screened points (sigma REFINE_SIGMA of each span, inside
    # the bounds) and keep scoring, so a basin the coarse draw only grazed is found.
    top = np.argsort(scores, kind="stable")[:max(starts, REFINE_TOP)]
    local = np.clip(pool[top][:, None, :] + REFINE_SIGMA * rng.standard_normal(
        (len(top), REFINE_DRAWS, len(names))), 0.0, 1.0).reshape(-1, len(names))
    n_done = len(scores)
    for j, x in enumerate(local, 1):
        if t_end is not None and time.monotonic() >= t_end:
            break
        if abort_check is not None and abort_check():
            raise FitAborted("the fit was cancelled")
        if on_evaluation is not None:
            on_evaluation(n_done + j)
        s = float(np.sum(residuals(x) ** 2))
        scores.append(s if np.isfinite(s) else np.inf)
    pool = np.vstack([pool[:n_done], local[:len(scores) - n_done]])
    chosen = [x0]
    for i in np.argsort(scores, kind="stable"):
        if len(chosen) == starts:
            break
        x = pool[int(i)]
        if all(float(np.max(np.abs(x - c))) > SEPARATION for c in chosen):
            chosen.append(x)
            out.append(values(x))
    return out


def multistart_reflectivity(
    parameters: list[dict[str, Any]],
    channels: list[dict[str, Any]],
    *,
    starts: int = 8,
    seed: int = 0,
    screen: int = SCREEN_PER_START,
    total_deadline_s: float | None = None,
    abort_check: Callable[[], bool] | None = None,
    on_start: Callable[[int, int], None] | None = None,
    on_evaluation: Callable[[int], None] | None = None,
    **fit_kwargs: Any,
) -> dict[str, Any]:
    """Fit from ``starts`` points; see the module doc. ``fit_kwargs`` go to
    ``fit_reflectivity`` (``weighting``, ``max_nfev``, ``deadline_s``, ``graded``, ...).

    ``total_deadline_s`` stops launching new starts (the rest are reported as
    not run); a start that already ran is never discarded. ``abort_check``
    raises :class:`FitAborted` before each start and inside each fit.
    """
    if not 1 <= starts <= MAX_STARTS:
        raise ValueError(f"starts must be between 1 and {MAX_STARTS}")
    params = ReflParams(parameters)
    free = [params.names[i] for i in params.free]
    span = {n: float(params.span[k]) for k, n in enumerate(free)}
    t_end = None if total_deadline_s is None else time.monotonic() + total_deadline_s
    runs: list[dict[str, Any]] = []
    done = 0
    chosen = start_values(
        parameters, channels, starts, seed, weighting=fit_kwargs.get("weighting", "dr"),
        screen=screen,
        graded=fit_kwargs.get("graded"), repeats=fit_kwargs.get("repeats"),
        screen_budget_s=None if total_deadline_s is None else 0.25 * total_deadline_s,
        abort_check=abort_check, on_evaluation=on_evaluation)
    for k, values in enumerate(chosen):
        if k > 0 and t_end is not None and time.monotonic() >= t_end:
            break
        if abort_check is not None and abort_check():
            raise FitAborted("the fit was cancelled")
        if on_start is not None:
            on_start(k, len(chosen))
        spec = [{**p, "value": values[p["name"]]} if p["name"] in values else p for p in parameters]
        runs.append(fit_reflectivity(spec, channels, abort_check=abort_check,
                                     on_evaluation=on_evaluation, **fit_kwargs))
        done += 1
    runs.sort(key=_objective)
    best = runs[0]
    best_obj = _objective(best)
    dof = max(best["n_points"] - best["n_free"], 1)

    def position(res: dict[str, Any]) -> dict[str, float]:
        return {p["name"]: p["value"] for p in res["parameters"] if p["name"] in span}

    groups: list[dict[str, Any]] = []
    for res in runs:
        pos = position(res)
        for g in groups:
            if all(abs(pos[n] - g["pos"][n]) <= SAME_SPAN * span[n] for n in span):
                g["hits"] += 1
                break
        else:
            groups.append({"pos": pos, "obj": _objective(res), "hits": 1, "res": res})
    limit = equivalent_delta(best["n_free"])
    weighted = best["chi2"] is not None
    solutions = []
    for g in groups:
        raw = g["obj"] - best_obj
        delta = raw if weighted else raw * dof / max(best_obj, 1e-300)
        solutions.append({"objective": g["obj"], "reduced": g["obj"] / dof, "delta_chi2": delta,
                          "hits": g["hits"], "equivalent": delta <= limit,
                          "parameters": g["pos"]})
    rivals = [s for s in solutions[1:] if s["equivalent"]]
    warnings = list(best["warnings"])
    if rivals:
        warnings.append(
            f"the data allow {len(rivals) + 1} different solutions about equally well "
            f"(chi-squared within {limit:.1f} of the best): the reported one is only the "
            "lowest; see the list of solutions. More or better data, or a physical "
            "constraint, is needed to choose."
        )
    if done < len(chosen):
        warnings.append(f"only {done} of {len(chosen)} starting points ran before "
                        "the time budget ended")
    if solutions[0]["hits"] == 1 and done > 2:
        warnings.append("only one starting point reached the best fit: a better one may exist; "
                        "try more starts")
    verdict = fit_verdict(chi2=best["chi2"], n_points=best["n_points"], n_free=best["n_free"])
    verdict["advise_multistart"], verdict["advice"] = False, None
    if verdict["status"] == "poor" and done > 1:
        # Known: the tries found nothing that fits. NOT known: why. A missed minimum is as
        # possible as a wrong model (on a sharp 2-layer film the model is right and the search
        # misses the right fringe order in most noise runs), so no cause is ruled out.
        verdict["message"] += (
            f" {done} starting points were tried and none fits: the search may still have missed "
            "the right solution (try more starting points or narrower bounds), or the model or "
            "the uncertainties are wrong."
        )
    return {
        **best,
        "n_evaluations": sum(int(r["n_evaluations"]) for r in runs),
        "warnings": warnings,
        "verdict": verdict,
        "multistart": {
            "starts": starts, "completed": done, "seed": seed,
            "best_hits": solutions[0]["hits"], "equivalent_delta": limit,
            "ambiguous": bool(rivals), "solutions": solutions,
        },
    }
