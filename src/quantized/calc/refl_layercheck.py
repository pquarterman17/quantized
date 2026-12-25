r""""Do I need this?": fit the model without a part, compare, and say what the data support.

Pure calc layer. :func:`check_part` takes the body of a fit request (``parameters``,
``channels``, ``weighting``, ``graded``, ``repeats``) and a part to ask about (a layer, a
magnetic layer's dead layers, a graded layer's gradient, the second domain, a data set's own
value, a value held at 0: ``calc.refl_remove``) and returns

* both fits, side by side (:func:`calc.refl_layercheck_stats.table`), and the values that moved
  to make up for the part, in units of their errors;
* the QUICK verdict from information criteria (``calc.refl_layercheck_stats``);
* the THOROUGH verdict from the evidence (``calc.refl_evidence``) when asked, with the
  estimator's own error bar and how the answer moves if the part's limits are made twice as wide;
* the verdict (``calc.refl_layercheck_verdict``): supported, better without, or cannot tell.

The smaller model is refitted FAIRLY, because a poor refit fakes evidence for the part: from the
present values with the part's thickness given to either neighbour, each through the fringe seed
(``calc.refl_strategy``), and from several starting points (``calc.refl_multistart``); the best
of all is the smaller model, and the result says how many fits that was and whether the best
converged. The fuller model gets the same effort (the fringe seed from the values given, and
a fit started where it IS the smaller model's solution), so neither can win for want of a
start.
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

import numpy as np

from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.refl_evidence import (
    Evidence,
    build,
    importance,
    laplace,
    nested,
    widening_shift,
)
from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.refl_layercheck_forecast import forecast_higher_q, thickness_ceiling
from quantized.calc.refl_layercheck_stats import changed_values, error_scale, information, table
from quantized.calc.refl_layercheck_verdict import decide
from quantized.calc.refl_multistart import multistart_reflectivity
from quantized.calc.refl_remove import (
    Reduced,
    Refused,
    with_zero,
    without_dead_layers,
    without_domain,
    without_gradient,
    without_layer,
    without_own_value,
)
from quantized.calc.refl_strategy import fringe_seed_fit

__all__ = ["PART_KINDS", "Refused", "check_part", "reduce_part"]

PART_KINDS = ("layer", "dead_layers", "gradient", "domain", "own_value", "zero")
#: Several starting points of the smaller model's refit.
STARTS = 4
#: Screened draws per starting point of the smaller model (``calc.refl_multistart`` uses 300).
SCREEN = 40
#: Times a fit that ran out of evaluations is carried on from where it stopped.
CONTINUE = 3


def reduce_part(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                graded: Any, repeats: Any, part: dict[str, Any]) -> Reduced:
    """The model without ``part``: ``{"kind": "layer", "layer": i}``, or a ``"name"`` for the
    kinds that name a value."""
    kind = part.get("kind")
    if kind == "layer":
        return without_layer(parameters, channels, graded, repeats, int(part["layer"]))
    if kind == "dead_layers":
        return without_dead_layers(parameters, channels, graded, repeats, int(part["layer"]))
    if kind == "gradient":
        return without_gradient(parameters, channels, graded, repeats, int(part["layer"]))
    if kind == "domain":
        return without_domain(parameters, channels, graded, repeats)
    if kind == "own_value":
        return without_own_value(parameters, channels, graded, repeats, str(part["name"]))
    if kind == "zero":
        return with_zero(parameters, channels, graded, repeats, str(part["name"]))
    raise Refused(f"cannot ask about a part of kind {kind!r}: use one of {', '.join(PART_KINDS)}")


def _objective(fit: dict[str, Any]) -> float:
    return float(fit["chi2"] if fit["chi2"] is not None else fit["sum_sq_log"])


def _values(fit: dict[str, Any], params: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``params`` at the fitted values, a varied one kept inside its limits (rounding can put it
    one digit outside, and a fit does not start there)."""
    got = {p["name"]: float(p["value"]) for p in fit["parameters"]}
    out = []
    for p in params:
        v = got.get(str(p["name"]), p["value"])
        if p.get("vary") and p.get("min") is not None and p.get("max") is not None:
            v = min(max(float(v), float(p["min"])), float(p["max"]))
        out.append({**p, "value": v})
    return out


