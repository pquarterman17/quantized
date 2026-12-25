"""Transition temperature from M(T) or chi(T): Tc, T_N, superconducting Tc.

Pure calc layer. ``transition_temperature`` splits the series into its warming and
cooling runs, smooths each (window chosen from the noise and point spacing, or given),
runs the requested methods and returns one row per branch and method with an error
that includes the smoothing window and the point spacing. A branch with no transition,
a transition at the edge of the data, two of similar size or one within the noise gets
a row that says so and no number. Hysteresis between a warming and a cooling run is a
result, reported as a difference, not folded into the error.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.transition_errors import MIN_STABLE, uncertainty
from quantized.calc.transition_methods import METHOD_LABELS, Analyzer, Fail, Point
from quantized.calc.transition_series import MIN_DISTINCT, Branch, noise_sigma, prepare_series
from quantized.calc.transition_smoother import DERIVATIVE_WIDEN, MIN_WINDOW_POINTS, choose_window
from quantized.calc.transition_suggest import suggest_method

__all__ = ["METHOD_LABELS", "transition_temperature"]

_CURVE_POINTS = 500
_EXTRA_LABELS = {"onset": "onset", "t10": "T at 10 %", "t90": "T at 90 %", "width": "width 10–90 %"}


def _row(
    method: str, point: Point | Fail, err: dict[str, float] | None, notes: list[str]
) -> dict[str, Any]:
    row: dict[str, Any] = {
        "method": method,
        "label": METHOD_LABELS[method],
        "ok": isinstance(point, Point),
        "t": None,
        "err": None,
        "code": "ok",
        "reason": "",
        "notes": notes,
    }
    if isinstance(point, Fail):
        row.update(
            code=point.code,
            reason=point.reason,
            candidates=[{"t": t, "relative_size": s} for t, s in point.rivals],
        )
        return row
    row["t"], row["err"] = point.t, (err or {}).get("t")
    row["snr"] = point.snr
    for k, v in point.extras.items():
        row[k], row[f"{k}_err"] = v, (err or {}).get(k)
    return row


def _wide_window_note(
    an: Analyzer, method: str, point: Point, err: dict[str, float], h_set: float
) -> str:
    """Words for a hand-set window that moves the result by more than its stated error.

    Smoothing a step with a window several times its width broadens it: the tangent onset
    moves up and the 10-90 % width grows with the window (a 0.33 K wide step read 0.63 K at a
    1 K window and 0.95 K at 1.5 K, each more than the stated error away). The method is run
    again at the narrowest window that still finds the step; if a number moves by more than the
    error quoted for it, the note says so. The number itself is reported as asked for.
    """
    if method not in ("two_tangent", "sc_step"):
        return ""
    needed = an.narrowest_window(method, h_set)
    if not needed < h_set:
        return ""
    narrow = an.locate(method, an.m, needed)
    if not isinstance(narrow, Point):
        return ""
    here, there = {"t": point.t, **point.extras}, {"t": narrow.t, **narrow.extras}
    names = {"t": "onset" if method == "two_tangent" else "midpoint", **_EXTRA_LABELS}
    moved = [
        names[k]
        for k in here
        if k in there
        and np.isfinite(here[k])
        and np.isfinite(there[k])
        and np.isfinite(err.get(k, np.nan))
        and abs(here[k] - there[k]) > err[k]
    ]
    if not moved:
        return ""
    return (
        f"The smoothing window set by hand ({h_set:.3g} K) is wide for this step: at "
        f"{needed:.3g} K, the narrowest that still finds it, the {', '.join(moved)} "
        f"move{'s' if len(moved) == 1 else ''} by more than the stated error. A wide window "
        "broadens a step (the onset reads high, the width wide). Use the automatic window to "
        "check."
    )


def _too_few(br: Branch, methods: list[str]) -> dict[str, Any]:
    reason = (
        f"Only {br.t.size} distinct temperatures ({br.n_rows} rows; repeats at one temperature "
        f"count once); at least {MIN_DISTINCT} are needed to place a transition."
    )
    rows = [
        _row(k, Fail("few", reason), None, [])
        for k in dict.fromkeys("steepest" if m == "auto" else m for m in methods)
    ]
    return {
        "label": br.label,
        "direction": br.direction,
        "n_points": int(br.t.size),
        "n_rows": br.n_rows,
        "t_min": float(br.t[0]),
        "t_max": float(br.t[-1]),
        "window_k": 0.0,
        "window_auto": True,
        "spacing_k": float(np.median(np.diff(br.t))),
        "noise": 0.0,
        "noise_relative": 0.0,
        "suggested_method": "steepest",
        "suggestion_reason": reason,
        "results": rows,
        "curve": {"t": [], "m": [], "dmdt": []},
    }


def _branch_rows(br: Branch, methods: list[str], window: float | None, seed: int) -> dict[str, Any]:
    t, m = br.t, br.m
    if t.size < MIN_DISTINCT:
        return _too_few(br, methods)
    sigma = max(noise_sigma(t, m), 1e-9 * float(np.ptp(m) or 1.0))
    an = Analyzer(t, m, sigma)
    h_value = choose_window(t, m) if window is None else window / DERIVATIVE_WIDEN
    h_base = h_value * DERIVATIVE_WIDEN
    # The smoother never uses fewer than MIN_WINDOW_POINTS rows. A narrower window set by hand
    # ran at that floor while the errors, which widen and narrow the window, saw no change.
    floor = an.spacing * (MIN_WINDOW_POINTS - 1) / 2.0
    narrow_note = ""
    if window is not None and h_base < floor:
        narrow_note = (
            f"The window set by hand ({h_base:.3g} K) holds fewer than {MIN_WINDOW_POINTS} "
            f"points, so {floor:.3g} K was used."
        )
        h_base, h_value = floor, floor / DERIVATIVE_WIDEN
    suggested, why = suggest_method(an, h_base)
    rng = np.random.default_rng(seed)
    rows = []
    wanted = list(dict.fromkeys(suggested if k == "auto" else k for k in methods))
    for method in wanted:
        h_deriv = h_base if window is not None else an.narrowest_window(method, h_base)
        h_val = h_deriv / DERIVATIVE_WIDEN
        point = an.locate(method, m, h_deriv)
        err = None
        notes: list[str] = [narrow_note] if narrow_note else []
        if isinstance(point, Point):
            err, share, _ = uncertainty(an, method, point, h_val, h_deriv, rng)
            if share < MIN_STABLE:
                point = Fail(
                    "unstable",
                    f"The feature was found again in only {share:.0%} of noisy copies of the curve, "  # noqa: E501
                    "so it is not reproducible at this noise. No number is reported.",
                )
                err = None
            else:
                if method != suggested:
                    notes.append(
                        f"For this curve the suggested method is: {METHOD_LABELS[suggested]}."
                    )
                wide = (
                    _wide_window_note(an, method, point, err, h_base) if window is not None else ""
                )
                if wide:
                    notes.append(wide)
        row = _row(method, point, err, notes)
        row["chosen_automatically"] = "auto" in methods and method == suggested
        row["window_k"] = h_deriv
        rows.append(row)
    ops, _ = an.operators(h_base)
    k = max(1, ops.grid.size // _CURVE_POINTS)
    return {
        "label": br.label,
        "direction": br.direction,
        "n_points": int(t.size),
        "n_rows": br.n_rows,
        "t_min": float(t[0]),
        "t_max": float(t[-1]),
        "window_k": h_base,
        "window_auto": window is None,
        "spacing_k": an.spacing,
        "noise": sigma,
        "noise_relative": sigma / float(np.ptp(m) or 1.0),
        "suggested_method": suggested,
        "suggestion_reason": why,
        "results": rows,
        "curve": {
            "t": (ops.grid[::k]).tolist(),
            "m": (ops.value @ m)[::k].tolist(),
            "dmdt": (ops.deriv @ m)[::k].tolist(),
        },
    }


def _hysteresis(branches: list[dict[str, Any]]) -> list[dict[str, Any]]:
    warm = next((b for b in branches if b["direction"] == "warming"), None)
    cool = next((b for b in branches if b["direction"] == "cooling"), None)
    out: list[dict[str, Any]] = []
    if not warm or not cool:
        return out
    for rw in warm["results"]:
        rc = next((r for r in cool["results"] if r["method"] == rw["method"]), None)
        if rc and rw["ok"] and rc["ok"]:
            d = rw["t"] - rc["t"]
            e = float(np.hypot(rw["err"], rc["err"]))
            out.append(
                {
                    "method": rw["method"],
                    "label": rw["label"],
                    "delta": d,
                    "err": e,
                    "branches": [warm["label"], cool["label"]],
                    "significant": abs(d) > 2.0 * e,
                }
            )
    return out


def transition_temperature(
    temperature: Any,
    value: Any,
    methods: list[str] | None = None,
    window: float | None = None,
    seed: int = 20260101,
) -> dict[str, Any]:
    """Transition temperatures of every temperature sweep in the series (see the module note)."""
    chosen = methods or ["auto"]
    for name in chosen:
        if name != "auto" and name not in METHOD_LABELS:
            raise ValueError(
                f"Unknown method {name!r}; use 'auto' or one of {', '.join(METHOD_LABELS)}."
            )
    if window is not None and not (np.isfinite(window) and window > 0):
        raise ValueError("The smoothing window must be a positive number of kelvin.")
    prep = prepare_series(temperature, value)
    branches = [_branch_rows(b, chosen, window, seed + i) for i, b in enumerate(prep.branches)]
    notes = list(prep.notes)
    notes.append(
        "The error combines the noise, the smoothing window and the point spacing. It is not an error on the "  # noqa: E501
        "definition of Tc: another method, or a field that rounds the transition, moves the number more."  # noqa: E501
    )
    return {
        "branches": branches,
        "hysteresis": _hysteresis(branches),
        "notes": notes,
        "suggested_method": branches[0]["suggested_method"] if branches else None,
        "suggestion_reason": branches[0]["suggestion_reason"] if branches else "",
    }
