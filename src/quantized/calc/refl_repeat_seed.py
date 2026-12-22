r"""Start a superlattice fit from the period the fringes show (``calc.refl_strategy``).

Pure calc layer. For a model with a repeat block (``calc.refl_repeat``) the Kiessig fringes of
the whole stack give the TOTAL thickness ``T``, and the superlattice's Bragg peaks give the
PERIOD. The reflectivity FFT (``calc.refl_fft_evidence``) claims a superlattice only on
positive evidence: a total-thickness peak standing above a comb of weaker peaks (>= 3 repeats).
This module uses it that way and no further:

* the evidence must say ``superlattice`` and give the total-thickness peak ``T``;
* there must also be a peak at ``T / count`` (within the FFT's 8 % harmonic tolerance), the
  period the declared repeat count predicts, or the count and the fringes disagree;
* then the block's FREE thicknesses are scaled together (their ratio kept) until the stack's
  total thickness is ``T``, the other layers held. Everything the optimiser may not move
  (fixed, derived by an expression) stays, and a result outside a parameter's bounds is not
  used. The user's own start always stays a candidate, and the fit from the seed is tried at
  the period shifted by one and two total-thickness fringes (``2 pi / Qmax`` of total
  thickness each, ``/ count`` of period) because a local fit cannot hop fringes.

When the evidence does not support all of that, nothing is seeded and the reason is said.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.reductions_fft import reflectivity_fft
from quantized.calc.refl_graded import model_stack
from quantized.calc.refl_model import ReflParams, layer_param_name

__all__ = ["period_seed_fit"]

_HOPS = (-2, -1, 1, 2)
_HARMONIC_TOL = 0.08  # the FFT verdict's own tolerance for "at T / N"


def _objective(res: dict[str, Any]) -> float:
    return float(res["chi2"] if res["chi2"] is not None else res["sum_sq_log"])


def _no(info: dict[str, Any], user: dict[str, Any], t0: float, why: str,
        clock: Callable[[], float]) -> dict[str, Any]:
    info["message"] = f"The period was not read from the fringes ({why}); the fit used your " \
                      "starting values."
    user["strategy"] = {**info, "seconds": clock() - t0}
    return user


def period_seed_fit(
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]], user: dict[str, Any],
    run: Callable[[dict[str, float]], dict[str, Any]],
    arrays: tuple[NDArray[np.float64], NDArray[np.float64]] | None, t0: float, clock: Callable[[], float], fit_kwargs: dict[str, Any],
) -> dict[str, Any]:
    """The fringe-seeded fit of a model with a repeat block; ``user`` is the fit from the
    user's own start and ``run(values)`` fits from the given parameter values."""
    info: dict[str, Any] = {"method": "fringe seed", "seeded_from_fringes": False, "fits": 1,
                            "seeded": "period"}

    def refuse(why: str) -> dict[str, Any]:
        return _no(info, user, t0, why, clock)

    stack = model_stack(parameters, channels, fit_kwargs.get("graded"),
                        fit_kwargs.get("repeats"))
    wide = [b for b in stack.blocks if b.count >= 3]
    if not wide:
        return refuse("no repeat block has 3 or more periods, so there is no superlattice to see")
    if len(wide) > 1:
        return refuse("more than one repeat block; the fringes cannot say which period is which")
    if fit_kwargs.get("graded"):
        return refuse("graded layers are present")
    block = wide[0]
    params = ReflParams(parameters)
    v0 = params.full(params.x0())
    n = stack.n_layers
    names = [layer_param_name(i, "thickness") for i in range(1, n - 1)]
    if any(nm not in params.index for nm in names):
        return refuse("a film layer has no thickness parameter")
    roots = [params.root[params.index[nm]] for nm in names]
    in_block = [block.first <= i <= block.last for i in range(1, n - 1)]
    if any(params.expr[params.index[nm]] is not None for nm, b in zip(names, in_block,
                                                                      strict=True) if b):
        return refuse("a thickness in the block is derived from an expression")
    scal = {r for r, b in zip(roots, in_block, strict=True) if b and r in params.free}
    if not scal:
        return refuse("no thickness in the repeat block is free")
    if arrays is None:
        return refuse("too few usable points")
    mult = [block.count if b else 1 for b in in_block]
    t_now = [float(v0[r]) for r in roots]
    a_const = sum(m * t for m, t, r in zip(mult, t_now, roots, strict=True) if r not in scal)
    b_slope = sum(m * t for m, t, r in zip(mult, t_now, roots, strict=True) if r in scal)
    total_now = a_const + b_slope
    q, r_meas = arrays
    try:
        out = reflectivity_fft(q, r_meas, is_neutron=True,
                               max_thickness_nm=max(50.0, 0.3 * 1.5 * total_now))
    except (ValueError, FloatingPointError) as exc:
        return refuse(f"the fringe transform refused the data: {exc}")
    sl = out.get("superlattice", {})
    thick = np.asarray(out.get("thicknesses_nm") or [], dtype=float)
    if sl.get("verdict") != "superlattice" or sl.get("total_index") is None:
        why = sl.get("reason") or "no superlattice evidence"
        return refuse(f"the fringes do not show a superlattice: {why}")
    total_a = float(thick[int(sl["total_index"])]) * 10.0
    want = total_a / block.count
    near = [float(t) * 10.0 for t in thick
            if abs(float(t) * 10.0 - want) <= _HARMONIC_TOL * want]
    if not near:
        return refuse(f"the fringes show a stack {total_a:.0f} Å thick but no peak at "
                      f"{want:.0f} Å, the period {block.count} repeats would have; check the "
                      "repeat count")
    if b_slope <= 0:
        return refuse("the repeat block has no thickness")
    period_fringe = 2.0 * math.pi / float(q.max())  # total thickness per fringe
    best, best_name = user, "your starting values"
    n_fits = 1
    k0 = (total_a - total_now) / b_slope
    for hop in (0, *_HOPS):
        s = 1.0 + k0 + hop * period_fringe / b_slope
        if not s > 0:
            continue
        vals: dict[str, float] = {}
        ok = True
        for r in scal:
            new = s * float(v0[r])
            spec = next(p for p in parameters if p["name"] == params.names[r])
            if not (float(spec["min"]) <= new <= float(spec["max"])):
                ok = False
                break
            vals[params.names[r]] = new
        if not ok:
            if hop == 0:
                return refuse(f"a period read from the fringes would put a thickness outside "
                              f"its bounds (stack {total_a:.0f} Å)")
            continue
        res = run(vals)
        n_fits += 1
        if _objective(res) < _objective(best):
            period_new = sum(float(vals.get(params.names[r], v0[r])) for r, b in
                             zip(roots, in_block, strict=True) if b)
            best, best_name = res, f"the fringe seed (period {period_new:.1f} Å)"
    seeded = best is not user
    info.update(
        seeded_from_fringes=seeded, fits=n_fits, fft_stack_thickness=total_a,
        fringe_period=period_fringe, winner=best_name, seconds=clock() - t0,
        message=(
            f"The fringes give a stack thickness of {total_a:.0f} Å and show peaks at its "
            f"{block.count}th part ({want:.0f} Å). {n_fits} fits were run; the best came from "
            f"{best_name}." if seeded else
            f"The fringes give a stack thickness of {total_a:.0f} Å; {n_fits} fits were run and "
            "none beat the fit from your starting values."))
    best["strategy"] = info
    return best
