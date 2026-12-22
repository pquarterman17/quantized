r"""Two ways to start a reflectivity fit where a local search cannot: fringe seeding
and global search (both off in the API; the fit window turns the fringe seed on by default).

A local fit cannot hop between fringe minima: a film thickness more than about
``2*pi/Q_max`` from the truth ends in a neighbouring minimum (measured on the
refl1d Nb XRR file: 0 of 20 starts 5-30 % off reached the best fit).

``fringe_seed_fit`` reads the stack thickness from the Kiessig fringes
(``calc.reductions_fft.reflectivity_fft``), puts the largest free thickness
there and fits from it and from one and two fringe periods either side, then
hops the other free thicknesses by fringe periods while chi-squared improves.
The user's own start is always a candidate; the best chi-squared wins. When the
fringes give nothing usable it says why and returns the user's own fit.

``global_search_fit`` is differential evolution over the free parameters'
bounds with a fixed seed (the same answer every run), polished by the local fit
and compared with the user's own fit. It stops at a wall-clock budget.

Both return ``calc.refl_fit.fit_reflectivity``'s dict plus ``strategy``: what
was done, whether the seed came from the fringes, the time, the fits run.
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

import numpy as np
from scipy.optimize import differential_evolution

from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.reductions_fft import reflectivity_fft
from quantized.calc.refl_fit import fit_reflectivity, residual_function
from quantized.calc.refl_model import layer_field
from quantized.calc.refl_repeat_seed import period_seed_fit

__all__ = ["DE_BUDGET_S", "DE_SEED", "fringe_seed_fit", "global_search_fit"]

DE_SEED = 0
DE_BUDGET_S = 90.0
_HOPS = (-4, -3, -2, -1, 1, 2, 3, 4)  # fringe periods tried either side
_MIN_POINTS = 20


def _val(params: list[dict[str, Any]], name: str) -> float | None:
    return next((float(p["value"]) for p in params if p["name"] == name), None)


def _with(params: list[dict[str, Any]], values: dict[str, float]) -> list[dict[str, Any]]:
    return [{**p, "value": values.get(p["name"], p["value"])} for p in params]


def _fitted(res: dict[str, Any]) -> dict[str, float]:
    return {p["name"]: float(p["value"]) for p in res["parameters"]}


def _objective(res: dict[str, Any]) -> float:
    return float(res["chi2"] if res["chi2"] is not None else res["sum_sq_log"])


def _channel_arrays(channels: list[dict[str, Any]]) -> tuple[np.ndarray, np.ndarray] | None:
    """Q and R of the longest channel inside its Q window, R > 0, sorted by Q."""
    best: tuple[np.ndarray, np.ndarray] | None = None
    for c in channels:
        if c.get("stack"):  # the fringe seed reads the first sample only (calc.refl_sets)
            continue
        q = np.asarray(c["q"], dtype=float)
        r = np.asarray(c["r"], dtype=float)
        m = np.isfinite(q) & np.isfinite(r) & (q > 0) & (r > 0)
        if c.get("q_min") is not None:
            m &= q >= float(c["q_min"])
        if c.get("q_max") is not None:
            m &= q <= float(c["q_max"])
        if m.sum() >= _MIN_POINTS and (best is None or m.sum() > best[0].size):
            order = np.argsort(q[m])
            best = (q[m][order], r[m][order])
    return best


def _thickness_layers(params: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], float]:
    """Interior-layer thickness parameters and their summed starting value."""
    fields = [(lf[0], p) for p in params if (lf := layer_field(p["name"])) and lf[1] == "thickness"]
    last = max((lf[0] for p in params if (lf := layer_field(p["name"]))), default=0)
    inner = [(i, p) for i, p in fields if 0 < i < last]
    return [p for _, p in inner], float(sum(float(p["value"]) for _, p in inner))


def _fringe_thickness(
    params: list[dict[str, Any]], channels: list[dict[str, Any]]
) -> tuple[float | None, str]:
    """The stack thickness in Angstrom from the fringes, or (None, why not)."""
    arrays = _channel_arrays(channels)
    if arrays is None:
        return None, f"fewer than {_MIN_POINTS} usable points for the fringe transform"
    layers, total = _thickness_layers(params)
    top = max([float(p.get("max") or p["value"]) for p in layers] + [total], default=total)
    try:
        out = reflectivity_fft(
            arrays[0], arrays[1], is_neutron=True, max_thickness_nm=max(50.0, 0.3 * top)
        )
    except (ValueError, FloatingPointError) as exc:
        return None, f"the fringe transform refused the data: {exc}"
    peaks = out.get("thicknesses_nm") or []
    if not peaks:
        return None, "the fringe transform found no thickness peak"
    if out.get("superlattice", {}).get("verdict") == "superlattice":
        return None, "the fringes look like a repeated stack: a single thickness is not read"
    return float(peaks[0]) * 10.0, ""


def fringe_seed_fit(
    parameters: list[dict[str, Any]],
    channels: list[dict[str, Any]],
    *,
    abort_check: Callable[[], bool] | None = None,
    on_evaluation: Callable[[int], None] | None = None,
    **fit_kwargs: Any,
) -> dict[str, Any]:
    """Fit from the user's start and from fringe-seeded thicknesses; see the module doc."""
    t0 = time.monotonic()
    deadline = fit_kwargs.get("deadline_s")

    def run(values: dict[str, float]) -> dict[str, Any]:
        if abort_check is not None and abort_check():
            raise FitAborted("the fit was cancelled")
        kw = dict(fit_kwargs)
        if deadline is not None:
            kw["deadline_s"] = max(1.0, deadline - (time.monotonic() - t0))
        return fit_reflectivity(_with(parameters, values), channels, abort_check=abort_check,
                                on_evaluation=on_evaluation, **kw)

    user = run({})
    if fit_kwargs.get("repeats"):  # a superlattice: the period, not one thickness (calc.refl_repeat_seed)
        return period_seed_fit(parameters, channels, user, run, _channel_arrays(channels), t0,
                               time.monotonic, fit_kwargs)
    n_fits = 1
    info: dict[str, Any] = {"method": "fringe seed", "seeded_from_fringes": False, "fits": 1}
    layers, total = _thickness_layers(parameters)
    free = [p for p in layers if p.get("vary") and not p.get("tie") and not p.get("expr")]
    arrays = _channel_arrays(channels)
    why = ""
    if fit_kwargs.get("graded"):
        why = "graded layers are present; their thickness is not seeded"
    elif any(p.get("expr") for p in layers):
        why = "a layer thickness is derived from an expression; the stack is not re-seeded"
    elif not free:
        why = "no interior layer thickness is free"
    elif arrays is None:
        why = "too few usable points"
    stack_a, why2 = (None, why) if why else _fringe_thickness(parameters, channels)
    big = max(free, key=lambda p: float(p["value"])) if free else None
    if stack_a is not None and big is not None:
        shifted = float(big["value"]) + (stack_a - total)
        if not (big.get("min") is not None and big.get("max") is not None
                and float(big["min"]) <= shifted <= float(big["max"])):
            why2 = (f"the strongest fringe peak, {stack_a:.0f} Å, would put {big['name']} at "
                    f"{shifted:.0f} Å, outside its bounds, so it is not read as the whole stack")
            stack_a = None
    if stack_a is None or big is None or arrays is None:
        info["message"] = (f"The fringes gave no usable thickness ({why2 or why}); "
                           "the fit used your starting values.")
        user["strategy"] = {**info, "seconds": time.monotonic() - t0}
        return user
    period = 2.0 * math.pi / float(arrays[0].max())
    base = float(big["value"]) + (stack_a - total)
    best, best_name = user, "your starting values"
    for k in (0, *_HOPS):
        v = base + k * period
        if not (float(big["min"]) <= v <= float(big["max"])):
            continue
        res = run({big["name"]: v})
        n_fits += 1
        if _objective(res) < _objective(best):
            best, best_name = res, f"the fringe seed ({big['name']} {v:.0f} Å)"
    # Hop the other free thicknesses by fringe periods while chi-squared improves.
    for _ in range(2):
        improved = False
        for p in free:
            if p["name"] == big["name"]:
                continue
            cur = _fitted(best)
            for k in _HOPS:
                v = cur[p["name"]] + k * period
                if not (float(p["min"]) <= v <= float(p["max"])):
                    continue
                res = run({**cur, p["name"]: v})
                n_fits += 1
                if _objective(res) < 0.999 * _objective(best):
                    best, best_name, improved = res, "a fringe hop of " + p["name"], True
                    break
        if not improved:
            break
    seeded = best is not user
    info.update(
        seeded_from_fringes=seeded, fits=n_fits, fft_stack_thickness=stack_a,
        fringe_period=period, winner=best_name, seconds=time.monotonic() - t0,
        message=(
            f"The fringes give a stack thickness of {stack_a:.0f} Å (one fringe period is "
            f"{period:.0f} Å of thickness). {n_fits} fits were run; the best came from "
            f"{best_name}." if seeded else
            f"The fringes give a stack thickness of {stack_a:.0f} Å; {n_fits} fits were run and "
            "none beat the fit from your starting values."
        ),
    )
    best["strategy"] = info
    return best


