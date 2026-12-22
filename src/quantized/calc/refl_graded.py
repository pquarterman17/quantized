r"""Graded (spline) SLD layers as reflectivity fit parameters (S2).

Pure calc layer, used by :mod:`quantized.calc.refl_fit` and
:mod:`quantized.calc.refl_dream`. A graded film layer's SLD(z) runs through
``K >= 2`` knots and is cut into thin slabs exactly as the Model mode's
``/spline-sld`` route does it: ``calc.sld.spline_sld`` (golden vs MATLAB
``splineSLD``) over ``[0, t]``, then midpoint slabs (``profile_to_layers``'
rule, golden vs ``profileToLayers``). So a fitted model simulates the same in
the Model mode.

Parameterisation
----------------
The knots are ordinary named parameters, in the same bound-normalised vector
as the slab fields (``ReflParams``): ``L{i}.knot{j}.sld`` for ``j = 0..K-1``
(required), and optionally ``L{i}.knot{j}.isld`` — absorption knots, positive
= absorption like ``isld``, all K or none. Each has its own value, vary flag,
``min``/``max`` and tie. A graded layer is declared by a spec
``{"layer", "positions", "method", "slices"}``:

* ``positions`` — the knots' depths as FRACTIONS of the layer thickness
  (0 = top, 1 = bottom; strictly increasing, within [0, 1]; default evenly
  spaced), so a fitted ``L{i}.thickness`` stretches the profile;
* ``method`` — ``pchip`` (default), ``spline``, ``makima`` or ``linear``;
* ``slices`` — the slab count, FIXED for the whole fit so the objective stays
  continuous in thickness (default ~2 Å per slab at the starting thickness,
  4..200: the Model mode's ``gradedSlices`` rule).

``L{i}.roughness`` is the interface above the first slab; the slabs' own
interfaces are sharp (the profile is the grading). Without isld knots,
``L{i}.isld`` is a uniform absorption over the slabs, and ``L{i}.msld`` is
always a uniform magnetic SLD. ``L{i}.sld`` means nothing for a graded layer
and may not vary.
"""

from __future__ import annotations

import copy
import math
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_dead import (
    Dead,
    core_rows,
    dead_layer_rows,
    declared_dead,
    rows_per_layer,
)
from quantized.calc.refl_drift import check_drift_model
from quantized.calc.refl_mixture import Mixture, split_mixture, stack_labels
from quantized.calc.refl_model import (
    ReflParams,
    along_guide,
    has_expr,
    knot_field,
    layer_magnetics,
    layer_param_name,
    layer_stack,
    validate_model,
)
from quantized.calc.refl_period import RowBlock, expand_rows
from quantized.calc.refl_repeat import (
    RepeatBlock,
    check_tops,
    drift_name,
    engine_row_count,
    parse_blocks,
    row_blocks,
    split_blocks,
    split_tops,
    top_name,
)
from quantized.calc.refl_section_cache import SectionCache
from quantized.calc.refl_sets import PRIMARY, SetParams, Sets, split_sets
from quantized.calc.refl_spin_model import needs_spin_matrix
from quantized.calc.sld import spline_sld

__all__ = ["MAX_KNOTS", "MAX_SLICES", "METHODS", "GradedLayer", "ReflStack", "default_slices",
           "model_stack"]

MAX_KNOTS = 64
MAX_SLICES = 400
METHODS = ("pchip", "spline", "makima", "linear")


def default_slices(thickness: float) -> int:
    """About 2 Å per slab, 4..200 (the Model mode's ``gradedSlices`` rule)."""
    t = float(thickness)
    return int(min(200, max(4, math.ceil(t / 2)))) if math.isfinite(t) else 4


@dataclass(frozen=True)
class GradedLayer:
    """One validated graded layer: knot parameter names and how to slice it."""

    layer: int
    positions: NDArray[np.float64]
    method: str
    slices: int
    sld: tuple[str, ...]
    isld: tuple[str, ...]  # empty: no absorption knots