def _finish(fit: dict[str, Any], params: list[dict[str, Any]], channels: list[dict[str, Any]],
            kw: dict[str, Any], abort_check: Callable[[], bool] | None) -> dict[str, Any]:
    """``fit`` carried on from where it stopped when it ran out of evaluations: creeping along a
    limit can use them all up, and a fresh start from there ends in a few. Never a worse fit."""
    for _ in range(CONTINUE):
        if fit["success"]:
            break
        more = fit_reflectivity(_values(fit, params), channels, abort_check=abort_check, **kw)
        if _objective(more) > _objective(fit):
            break
        fit = {**fit, **more}
    return fit


def refit(red: Reduced, channels: list[dict[str, Any]], kw: dict[str, Any], *, starts: int,
          seed: int, screen: int = SCREEN, abort_check: Callable[[], bool] | None
          ) -> tuple[dict[str, Any], dict[str, Any]]:
    """The smaller model fitted as well as can be asked: ``(best fit, report)``."""
    runs: list[tuple[str, dict[str, Any]]] = []
    for label, start in red.starts:
        runs.append((label, fringe_seed_fit(start, channels, abort_check=abort_check, **kw)))
    n_free = sum(1 for p in red.starts[0][1] if p.get("vary") and not p.get("tie")
                 and not p.get("expr"))
    multi: dict[str, Any] | None = None
    if starts > 1 and n_free > 0:
        multi = multistart_reflectivity(red.starts[0][1], channels, starts=starts, seed=seed,
                                        screen=screen,
                                        abort_check=abort_check, **kw)
        runs.append(("several starting points", multi))
    label, best = min(runs, key=lambda r: _objective(r[1]))
    best = _finish(best, red.starts[0][1], channels, kw, abort_check)
    rivals = 0
    if multi is not None:
        rivals = sum(1 for s in multi["multistart"]["solutions"][1:] if s["equivalent"])
    report = {"fits": len(runs) + (multi["multistart"]["completed"] if multi else 0),
              "best_from": label, "converged": bool(best["success"]),
              "rival_solutions": rivals, "ok": bool(best["success"]),
              "message": ("" if best["success"] else
                          "the smaller model's best fit stopped without converging: " +
                          str(best["message"]))}
    return best, report


def _evidence(model_params: list[dict[str, Any]], channels: list[dict[str, Any]],
              kw: dict[str, Any], form: str, method: str, seed: int, modes: list[dict[str, float]],
              abort_check: Callable[[], bool] | None) -> Evidence:
    """The evidence of one model: the estimator ``method`` ("importance" or "nested") about each
    mode given (``modes``: values by name), summed. Laplace is the first look."""
    parts: list[Evidence] = []
    for k, vals in enumerate(modes):
        pars = [{**p, "value": vals.get(str(p["name"]), p["value"])} for p in model_params]
        m = build(pars, channels, weighting=kw["weighting"], graded=kw.get("graded"),
                  repeats=kw.get("repeats"), form=form)
        lap = laplace(m, m.x0)
        if method == "laplace":
            parts.append(lap)
            continue
        if method == "nested":
            parts.append(nested(m, seed=seed + k, should_stop=abort_check))
            continue
        imp = importance(m, m.x0, seed=seed + k)
        imp.notes.append(f"the Laplace value was {lap.log_z:.2f}")
        parts.append(imp)
    log_z = float(np.logaddexp.reduce([p.log_z for p in parts]))
    err = math.sqrt(sum(p.log_z_err**2 for p in parts)) if len(parts) == 1 else max(
        p.log_z_err for p in parts)
    first = parts[0]
    many = "" if len(parts) == 1 else f" ({len(parts)} modes)"
    return Evidence(log_z, err, first.method + many,
                    sum(p.n_evaluations for p in parts), first.ess,
                    [n for p in parts for n in p.notes], first.near_limits)