def global_search_fit(
    parameters: list[dict[str, Any]],
    channels: list[dict[str, Any]],
    *,
    seed: int = DE_SEED,
    budget_s: float = DE_BUDGET_S,
    abort_check: Callable[[], bool] | None = None,
    on_evaluation: Callable[[int], None] | None = None,
    progress: Callable[[float], None] | None = None,
    **fit_kwargs: Any,
) -> dict[str, Any]:
    """Differential evolution over the free parameters, polished and compared with
    the local fit from the user's start. Fixed ``seed``: the same answer every run."""
    t0 = time.monotonic()
    user = fit_reflectivity(parameters, channels, abort_check=abort_check,
                            on_evaluation=on_evaluation,
                            **{k: v for k, v in fit_kwargs.items()})
    params, _chans, _masks, _stack, residuals, _n = residual_function(
        parameters, channels, fit_kwargs.get("weighting", "dr"), fit_kwargs.get("graded"),
        fit_kwargs.get("repeats"))
    if not params.free:
        user["strategy"] = {"method": "global search", "message": "No parameter is free.",
                            "seconds": 0.0, "seed": seed}
        return user
    state = {"stopped": False, "gen": 0}

    def cost(x: np.ndarray) -> float:
        return float(np.sum(residuals(x) ** 2))

    def callback(*_a: Any, **_k: Any) -> bool:
        state["gen"] += 1
        if abort_check is not None and abort_check():
            raise FitAborted("the fit was cancelled")
        if progress is not None:
            progress(min(0.9, (time.monotonic() - t0) / budget_s))
        if time.monotonic() - t0 > budget_s:
            state["stopped"] = True
            return True
        return False

    de = differential_evolution(
        cost, [(0.0, 1.0)] * len(params.free), seed=seed, popsize=12, maxiter=400, tol=1e-9,
        polish=False, updating="immediate", mutation=(0.5, 1.0), recombination=0.7,
        callback=callback, init="sobol",
    )
    v = params.full(np.asarray(de.x, dtype=float))
    start = {n: float(v[params.index[n]]) for n in params.names}
    polished = fit_reflectivity(_with(parameters, start), channels, abort_check=abort_check,
                                on_evaluation=on_evaluation, **fit_kwargs)
    best = polished if _objective(polished) < _objective(user) else user
    secs = time.monotonic() - t0
    best["strategy"] = {
        "method": "global search", "seed": seed, "seconds": secs, "generations": state["gen"],
        "stopped_at_budget": state["stopped"], "winner": "global search" if best is polished
        else "your starting values", "budget_s": budget_s,
        "message": (
            f"Global search (seed {seed}) took {secs:.0f} s"
            + (" and stopped at its time limit" if state["stopped"] else "")
            + (f"; it improved chi-squared from {_objective(user):.4g} to "
               f"{_objective(polished):.4g}." if best is polished
               else "; it did not beat the fit from your starting values.")
        ),
    }
    return best
