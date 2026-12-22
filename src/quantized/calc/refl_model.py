r"""Layer-model parameters and data channels for reflectivity fitting (P2.2).

Pure calc layer, used by :mod:`quantized.calc.refl_fit`. See that module's
header for the model; this one owns the parts a fit and a plain model
evaluation share: the named parameter set (values, bounds, ties), the checks
that refuse a model which cannot mean what it says, the Parratt layer stack for
one spin state, and one measured curve (a channel).

Conventions (stated once, relied on everywhere):

* Layer 0 is the incident medium, layer ``M-1`` the substrate; their
  thicknesses mean nothing, and ``L{i}.roughness`` is the roughness of the
  interface ABOVE layer ``i`` (so ``L0.roughness`` means nothing either).
* ``isld`` is the imaginary SLD with POSITIVE = absorption, the convention of
  ``calc.sld_formula`` / periodictable / refl1d. The golden Parratt engine
  (``calc.reflectivity``, a port of MATLAB ``parrattRefl``) uses the opposite
  sign — a positive imaginary part there makes a film amplify the beam — so
  :func:`layer_stack` negates it at the boundary. See BUG-029.
* A spin channel sees ``sld + s·msld`` with ``s = +1`` for ``"+"`` and ``-1``
  for ``"-"`` (refl1d's convention: R++ sees ρ + ρM). An unpolarised channel
  ignores ``msld``; X-ray and neutron channels would need different SLDs, so a
  joint fit must not mix them.
* ``mangle`` is the in-plane direction of a layer's magnetisation in degrees from
  the guide field (0 = parallel, the collinear model, the default when the
  parameter is absent; refl1d's thetaM is 270 + mangle). A spin channel sees
  ``sld + s * msld * cos(mangle)``; the spin-flip channels ``"+-"`` (incident +,
  outgoing -) and ``"-+"`` and any layer with a tilted ``mangle`` need the spin
  matrix engine (``calc.refl_spinflip``, wired by ``calc.refl_spin_model``).
"""

from __future__ import annotations

import math
import re
from collections.abc import Collection
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_expr import Expr, ExprError, compile_expr, topological_order

__all__ = [
    "FWHM_TO_SIGMA",
    "LAYER_FIELDS",
    "ReflChannel",
    "POLARISED",
    "ReflParams",
    "knot_field",
    "knot_param_name",
    "layer_field",
    "layer_magnetics",
    "layer_param_name",
    "layer_stack",
    "validate_model",
]

LAYER_FIELDS = ("thickness", "sld", "isld", "roughness", "msld", "mangle", "dead_above",
                "dead_below")
POLARISED = ("+", "-", "+-", "-+")  # channel spins that see the magnetism
FWHM_TO_SIGMA = 1.0 / (2.0 * math.sqrt(2.0 * math.log(2.0)))
# Canonical ASCII only: "L01.sld" or a non-ASCII digit would pass int() yet
# never match the canonical name layer_stack looks up.
_LAYER_NAME = re.compile(r"^L(0|[1-9][0-9]*)\.([a-z_]+)$", re.ASCII)
_NON_NEGATIVE = ("thickness", "roughness", "dead_above", "dead_below")
# A graded layer's knot (calc.refl_graded): "L2.knot0.sld", "L2.knot0.isld".
_KNOT_NAME = re.compile(r"^L(0|[1-9][0-9]*)\.knot(0|[1-9][0-9]*)\.(sld|isld)$", re.ASCII)


def has_expr(spec: dict[str, Any]) -> bool:
    """True for a derived parameter (an expression, ``calc.refl_expr``)."""
    return spec.get("expr") not in (None, "")


def layer_param_name(layer: int, field: str) -> str:
    """The canonical parameter name for a layer field, e.g. ``L1.thickness``."""
    return f"L{layer}.{field}"


def layer_field(name: str) -> tuple[int, str] | None:
    """``(layer, field)`` for a canonical layer parameter name, else None."""
    m = _LAYER_NAME.match(name)
    return (int(m.group(1)), m.group(2)) if m else None