def check_part(
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]], part: dict[str, Any], *,
    weighting: str = "dr", graded: list[dict[str, Any]] | None = None,
    repeats: list[dict[str, Any]] | None = None, thorough: bool = False,
    evidence: str = "importance", starts: int = STARTS, screen: int = SCREEN, seed: int = 0,
    max_nfev: int = 300, hints: bool = True,
    abort_check: Callable[[], bool] | None = None,
    progress: Callable[[float, str], None] | None = None,
) -> dict[str, Any]:
    """Ask whether the data need ``part``; see the module doc for the answer's shape.

    Raises :class:`Refused` (a ``ValueError``) when the part cannot be asked about, one sentence."""
    t0 = time.monotonic()

    def say(f: float, text: str) -> None:
        if progress is not None:
            progress(f, text)

    red = reduce_part(parameters, channels, graded, repeats, part)
    what = red.what
    kw: dict[str, Any] = {"weighting": weighting, "graded": graded, "repeats": repeats,
                          "max_nfev": max_nfev}
    kw_red = {**kw, "graded": red.graded, "repeats": red.repeats}
    say(0.05, "fitting the model with the part")
    try:
        full = _finish(fringe_seed_fit(parameters, channels, abort_check=abort_check, **kw),
                       parameters, channels, kw, abort_check)
        say(0.2, f"fitting the model without {what}")
        small, rep = refit(red, channels, kw_red, starts=starts, seed=seed, screen=screen,
                         abort_check=abort_check)
    except FitAborted:
        raise
    grown = _grown(parameters, red, small)
    if grown is not None:
        again = fit_reflectivity(grown, channels, abort_check=abort_check, **kw)
        if _objective(again) < _objective(full):
            full = again
            rep["grown"] = True
    n = int(full["n_points"])
    obj_f, obj_r = _objective(full), _objective(small)
    k_f, k_r = int(full["n_free"]), int(small["n_free"])
    scale = error_scale(obj_f, n, k_f, weighting)
    info = information(obj_f, k_f, obj_r, k_r, n, scale["form"])
    warnings: list[str] = list(red.notes)
    if scale["note"]:
        warnings.append(scale["note"])
    if not full["success"]:
        warnings.append("the fit of the model with the part did not converge: refit it first")
    if rep["message"]:
        warnings.append(rep["message"])
    if rep["rival_solutions"]:
        warnings.append(f"the smaller model has {rep['rival_solutions']} other solutions about as "
                        "good as the best: the comparison used the best")
    ev: dict[str, Any] | None = None
    stat, kind = info["bic_nats"], "quick"
    shift_note: dict[str, Any] | None = None
    if thorough:
        say(0.5, "the evidence of the model with the part")
        form = scale["form"]
        modes_f = [{p["name"]: float(p["value"]) for p in full["parameters"]}]
        modes_r = [{p["name"]: float(p["value"]) for p in small["parameters"]}]
        if "multistart" in small:
            for s in small["multistart"]["solutions"][1:]:
                if s["delta_chi2"] <= 25.0:
                    modes_r.append({k: float(v) for k, v in s["parameters"].items()})
        ev_f = _evidence(parameters, channels, kw, form, evidence, seed, modes_f, abort_check)
        say(0.75, f"the evidence of the model without {what}")
        ev_r = _evidence(red.starts[0][1], channels, kw_red, form, evidence, seed + 1, modes_r,
                         abort_check)
        stat, kind = ev_f.log_z - ev_r.log_z, "thorough"
        m = len(red.removed_free)
        ev = {"form": form, "method": ev_f.method,
              "with": _ev(ev_f), "without": _ev(ev_r),
              "log_bayes_factor": stat, "log_bayes_factor_err": math.hypot(ev_f.log_z_err,
                                                                          ev_r.log_z_err)}
        shift_note = {"values": m, "shift": widening_shift(m),
                      "log_bayes_factor_if_doubled": stat + widening_shift(m),
                      "near_limits": ev_f.near_limits}
        ev["limits_doubled"] = shift_note
        warnings += [n_ for n_ in ev_f.notes + ev_r.notes if "Laplace value" not in n_]
    at_fit = _values(full, parameters)
    n_values = max(k_f - k_r, 0)
    s2 = 1.0 if scale["form"] == "given" or scale["reduced"] is None else float(scale["reduced"])
    verdict = decide(stat, kind, judge=scale["judge"], refit_ok=rep["ok"], what=what,
                     reason=scale["note"], n_values=n_values)
    if hints and verdict["state"] != "supported" and scale["judge"]:
        extra, hint = _help(at_fit, part, channels, weighting, graded, repeats, stat, obj_f, s2)
        if extra:
            verdict["message"] += " " + extra
        if hint:
            verdict["hint"] = hint
    if shift_note is not None:
        again = decide(shift_note["log_bayes_factor_if_doubled"], "thorough", judge=scale["judge"],
                       refit_ok=rep["ok"], what=what, n_values=n_values)
        verdict["if_limits_doubled"] = again["state"]
        if again["state"] != verdict["state"]:
            verdict["message"] += (f" With the part's limits twice as wide the verdict would be "
                                   f"'{again['state']}': it depends on how far you allowed the "
                                   "values to range.")
    say(1.0, "done")
    return {
        "part": {**part, "what": what, "removed": red.removed,
                 "values_removed": red.n_free_removed},
        "with": _brief(full), "without": _brief(small),
        "table": table(full, small, info, n, weighting, ev),
        "information": info, "error_scale": scale, "refit": rep, "evidence": ev,
        "changed": changed_values(full, small, red.name_map),
        "verdict": verdict, "notes": red.notes, "warnings": warnings,
        "seconds": time.monotonic() - t0,
        "fits": {"with": full, "without": small},
    }


