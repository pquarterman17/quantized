"""Table-driven registration for the bulk of Origin's built-in fit functions.

Pure calc layer. The Exponential, Growth/Sigmoidal, Power, Hyperbola,
Logarithm, Rational, Polynomial, Peak and Waveform families outside the
hand-written ``fit_models_origin_*`` modules are declared with :func:`define`:
Origin's function name, its parameter names in Origin's order, the formula as
a plain numpy function, and the bounds Origin enables by default.

Alongside the evaluator, :func:`define` records which parameters enter the
model *linearly* (offsets, amplitudes, asymptotes) and what kind of quantity
each remaining one is (a position, a width, a rate, an exponent, ...). The
generic automatic initial guess in ``fit_guess_origin_generic`` scans only the
nonlinear parameters over candidate values chosen from that kind and solves the
linear ones exactly (variable projection), so a new function needs no
per-function guess code.

Formulas and parameter names only; no text from Origin's definition files is
reproduced here.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

FloatArray = NDArray[np.float64]
Formula = Callable[..., FloatArray]

_INF = float("inf")

__all__ = ["NEW_ORIGIN_MODELS", "SPECS", "Spec", "define", "register_all"]


@dataclass(frozen=True)
class Spec:
    """One declared function: what the registry and the guess both need."""

    name: str
    category: str
    params: tuple[str, ...]
    fn: Formula
    lin: tuple[str, ...]
    kinds: dict[str, str]
    lb: tuple[float, ...]
    ub: tuple[float, ...]
    positive_x: bool
    polish: bool
    custom: Callable[[FloatArray, FloatArray], list[float] | None] | None
    # (x, p) -> False for a parameter set the automatic start must not begin at, e.g. a
    # rational peak whose denominator changes sign inside the data. Start only; never a bound.
    start_ok: Callable[[FloatArray, FloatArray], bool] | None = None
    # A second kinds map whose grid is also scanned (best residual wins): for a shape whose
    # data-derived estimates (a peak's centre) can be misled, e.g. by a pole.
    alt_kinds: dict[str, str] | None = None
    # (x, p) -> (the model with every linear coefficient zero, one column per linear parameter
    # in ``lin`` order, each the model's response to that coefficient set to 1). Optional: it
    # must equal what the start search otherwise builds by evaluating ``fn`` once per column,
    # so a model that is cheap to factor (y0 + A f(x)) pays for one evaluation, not three.
    columns: Callable[[FloatArray, FloatArray], tuple[FloatArray, list[FloatArray]]] | None = None
    # ``fit_guess_invspoly.make_solver`` for a model y0 + A f(x; theta): scores one start point in
    # closed form instead of building a design and calling lstsq. Start search only.
    fused: Callable[..., Callable[[FloatArray], tuple[FloatArray | None, float]]] | None = None


SPECS: dict[str, Spec] = {}
# Declared but not yet in the registry. This module never imports fit_models
# (which imports the family modules that call define()), so importing it first
# cannot re-enter a half-built registry; fit_models calls register_all() itself.
_PENDING: list[tuple[str, str, Callable[..., FloatArray], list[str], list[float],
                     list[float], list[float]]] = []
# Every name declared through define(), in declaration order. Tests that pin
# the pre-existing Origin library exclude these; the default model scan lists
# them as "not in the default scan".
NEW_ORIGIN_MODELS: list[str] = []
# Notes the Curve Fit window shows under the model (FIT_MODELS[...]["note"]).
_UI_NOTES: dict[str, str] = {}


def register_all(register: Callable[..., None]) -> None:
    """Move every declared function into the registry via ``register_model``."""
    for entry in _PENDING:
        register(*entry, note=_UI_NOTES.get(entry[0], ""))
    _PENDING.clear()


def _pairs(spec: str) -> dict[str, str]:
    """``"a=w b=k"`` -> {"a": "w", "b": "k"}."""
    return dict(item.split("=", 1) for item in spec.split())


def define(
    name: str, category: str, params: str, fn: Formula, *,
    lin: str = "", kinds: str = "", lb: dict[str, float] | None = None,
    ub: dict[str, float] | None = None, p0: dict[str, float] | None = None,
    positive_x: bool = False, polish: bool = True, note: str = "", ui_note: str = "",
    guess: Callable[[FloatArray, FloatArray], list[float] | None] | None = None,
    start_ok: Callable[[FloatArray, FloatArray], bool] | None = None,
    alt_kinds: str = "",
    columns: Callable[[FloatArray, FloatArray], tuple[FloatArray, list[FloatArray]]] | None = None,
    fused: Callable[..., Callable[[FloatArray], tuple[FloatArray | None, float]]] | None = None,
) -> None:
    """Declare and register one Origin function.

    ``params``  comma-separated names in Origin's order.
    ``fn``      ``fn(x, *p) -> y`` over a float array ``x`` and scalar parameters.
    ``lin``     comma-separated parameters the model is affine in.
    ``kinds``   ``"name=kind ..."`` for the other parameters (see the guess module).
    ``lb/ub``   Origin's default bounds that are switched on (sparse by name).
    ``p0``      registry default start values (sparse by name; 1.0 otherwise).
    ``positive_x``  the guess uses only the x > 0 points.
    ``note``    a convention a user must know, appended to the model's description.
    ``ui_note`` one the Curve Fit window must show with the model.
    ``guess``   a hand-written ``(x, y) -> params`` guess that replaces the generic
                grid (equation-error linearisations of rational forms).
    ``start_ok``  ``(x, p) -> bool`` vetoing grid points the automatic start may not use
                (a pole inside the data). It shapes the start only, never the fit.
    ``alt_kinds``  a second ``kinds`` string, scanned as well; the better start wins.
    ``columns``  ``(x, p) -> (base, columns)``: the start search's linear design built without
                one model evaluation per column (see ``Spec.columns``); never changes a result.
    ``fused``   a closed-form start-point scorer (see ``Spec.fused``); the same search, cheaper.
    ``polish``  False keeps the best grid point as the guess (many-parameter
                two-step shapes where a Nelder-Mead polish from a coarse grid
                wanders into a one-step local minimum).
    """
    names = tuple(s.strip() for s in params.split(","))
    lin_names = tuple(s.strip() for s in lin.split(",") if s.strip())
    kind_map = _pairs(kinds)
    if guess is not None and not (lin_names or kind_map):
        lin_names = names  # every parameter is solved by the custom guess
    unknown = (set(lin_names) | set(kind_map)) - set(names)
    missing = set(names) - set(lin_names) - set(kind_map)
    if unknown or missing or (set(lin_names) & set(kind_map)):
        raise ValueError(f"{name}: parameter roles inconsistent ({unknown or missing})")
    if alt_kinds and set(_pairs(alt_kinds)) != set(kind_map):
        raise ValueError(f"{name}: alt_kinds must name the same parameters as kinds")
    lo = tuple((lb or {}).get(n, -_INF) for n in names)
    hi = tuple((ub or {}).get(n, _INF) for n in names)
    start = [float((p0 or {}).get(n, 1.0)) for n in names]

    def fcn(x: FloatArray, p: FloatArray) -> FloatArray:
        with np.errstate(all="ignore"):
            out = np.asarray(fn(x, *(np.float64(v) for v in p[: len(names)])), dtype=float)
        if out.shape != x.shape:
            out = np.broadcast_to(out, x.shape).astype(float)
        return out

    fcn.__doc__ = f"Origin ``{name}``: parameters ({', '.join(names)})." + (
        f" {note}" if note else "")
    _PENDING.append((name, category, fcn, list(names), start, list(lo), list(hi)))
    SPECS[name] = Spec(name, category, names, fn, lin_names, kind_map, lo, hi, positive_x,
                       polish, guess, start_ok, _pairs(alt_kinds) if alt_kinds else None,
                       columns, fused)
    if ui_note:
        _UI_NOTES[name] = ui_note
    NEW_ORIGIN_MODELS.append(name)