def knot_param_name(layer: int, knot: int, field: str = "sld") -> str:
    """A graded layer's knot parameter name, e.g. ``L1.knot0.sld``."""
    return f"L{layer}.knot{knot}.{field}"


def knot_field(name: str) -> tuple[int, int, str] | None:
    """``(layer, knot, "sld" | "isld")`` for a canonical knot name, else None."""
    m = _KNOT_NAME.match(name)
    return (int(m.group(1)), int(m.group(2)), m.group(3)) if m else None


class ReflParams:
    """Resolved parameter set: values, free indices, bounds and tie chains."""

    def __init__(self, specs: list[dict[str, Any]]) -> None:
        self.names = [str(s["name"]) for s in specs]
        if len(set(self.names)) != len(self.names):
            raise ValueError("parameter names must be unique")
        self.index = {n: i for i, n in enumerate(self.names)}
        self.values = np.array([float(s["value"]) for s in specs], dtype=float)
        if not np.all(np.isfinite(self.values)):
            raise ValueError("every parameter value must be finite")
        self.tie: list[str | None] = [
            (str(s["tie"]) if s.get("tie") not in (None, "") else None) for s in specs
        ]
        for n, t in zip(self.names, self.tie, strict=True):
            if t is not None and t not in self.index:
                raise ValueError(f"parameter {n} is tied to unknown parameter {t}")
            if t == n:
                raise ValueError(f"parameter {n} is tied to itself")
        self.root = [self._resolve(i) for i in range(len(specs))]
        self.expr: list[str | None] = [
            (str(sp["expr"]) if has_expr(sp) else None) for sp in specs]
        self._derived = self._compile_derived(specs)
        self.free: list[int] = []
        lo_l: list[float] = []
        hi_l: list[float] = []
        for i, s in enumerate(specs):
            if not bool(s.get("vary", False)) or self.tie[i] is not None or self.expr[i]:
                continue
            lo_raw, hi_raw = s.get("min"), s.get("max")
            lo = -math.inf if lo_raw is None else float(lo_raw)
            hi = math.inf if hi_raw is None else float(hi_raw)
            if not (math.isfinite(lo) and math.isfinite(hi)) or not lo < hi:
                raise ValueError(f"varying parameter {self.names[i]} needs finite min < max")
            if not lo <= self.values[i] <= hi:
                raise ValueError(f"parameter {self.names[i]} starts outside [{lo:g}, {hi:g}]")
            self.free.append(i)
            lo_l.append(lo)
            hi_l.append(hi)
        self.lo = np.array(lo_l, dtype=float)
        self.span = np.array(hi_l, dtype=float) - self.lo
        if self._derived:  # the start values of derived parameters are what they evaluate to
            v = self.values.copy()
            if self.free:
                v[self.free] = self.values[self.free]
            self._eval_derived(v)
            for i, _tree, _row in self._derived:
                lf = layer_field(self.names[i])
                if lf and lf[1] in _NON_NEGATIVE and v[i] < 0:
                    raise ValueError(f"parameter {self.names[i]} starts at {v[i]:g}, but a "
                                     f"{lf[1]} cannot be negative")
            self.values = v

    def _compile_derived(
        self, specs: list[dict[str, Any]]
    ) -> list[tuple[int, Expr, list[tuple[str, int]]]]:
        """Derived parameters in evaluation order: (index, expression, [(name, index)])."""
        trees: dict[int, Expr] = {}
        for i, text in enumerate(self.expr):
            if text is None:
                continue
            n = self.names[i]
            if self.tie[i] is not None:
                raise ValueError(f"parameter {n} has both an expression and a tie; use one")
            if bool(specs[i].get("vary", False)):
                raise ValueError(f"parameter {n} is derived from an expression, so it cannot "
                                 "also vary")
            try:
                trees[i] = compile_expr(text)
            except ExprError as exc:
                raise ValueError(f"parameter {n}: {exc}") from exc
        deps: dict[int, list[tuple[str, int]]] = {}
        for i, tree in trees.items():
            row = []
            for name in sorted(tree.names):
                if name not in self.index:
                    raise ValueError(f"parameter {self.names[i]}: the expression uses {name}, "
                                     "which is not a parameter of the model")
                row.append((name, self.root[self.index[name]]))
            deps[i] = row
        try:
            order = topological_order({self.names[i]: [self.names[j] for _, j in row]
                                       for i, row in deps.items()})
        except ExprError as exc:
            raise ValueError(f"derived parameters refer to each other in a loop "
                             f"({str(exc).split(': ')[-1]})") from exc
        return [(self.index[n], trees[self.index[n]], deps[self.index[n]]) for n in order]

    def _resolve(self, i: int) -> int:
        seen = {i}
        while self.tie[i] is not None:
            i = self.index[str(self.tie[i])]
            if i in seen:
                raise ValueError("parameter ties form a cycle")
            seen.add(i)
        return i

    def x0(self) -> NDArray[np.float64]:
        if not self.free:
            return np.zeros(0)
        return np.asarray((self.values[self.free] - self.lo) / self.span, dtype=float)

    def full(self, x: NDArray[np.float64]) -> NDArray[np.float64]:
        """All parameter values for normalised free vector ``x`` (ties applied)."""
        v = self.values.copy()
        if self.free:
            v[self.free] = self.lo + x * self.span
        self._eval_derived(v)
        return np.asarray(v[self.root], dtype=float)

    def _eval_derived(self, v: NDArray[np.float64]) -> None:
        for i, tree, row in self._derived:
            try:
                v[i] = tree.evaluate({n: float(v[j]) for n, j in row})
            except ExprError as exc:
                raise ValueError(f"parameter {self.names[i]} = {tree.text}: {exc}") from exc

    def get(self, v: NDArray[np.float64], name: str, default: float) -> float:
        i = self.index.get(name)
        return default if i is None else float(v[i])