class ReflStack:
    """The model's Parratt stack: slab rows, each graded layer cut into slabs."""

    def __init__(self, n_layers: int, graded: Iterable[GradedLayer] = ()) -> None:
        self.n_layers = n_layers
        self.graded = {g.layer: g for g in graded}
        # A second, non-interfering stack (calc.refl_mixture); None = one stack.
        self.mixture: Mixture | None = None
        # The other samples of a joint fit (calc.refl_sets); None = one sample. ``sample`` is
        # the one this stack object builds rows for (see for_sample).
        self.sets: Sets | None = None
        self.sample = PRIMARY
        # Repeat blocks of the first stack (calc.refl_repeat); () = none.
        self.blocks: tuple[RepeatBlock, ...] = ()
        # True: some channel or layer needs the spin matrix engine (calc.refl_spin_model).
        self.matrix = False
        # Layers written as dead / core / dead rows (calc.refl_dead); {} = none.
        self.dead: dict[int, Dead] = {}
        # Spin-matrix curves already computed (calc.refl_spin_model), shared by the views.
        self.xs_cache = SectionCache()
        self.xs_state: dict[Any, Any] = {}
        # Parameter names applied after the model's curves (scale, background, instrument
        # values): a step in one of them leaves the cross sections as they were.
        self.inert: frozenset[str] = frozenset()

    def for_sample(self, sample: str) -> ReflStack:
        """The same model read through one sample's parameters (``S2.L1.sld`` where given)."""
        if sample == self.sample:
            return self
        if sample != PRIMARY and (self.sets is None or sample not in self.sets.ids):
            raise ValueError(f"sample {sample} is not part of the model")
        view = copy.copy(self)
        view.sample = sample
        return view

    def for_channel(self, ch: Any) -> ReflStack:
        """The stack that builds ``ch``'s rows: its sample's."""
        return self.for_sample(ch.sample)

    def samples(self) -> list[str]:
        """Every sample the model has: the first, then the others."""
        return [PRIMARY, *(self.sets.ids if self.sets else [])]

    def build_magnetic(self, params: ReflParams, v: NDArray[np.float64]
                       ) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
        """``(rows, msld, mangle)`` for the spin matrix engine: the nuclear (M, 4) rows plus
        each row's magnetic SLD and angle (this sample's view of the parameters). Every slab
        of a graded layer carries that layer's magnetic SLD and angle, constant across it."""
        if self.sample != PRIMARY:
            params = SetParams(params, self.sample)  # type: ignore[assignment]
        msld, angle = layer_magnetics(params, v, self.n_layers)
        rows, sizes = self._layer_rows(params, v, 0)
        if self.graded or self.dead:
            msld, angle = np.repeat(msld, sizes), np.repeat(angle, sizes)
            if self.dead:
                msld = msld * core_rows(sizes, self.dead)
        if self.blocks:
            wide = expand_rows(np.column_stack([rows, msld, angle]),
                               row_blocks(sizes, self.blocks, self.tops(params, v),
                                      self.drifts(params, v)))
            rows, msld, angle = wide[:, :4], wide[:, 4], wide[:, 5]
        return rows, msld, angle

    def tops(self, params: Any, v: NDArray[np.float64]) -> list[float | None]:
        """Each block's own top roughness (``repeat{k}.top_roughness``), None where not given."""
        out: list[float | None] = []
        for k in range(len(self.blocks)):
            t = params.get(v, top_name(k), math.nan)
            out.append(None if math.isnan(t) else t)
        return out

    def drifts(self, params: Any, v: NDArray[np.float64]) -> list[tuple[float, float]]:
        """Each block's ``(thickness, roughness)`` drift, 0 where not given."""
        return [(params.get(v, drift_name(k, "thickness"), 0.0),
                 params.get(v, drift_name(k, "roughness"), 0.0))
                for k in range(len(self.blocks))]

    @property
    def has_repeats(self) -> bool:
        """Whether any stack of the model has a repeat block (``calc.refl_repeat``)."""
        return bool(self.blocks) or bool(self.mixture is not None and self.mixture.blocks)

    @property
    def n_rows(self) -> int:
        """Rows the engine sees (a model evaluation's cost scales with it)."""
        per = [self.graded[i].slices if i in self.graded else n
               for i, n in enumerate(rows_per_layer(self.n_layers, self.dead))]
        return engine_row_count(per, self.blocks)

    def _layer_rows(self, params: Any, v: NDArray[np.float64], spin: int
                    ) -> tuple[NDArray[np.float64], list[int]]:
        """``(rows, sizes)``: the engine rows of the listed layers (a graded one is cut into
        slabs) and how many rows each layer contributes. ``params`` is already this sample's."""
        base = layer_stack(params, v, self.n_layers, spin)
        if not self.graded and not self.dead:
            return base, [1] * self.n_layers
        parts = [_layer_part(self, params, v, base, i, spin) for i in range(self.n_layers)]
        return np.asarray(np.vstack(parts), dtype=float), [p.shape[0] for p in parts]

    def compact(self, params: ReflParams, v: NDArray[np.float64], spin: int
                ) -> tuple[NDArray[np.float64], list[RowBlock]]:
        """``(rows, blocks)``: one period of every repeat block written once, and the blocks in
        row indices (``calc.refl_period``): the engine's input without the repetition."""
        if self.sample != PRIMARY:
            params = SetParams(params, self.sample)  # type: ignore[assignment]
        rows, sizes = self._layer_rows(params, v, spin)
        if not self.blocks:
            return rows, []
        return rows, row_blocks(sizes, self.blocks, self.tops(params, v),
                                      self.drifts(params, v))

    def build(self, params: ReflParams, v: NDArray[np.float64], spin: int) -> NDArray[np.float64]:
        """(M, 4) engine rows for one spin state (0 = none, ±1), repeat blocks written out."""
        rows, blocks = self.compact(params, v, spin)
        return expand_rows(rows, blocks) if blocks else rows

    def profiles(self, params: ReflParams, v: NDArray[np.float64], spin: int
                 ) -> list[tuple[str | None, NDArray[np.float64]]]:
        """Engine rows to draw as SLD profiles: one, or one per stack of a mixture
        (named with its share of the area)."""
        rows = self.build(params, v, spin)
        if self.mixture is None:
            return [(None, rows)]
        first, second = stack_labels(self.mixture.fraction(params, v, self.sample))
        return [(first, rows), (second, self.mixture.second_rows(params, v, spin, self.sample))]