def _grown(parameters: list[dict[str, Any]], red: Reduced, small: dict[str, Any]
           ) -> list[dict[str, Any]] | None:
    """The fuller model started where it IS the smaller model's solution (the part's thickness
    0, its dead layers 0, a held value 0): the smaller model is a case of the fuller, so the
    fuller must fit at least as well, and a fuller fit that is worse is a failed fit, not
    evidence against the part."""
    if not red.neutral:
        return None
    rv = {p["name"]: float(p["value"]) for p in small["parameters"]}
    inv = {old: new for new, old in red.name_map.items()}
    out = []
    for p in parameters:
        name = str(p["name"])
        value: float | None = None
        if name in red.neutral:
            n_ = red.neutral[name]
            value = rv.get(n_[1]) if isinstance(n_, tuple) else float(n_)
        elif name in rv or name in inv:
            value = rv.get(inv.get(name, name))
        if value is not None:
            lo, hi = p.get("min"), p.get("max")
            if lo is not None:
                value = max(value, float(lo))
            if hi is not None:
                value = min(value, float(hi))
            p = {**p, "value": value}
        out.append(p)
    return out


def _ev(e: Evidence) -> dict[str, Any]:
    return {"log_z": e.log_z, "log_z_err": e.log_z_err, "method": e.method, "ess": e.ess,
            "evaluations": e.n_evaluations, "near_limits": e.near_limits}


def _brief(fit: dict[str, Any]) -> dict[str, Any]:
    return {k: fit.get(k) for k in ("chi2", "sum_sq_log", "reduced_chi2", "n_points", "n_free",
                                    "success", "message")}


def _help(at_fit: list[dict[str, Any]], part: dict[str, Any], channels: list[dict[str, Any]],
          weighting: str, graded: Any, repeats: Any, stat: float, objective: float, scale2: float
          ) -> tuple[str, str]:
    """What the data allow, and what would settle a part they cannot decide, where cheap."""
    if part.get("kind") != "layer":
        return "", ""
    layer = int(part["layer"])
    try:
        out = thickness_ceiling(at_fit, channels, weighting, graded, repeats, layer, objective,
                                scale2)
        hint = ""
        if abs(stat) < 3.0:
            hint = forecast_higher_q(at_fit, channels, weighting, graded, repeats, layer).strip()
        return out, hint
    except (ValueError, ArithmeticError, np.linalg.LinAlgError):
        return "", ""  # a hint is a courtesy, never the reason a check fails