def validate_model(
    specs: list[dict[str, Any]], channels: list[dict[str, Any]], graded: Collection[int] = ()
) -> int:
    """Refuse a model that cannot mean what it says; return the layer count.

    A misspelled name, or a varied parameter the model never reads, would
    otherwise be fitted as a flat direction and reported as perfectly
    determined. Every name must be a canonical layer field (``L1.sld``, not
    ``L01.sld``) or a scale/background some channel uses; every layer needs an
    SLD and every interior layer a thickness; the fields that mean nothing
    (incident-medium thickness, roughness and msld, substrate thickness) may
    not vary, and L0.msld must be 0; msld may vary only with a polarised
    channel; and
    thickness/roughness bounds must be non-negative (the engine treats
    values <= 0 as absent, a region with no gradient). A ``graded`` layer's
    SLD is its knots (``L{i}.knot{j}.sld``, checked by ``calc.refl_graded``),
    so it needs no ``L{i}.sld`` and may not vary one.
    """
    globals_used = {str(c.get("scale", "scale")) for c in channels}
    globals_used |= {str(c.get("background", "background")) for c in channels}
    # The instrument values of a data set (calc.refl_instrument), named per channel like scale.
    globals_used |= {str(c.get("theta_offset", "theta_offset")) for c in channels}
    globals_used |= {str(c.get("sample_broadening", "sample_broadening")) for c in channels}
    layers: dict[int, set[str]] = {}
    for s in specs:
        name = str(s["name"])
        kf = knot_field(name)
        if kf:
            layers.setdefault(kf[0], set()).add("knot")
            continue
        lf = layer_field(name)
        if lf:
            i, field = lf
            if field not in LAYER_FIELDS:
                raise ValueError(f"unknown layer field in parameter {name}")
            layers.setdefault(i, set()).add(field)
        elif name not in globals_used:
            raise ValueError(
                f"parameter {name} is not a layer field or a scale/background any channel uses"
            )
    if not layers:
        raise ValueError("the model has no layer parameters")
    n = max(layers) + 1
    if n < 2:
        raise ValueError("need at least 2 layers (incident medium + substrate)")
    for i in range(n):
        fields = layers.get(i, set())
        if "sld" not in fields and i not in graded:
            raise ValueError(f"layer {i} has no L{i}.sld parameter")
        if 0 < i < n - 1 and "thickness" not in fields:
            raise ValueError(f"interior layer {i} has no L{i}.thickness parameter")
    meaningless = {"L0.thickness", "L0.roughness", "L0.msld", "L0.mangle",
                   f"L{n - 1}.thickness"}
    meaningless |= {layer_param_name(i, "sld") for i in graded}
    polarised = any(c.get("spin") in POLARISED for c in channels)
    for s in specs:
        name = str(s["name"])
        varies = bool(s.get("vary")) and s.get("tie") in (None, "") and not has_expr(s)
        lf = layer_field(name)
        if name in meaningless and varies:
            raise ValueError(f"{name} has no effect on the model and cannot be fitted")
        if name == "L0.msld" and float(s["value"]) != 0:
            raise ValueError("L0.msld must be 0: the incident medium is not magnetic")
        if lf and lf[1] in ("msld", "mangle") and varies and not polarised:
            raise ValueError(f"{name} cannot be fitted without a polarised (+/-) channel")
        if lf and lf[1] in ("dead_above", "dead_below"):
            if lf[0] in (0, n - 1):
                raise ValueError(f"{name}: the incident medium and the substrate are not "
                                 "magnetic layers and have no dead layers")
            if "msld" not in layers.get(lf[0], set()):
                raise ValueError(f"{name} needs L{lf[0]}.msld: a dead layer is part of a "
                                 "magnetic layer where the moment is zero")
        if lf and lf[1] == "mangle" and varies and "msld" not in layers.get(lf[0], set()):
            raise ValueError(f"{name} has no effect without L{lf[0]}.msld, the magnetic SLD "
                             "it turns")
        if lf and lf[1] in _NON_NEGATIVE:
            lo = s.get("min")
            if (float(s["value"]) < 0 and not has_expr(s)) or (
                    varies and lo is not None and float(lo) < 0):
                raise ValueError(f"{name} must be non-negative (value and min)")
    return n


