"""Route glue: the stalled-start check for every global-fit entry.

``calc.global_stalled.flag_stalled_global`` is the one predicate. This module
builds its inputs (the caller's start rows, the automatic start, the catalogue
start, the held mask) for the three shapes a request can take: one registry
model or equation on every dataset, one model per dataset, and the dataset
comparison (two global fits). Parameters are never replaced; a stalled fit is
reported unconverged with the reason.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace
from typing import Any

import numpy as np

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_equation_init import auto_start
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.global_curve_fit import global_curve_fit
from quantized.calc.global_multi_model import MemberModel, global_fit_models, union_names
from quantized.calc.global_stalled import flag_stalled_global, held_mask
from quantized.routes._global_starts import spec_typed

Progress = Callable[[float, str], None] | None
Abort = Callable[[], bool] | None


def fit_members(
    prob: Any, members: list[MemberModel], progress: Progress, abort: Abort
) -> dict[str, Any]:
    """``global_fit_models`` for the problem's datasets (the one call site)."""
    fit: dict[str, Any] = global_fit_models(
        list(prob.series), members, prob.constraints, weights=prob.weights,
        covariance=prob.covariance, max_iter=prob.max_iter,
        progress_callback=progress, abort_check=abort)
    return fit


def _single_starts(prob: Any) -> tuple[Callable[[], list[list[float]]], list[float] | None]:
    """The automatic-start callable and the catalogue row (None for an equation)."""
    k, n = len(prob.series), len(prob.names)
    if prob.model is not None:
        model = prob.model
        return (lambda: [[float(v) for v in auto_guess(model, xs, ys)] for xs, ys in prob.series],
                [float(v) for v in FIT_MODELS[model]["p0"]])
    held = held_mask(prob.fixed, k, n)
    return (lambda: [auto_start(prob.fcn, prob.names, xs, ys, lower=prob.lower,
                                upper=prob.upper, fixed=held[i].tolist())
                     for i, (xs, ys) in enumerate(prob.series)], None)


def flag_single(
    prob: Any, run: Callable[[Any], dict[str, Any]], result: dict[str, Any]
) -> dict[str, Any]:
    """A registry model or equation on every dataset, from a typed start."""
    if not prob.typed_start:
        return result
    auto, catalogue = _single_starts(prob)
    return flag_stalled_global(
        run, result, auto, catalogue, prob.series, weighted=prob.weights is not None,
        held=prob.fixed, user_rows=prob.p0)


def flag_members(
    prob: Any, result: dict[str, Any], progress: Progress, abort: Abort
) -> dict[str, Any]:
    """One model per dataset, when at least one dataset's start was typed."""
    members: list[MemberModel] = prob.members
    if not any(spec_typed(s) for s in prob.specs):
        return result
    union = union_names(members)
    k, p = len(members), len(union)
    cols = [[union.index(n) for n in m.names] for m in members]

    def widen(i: int, own: list[float] | None, fill: float = 0.0) -> list[float]:
        row = [fill] * p
        for j, c in enumerate(cols[i]):
            row[c] = float(own[j]) if own is not None else fill
        return row

    present = np.zeros((k, p), dtype=bool)
    held = np.zeros((k, p), dtype=bool)
    for i, m in enumerate(members):
        present[i, cols[i]] = True
        if m.fixed is not None:
            for j, c in enumerate(cols[i]):
                held[i, c] = bool(m.fixed[j])

    def run(rows: Any) -> dict[str, Any]:
        ms = [replace(m, p0=[float(rows[i][c]) for c in cols[i]]) for i, m in enumerate(members)]
        return fit_members(prob, ms, progress, abort)

    memo: list[list[list[float]]] = []

    def auto() -> list[list[float]]:
        if memo:
            return memo[0]
        out = []
        for i, (m, spec) in enumerate(zip(members, prob.specs, strict=True)):
            xs, ys = prob.series[i]
            if spec.model is not None:
                own = [float(v) for v in auto_guess(spec.model, xs, ys)]
            else:
                own = auto_start(m.fcn, m.names, xs, ys, lower=m.lower, upper=m.upper,
                                 fixed=m.fixed or [False] * len(m.names))
            out.append(widen(i, own))
        memo.append(out)
        return out

    catalogue = None
    if all(s.model is not None for s in prob.specs):
        catalogue = [widen(i, FIT_MODELS[s.model]["p0"]) for i, s in enumerate(prob.specs)]
    extra: list[tuple[str, Callable[[], list[list[float]]]]] = []
    if catalogue is None and any(s.model is not None for s in prob.specs):
        # A mix of registry and equation members: the registry members' catalogue start, and
        # the automatic start (the only one an equation has) for the equation members.
        def mixed() -> list[list[float]]:
            try:
                auto_rows = auto()
            except (ValueError, ArithmeticError, np.linalg.LinAlgError):
                auto_rows = [widen(i, m.p0) for i, m in enumerate(members)]  # as typed
            return [widen(i, FIT_MODELS[s.model]["p0"]) if s.model is not None else auto_rows[i]
                    for i, s in enumerate(prob.specs)]

        extra.append(("catalogue (equation members: automatic)", mixed))
    return flag_stalled_global(
        run, result, auto, catalogue, prob.series, weighted=prob.weights is not None,
        held=held, user_rows=[widen(i, m.p0) for i, m in enumerate(members)], present=present,
        extra_starts=extra)


def flag_compare(prob: Any, out: dict[str, Any], progress: Progress, abort: Abort) -> None:
    """Flag a stalled shared or separate fit of a dataset comparison, in place.

    The F-test is only as good as the two fits under it, so a flagged fit also
    adds a top-level ``warnings`` entry. Parameters and the conclusion are never changed.
    """
    if not prob.typed_start:
        return
    auto, catalogue = _single_starts(prob)
    for tag, key, constraints in (
        ("shared", "sharedFit", prob.constraints), ("separate", "separateFit", [])
    ):
        def run(start: Any, constraints: Any = constraints) -> dict[str, Any]:
            return global_curve_fit(
                list(prob.series), prob.fcns or prob.fcn, prob.names, constraints, init_guess=start,
                lower=prob.lower, upper=prob.upper, weights=prob.weights, fixed=prob.fixed,
                covariance=prob.covariance, max_iter=prob.max_iter,
                progress_callback=progress, abort_check=abort)

        fit = out[key]
        before = len(fit["warnings"])
        flag_stalled_global(
            run, fit, auto, catalogue, prob.series, weighted=prob.weights is not None,
            held=prob.fixed, user_rows=prob.p0)
        new = [f"{tag} fit: {w}" for w in fit["warnings"][before:]]
        if new:
            out["warnings"] = [*out.get("warnings", []), *new]
    if out.get("warnings"):
        out["warnings"].append("the F-test compares a fit that did not converge: do not read "
                               "its conclusion until both fits are refitted from a sound start")