def _layer_part(stack: ReflStack, params: Any, v: NDArray[np.float64],
                base: NDArray[np.float64], i: int, spin: int) -> NDArray[np.float64]:
    """The engine rows of layer ``i``: a graded layer's slabs, a dead layer's split, or the row."""
    row = base[i]
    g = stack.graded.get(i)
    if g is not None:
        return np.asarray(_slabs(g, params, v, row, spin), dtype=float)
    d = stack.dead.get(i)
    if d is None:
        return np.asarray(row[None, :], dtype=float)
    return dead_layer_rows(base, params, v, i, d, spin)


def _profile(g: GradedLayer, t: float, knots: list[float]) -> NDArray[np.float64]:
    """Midpoint slab values of the knots' interpolant over [0, t]."""
    _, s = spline_sld(g.positions * t, knots, z_range=(0.0, t), n_points=g.slices + 1,
                      method=g.method)
    return np.asarray(0.5 * (s[:-1] + s[1:]), dtype=float)


def _slabs(g: GradedLayer, params: ReflParams, v: NDArray[np.float64],
           row: NDArray[np.float64], spin: int) -> NDArray[np.float64]:
    t = float(row[0])
    knots = [float(v[params.index[n]]) for n in g.sld]
    shift = spin * along_guide(params, v, g.layer) if spin else 0.0
    if not t > 0:  # only a tie can get here; a zero-thickness layer is absent
        return np.array([[0.0, knots[0] + shift, row[2], row[3]]])
    out = np.zeros((g.slices, 4))
    out[:, 0] = t / g.slices
    out[:, 1] = _profile(g, t, knots) + shift
    # The engine's absorption sign is negative (layer_stack, BUG-029).
    out[:, 2] = (-_profile(g, t, [float(v[params.index[n]]) for n in g.isld]) if g.isld
                 else row[2])
    out[0, 3] = row[3]
    return out


def model_stack(
    parameters: list[dict[str, Any]],
    channels: list[dict[str, Any]],
    graded: list[dict[str, Any]] | None = None,
    repeats: list[dict[str, Any]] | None = None,
) -> ReflStack:
    """Validate the whole model (``validate_model`` plus the graded layers and the repeat
    blocks) and return its stack. Raises ``ValueError`` naming the first problem."""
    needs_matrix = needs_spin_matrix(parameters, channels)
    parameters, tops = split_tops(parameters)
    specs_a, specs_b = split_blocks(repeats)
    before_mixture = parameters
    parameters, mixture = split_mixture(parameters, channels)
    second_params = [p for p in before_mixture if str(p["name"]).startswith("B.")]
    parameters, sets = split_sets(parameters, channels)
    specs = list(graded or [])
    ids: list[int] = []
    for g in specs:
        layer = g.get("layer")
        if not isinstance(layer, int) or isinstance(layer, bool):
            raise ValueError("each graded layer needs an integer 'layer'")
        if layer in ids:
            raise ValueError(f"layer {layer} is declared graded more than once")
        ids.append(layer)
    by_name = {str(p["name"]): p for p in parameters}
    knots: dict[int, dict[str, list[int]]] = {}
    for name in by_name:
        kf = knot_field(name)
        if kf is None:
            continue
        if kf[0] not in ids:
            raise ValueError(f"parameter {name} belongs to no graded layer (declare layer "
                             f"{kf[0]} graded)")
        knots.setdefault(kf[0], {"sld": [], "isld": []})[kf[2]].append(kf[1])
    n = validate_model(parameters, channels, graded=ids)
    if sets is not None:
        sets.validate(parameters, channels, n, ids)
    stack = ReflStack(n, [_graded(g, n, by_name, knots.get(g["layer"], {})) for g in specs])
    stack.dead = declared_dead([str(p["name"]) for p in parameters]
                               + [str(p["name"]) for cell in (sets.cells.values() if sets else ())
                                  for p in cell])
    for i in stack.dead:
        if i in stack.graded:
            raise ValueError(f"layer {i} is graded and has dead layers: a graded layer's moment "
                             "is constant over its slabs, so give the dead layers as layers of "
                             "their own")
    stack.blocks = parse_blocks(specs_a, n)
    blocks_b: tuple[RepeatBlock, ...] = ()
    if specs_b:
        if mixture is None:
            raise ValueError("a repeat block of the second stack needs a mixture of two stacks")
        blocks_b = parse_blocks(specs_b, mixture.n_layers, second=True, label="second stack: ")
        mixture.blocks = blocks_b
    check_tops(tops, stack.blocks, blocks_b)
    check_drift_model(tops, stack.blocks, blocks_b, parameters,
                      [{**p, "name": str(p["name"])[2:]} for p in second_params], ids,
                      sets.cells if sets is not None else None)
    stack.mixture = mixture
    stack.matrix = needs_matrix
    stack.inert = frozenset(str(c.get(k, k)) for c in channels
                            for k in ("scale", "background", "theta_offset", "sample_broadening"))
    stack.sets = sets
    return stack