def layer_magnetics(
    params: ReflParams, v: NDArray[np.float64], n_layers: int
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Per-layer ``(msld, mangle in degrees)``, 0 where a layer has none."""
    msld = [params.get(v, layer_param_name(i, "msld"), 0.0) for i in range(n_layers)]
    angle = [params.get(v, layer_param_name(i, "mangle"), 0.0) for i in range(n_layers)]
    return np.asarray(msld, dtype=float), np.asarray(angle, dtype=float)


def along_guide(params: ReflParams, v: NDArray[np.float64], layer: int) -> float:
    """``msld * cos(mangle)``: the part of a layer's magnetic SLD along the guide field,
    which is all a non-flip channel of a collinear stack sees. Exactly ``msld`` when the
    layer has no ``mangle``."""
    m = params.get(v, layer_param_name(layer, "msld"), 0.0)
    # cos(0) is exactly 1.0, so a layer without a mangle keeps its msld bit for bit.
    return m * math.cos(math.radians(params.get(v, layer_param_name(layer, "mangle"), 0.0)))


def layer_stack(
    params: ReflParams, v: NDArray[np.float64], n_layers: int, spin: int
) -> NDArray[np.float64]:
    """(M, 4) Parratt layer array for one spin state (0 = none, ±1).

    Converts ``isld`` (positive = absorption) to the engine's sign. A tilted layer
    contributes its along-guide part (``along_guide``): the scalar view of a stack the
    spin matrix engine computes exactly."""
    rows = []
    for i in range(n_layers):
        sld = params.get(v, layer_param_name(i, "sld"), 0.0)
        if spin:
            sld += spin * along_guide(params, v, i)
        rows.append([
            params.get(v, layer_param_name(i, "thickness"), 0.0),
            sld,
            -params.get(v, layer_param_name(i, "isld"), 0.0),
            params.get(v, layer_param_name(i, "roughness"), 0.0),
        ])
    return np.asarray(rows, dtype=float)


def _per_point(value: Any, n: int, what: str, index: int, *, zero: bool = False
               ) -> NDArray[np.float64] | float | None:
    """One positive number (``zero``: or 0), or one per point, or None."""
    if value is None:
        return None
    a = np.asarray(value, dtype=float)
    bad = np.any(a < 0 if zero else a <= 0) or not np.all(np.isfinite(a))
    if a.ndim > 1 or (a.ndim == 1 and a.size != n) or bad:
        kind = "not negative" if zero else "positive"
        raise ValueError(f"channel {index}: {what} must be one {kind} number, or one per point")
    return float(a) if a.ndim == 0 else a.ravel()


class ReflChannel:
    """One measured curve: q, r, optional dr/dq, spin and Q window."""

    def __init__(self, spec: dict[str, Any], index: int) -> None:
        q = np.asarray(spec["q"], dtype=float).ravel()
        r = np.asarray(spec["r"], dtype=float).ravel()
        if q.size != r.size:
            raise ValueError(f"channel {index}: q and r must have the same length")
        dr, dq = spec.get("dr"), spec.get("dq")
        self.dr = None if dr is None else np.asarray(dr, dtype=float).ravel()
        self.dq = None if dq is None else np.asarray(dq, dtype=float).ravel()
        for arr, name in ((self.dr, "dr"), (self.dq, "dq")):
            if arr is not None and arr.size != q.size:
                raise ValueError(f"channel {index}: {name} must match q in length")
        if self.dq is not None and spec.get("dq_is_fwhm"):
            self.dq = self.dq * FWHM_TO_SIGMA
        self.resolution = spec.get("resolution")
        if self.dq is not None and self.resolution is not None:
            raise ValueError(f"channel {index}: give a dq column or a dQ/Q resolution, not both")
        spin_map: dict[str | None, int] = {None: 0, "": 0, "+": 1, "-": -1, "+-": 1, "-+": -1}
        spin = spec.get("spin")
        if spin not in spin_map:
            raise ValueError(f"channel {index}: spin must be null, '+', '-', '+-' or '-+'")
        # The INCIDENT spin; a spin-flip channel ("+-": incident +, outgoing -) flips it.
        self.spin: int = spin_map[spin]
        self.flip: bool = spin in ("+-", "-+")
        self.xs: str | None = (None if not spin else spin if self.flip
                               else spin * 2)  # "++" "--" "+-" "-+"
        self.sample = str(spec.get("stack") or "S1")  # calc.refl_sets
        self.scale_name = str(spec.get("scale", "scale"))
        self.background_name = str(spec.get("background", "background"))
        # Instrument values of this data set (calc.refl_instrument): the parameters' names, and
        # the wavelength (angstrom) and beam divergence (FWHM, degrees) they are read with.
        self.offset_name = str(spec.get("theta_offset", "theta_offset"))
        self.broadening_name = str(spec.get("sample_broadening", "sample_broadening"))
        self.wavelength = _per_point(spec.get("wavelength"), q.size, "wavelength", index)
        self.divergence = _per_point(spec.get("angular_divergence"), q.size,
                                     "angular_divergence", index, zero=True)
        self.smearing = str(spec.get("smearing") or "fine")  # or "data_points" (calc.refl_smear)
        if self.smearing not in ("fine", "data_points"):
            raise ValueError(f"channel {index}: smearing must be 'fine' or 'data_points'")
        self.label = str(spec.get("label") or f"channel {index}")
        q_min = spec.get("q_min")
        q_max = spec.get("q_max")
        mask = np.isfinite(q) & np.isfinite(r) & (q > 0)
        if q_min is not None:
            mask &= q >= float(q_min)
        if q_max is not None:
            mask &= q <= float(q_max)
        if self.dq is not None:
            mask &= np.isfinite(self.dq) & (self.dq >= 0)
        self.q_all, self.r_all, self.mask = q, r, mask

    @property
    def spin_label(self) -> str | None:
        if self.flip:
            return "+-" if self.spin == 1 else "-+"
        return {0: None, 1: "+", -1: "-"}[self.spin]

    def points(self, weighting: str) -> NDArray[np.bool_]:
        m = self.mask.copy()
        if weighting == "dr":
            if self.dr is None:
                raise ValueError(f"{self.label}: weighting 'dr' needs a dR column")
            m &= np.isfinite(self.dr) & (self.dr > 0)
        else:
            m &= self.r_all > 0
        if not m.any():
            raise ValueError(f"{self.label}: no usable points in the Q window")
        return np.asarray(m, dtype=bool)