def _varies(p: dict[str, Any] | None) -> bool:
    return (p is not None and bool(p.get("vary")) and p.get("tie") in (None, "")
            and not has_expr(p))


def _graded(g: dict[str, Any], n: int, by_name: dict[str, dict[str, Any]],
            knots: dict[str, list[int]]) -> GradedLayer:
    i = int(g["layer"])
    if not 0 < i < n - 1:
        raise ValueError(f"graded layer {i} must be a film layer (not the incident medium "
                         "or the substrate)")
    sld = sorted(knots.get("sld", []))
    k = len(sld)
    if k < 2:
        raise ValueError(f"graded layer {i} needs at least 2 knots (L{i}.knot0.sld, "
                         f"L{i}.knot1.sld, ...)")
    if k > MAX_KNOTS:
        raise ValueError(f"graded layer {i} has {k} knots (limit {MAX_KNOTS})")
    if sld != list(range(k)):
        raise ValueError(f"the knots of graded layer {i} must be numbered knot0..knot{k - 1} "
                         "without gaps")
    isld = sorted(knots.get("isld", []))
    if isld and isld != sld:
        raise ValueError(f"graded layer {i}: give an isld for every knot or for none")
    if isld and _varies(by_name.get(layer_param_name(i, "isld"))):
        raise ValueError(f"L{i}.isld has no effect when graded layer {i} has isld knots")
    names = [f"L{i}.knot{j}.{f}" for f in ("sld", "isld") for j in range(k)
             if f == "sld" or isld]
    for name in names:
        p = by_name[name]
        lo, hi = p.get("min"), p.get("max")
        if _varies(p) and not (lo is not None and hi is not None and math.isfinite(lo)
                               and math.isfinite(hi) and lo < hi):
            raise ValueError(f"varying parameter {name} needs finite min < max")
    raw = g.get("positions")
    pos = np.linspace(0.0, 1.0, k) if raw is None else np.asarray(raw, dtype=float).ravel()
    if pos.size != k:
        raise ValueError(f"graded layer {i} needs one position per knot ({k}), got {pos.size}")
    if not np.all(np.isfinite(pos)) or pos.min() < 0 or pos.max() > 1:
        raise ValueError(f"the knot positions of graded layer {i} must lie within [0, 1] "
                         "(fractions of its thickness)")
    if np.any(np.diff(pos) <= 0):
        raise ValueError(f"the knot positions of graded layer {i} must be strictly increasing")
    method = g.get("method") or "pchip"
    if method not in METHODS:
        raise ValueError(f"graded layer {i}: method must be one of {METHODS}")
    tp = by_name[layer_param_name(i, "thickness")]
    t_min = tp.get("min")
    if float(tp["value"]) <= 0 or (_varies(tp) and (t_min is None or float(t_min) <= 0)):
        raise ValueError(f"graded layer {i} needs a thickness above 0 (value and min)")
    slices = g.get("slices")
    slices = default_slices(float(tp["value"])) if slices is None else slices
    if not isinstance(slices, int) or isinstance(slices, bool) or not 1 <= slices <= MAX_SLICES:
        raise ValueError(f"graded layer {i}: slices must be an integer in 1..{MAX_SLICES}")
    return GradedLayer(i, pos, str(method), slices,
                       tuple(f"L{i}.knot{j}.sld" for j in range(k)),
                       tuple(f"L{i}.knot{j}.isld" for j in range(k)) if isld else ())
