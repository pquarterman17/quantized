r"""Magnetic dead layers: the part of a magnetic layer at its interfaces with no moment.

Pure calc layer. refl1d's ``Magnetism(dead_below=, dead_above=)`` (``refl1d/sample/magnetism.py``)
shifts the magnetic interfaces of a layer against the nuclear ones: a thickness at the layer's
lower (substrate side) and upper (surface side) end where the nuclear SLD is the layer's own and
the magnetic SLD is zero. Here a layer with ``L{i}.dead_above`` and/or ``L{i}.dead_below`` (Å,
ordinary parameters: fixed, free, tied, an expression, one per data set as ``S2.L1.dead_above``)
is written as up to three rows, top to bottom, all with the layer's nuclear SLD:

    dead_above (moment 0)  /  core (the layer's moment)  /  dead_below (moment 0)

and the layer's row count follows what the model DECLARES, not the values: a dead layer of
0 Å is a row of zero thickness, so the fitted value can cross 0 with no change of structure and
a finite-difference slope there is clean. A layer that declares neither field is the single row
it always was, bit for bit.

Roughness, the rule refl1d follows (``Magnetism.render`` in ``refl1d/sample/layers.py``): the
magnetic interface above the core has the width of the layer's own interface (``L{i}.roughness``),
the one below the core the width of the nuclear interface under the layer (the roughness of the
next layer's row); the nuclear interfaces keep their widths. Here that is the roughness of the
row ABOVE each new row: ``dead_above`` and the core both carry ``L{i}.roughness`` and the
``dead_below`` row carries the next layer's. (refl1d also lets the magnetism have interface
widths of its own; that is not offered.) In a repeat block the magnetic edge under its LAST layer
is written with the roughness of the next row, and a block repeats rows alike, so in every period
but the last that is the block's own repeat interface, ``L{first}.roughness``, which this does
not follow: use a dead layer on the last layer of a block only if the two are alike.

Dead layers that do not fit in the layer. At the start values ``dead_above + dead_below`` may not
exceed the thickness (refused with a sentence). A fit may move there: both are then scaled
down together to the thickness, so the core has none and the moment is gone; the result carries
a warning saying so (:func:`overfull`).
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from typing import Any, NamedTuple

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_model import ReflParams, along_guide, layer_param_name
from quantized.calc.refl_sets import PRIMARY, SetParams

__all__ = ["DEAD_FIELDS", "Dead", "core_rows", "dead_layer_rows", "dead_split", "declared_dead",
           "dead_notes", "check_dead_start", "overfull", "rows_per_layer"]

DEAD_FIELDS = ("dead_above", "dead_below")
_NAME = re.compile(r"^(?:S[0-9]+\.)?(?:B\.)?L(0|[1-9][0-9]*)\.(dead_above|dead_below)$", re.ASCII)


class Dead(NamedTuple):
    """Which dead fields a layer declares."""

    above: bool
    below: bool

    @property
    def rows(self) -> int:
        return 1 + int(self.above) + int(self.below)


def declared_dead(names: Iterable[str]) -> dict[int, Dead]:
    """The layers that declare a dead field in any of ``names`` (a data set's cell of the layer
    counts: every data set has the same rows)."""
    out: dict[int, list[bool]] = {}
    for n in names:
        m = _NAME.match(str(n))
        if m:
            flags = out.setdefault(int(m.group(1)), [False, False])
            flags[DEAD_FIELDS.index(m.group(2))] = True
    return {i: Dead(a, b) for i, (a, b) in sorted(out.items())}


def rows_per_layer(n_layers: int, dead: dict[int, Dead]) -> list[int]:
    """Rows each layer gives the engine, a dead layer's split included (graded layers aside)."""
    return [dead[i].rows if i in dead else 1 for i in range(n_layers)]


def _thickness(params: Any, v: NDArray[np.float64], layer: int, field: str) -> float:
    return max(float(params.get(v, layer_param_name(layer, field), 0.0)), 0.0)


def core_rows(sizes: list[int], dead: dict[int, Dead]) -> NDArray[np.float64]:
    """1 for every row that carries its layer's moment, 0 for the dead rows of a split layer."""
    out = []
    for i, n in enumerate(sizes):
        d = dead.get(i)
        flags = [1.0] * n
        if d is not None:
            if d.above:
                flags[0] = 0.0
            if d.below:
                flags[-1] = 0.0
        out.extend(flags)
    return np.asarray(out, dtype=float)


def split(t: float, above: float, below: float) -> tuple[float, float, float]:
    """``(dead_above, core, dead_below)`` thicknesses; both dead layers scaled together to
    ``t`` when they do not fit, so the core is 0 then."""
    s = above + below
    if s > t:
        f = t / s if s > 0 else 0.0
        return above * f, 0.0, below * f
    return above, t - s, below


def overfull(params: ReflParams, v: NDArray[np.float64], dead: dict[int, Dead],
             sample: str | None = None) -> list[int]:
    """The layers whose dead layers do not fit in them at values ``v`` (``sample``'s own cells
    where it gives them), by index."""
    view: Any = params if sample in (None, PRIMARY) else SetParams(params, str(sample))
    out = []
    for i, d in dead.items():
        t = float(view.get(v, layer_param_name(i, "thickness"), 0.0))
        a = _thickness(view, v, i, "dead_above") if d.above else 0.0
        b = _thickness(view, v, i, "dead_below") if d.below else 0.0
        if a + b > t * (1.0 + 1e-12) + 1e-12:
            out.append(i)
    return out


class _SecondParams:
    """The second stack's parameters under their plain names (``L2.thickness``)."""

    def __init__(self, params: ReflParams) -> None:
        self._p = params

    def get(self, v: NDArray[np.float64], name: str, default: float) -> float:
        return self._p.get(v, "B." + name, default)


def _overfull_all(params: ReflParams, v: NDArray[np.float64], stack: Any
                  ) -> list[tuple[str, int]]:
    """``(stack label, layer)`` of every layer whose dead layers do not fit at ``v``."""
    out: list[tuple[str, int]] = []
    if stack.dead:
        for sid in stack.samples():
            out += [(sid, i) for i in overfull(params, v, stack.dead, sid)]
    mix = stack.mixture
    if mix is not None and mix.dead:
        second: Any = _SecondParams(params)
        out += [("B", i) for i in mix.dead
                if _fits(second, v, i, mix.dead[i])]
    return out


def _fits(view: Any, v: NDArray[np.float64], i: int, d: Dead) -> bool:
    t = float(view.get(v, layer_param_name(i, "thickness"), 0.0))
    a = _thickness(view, v, i, "dead_above") if d.above else 0.0
    b = _thickness(view, v, i, "dead_below") if d.below else 0.0
    return a + b > t * (1.0 + 1e-12) + 1e-12


def _where(label: str, i: int) -> str:
    return f"layer {i}" + ("" if label == "S1" else " of the second stack" if label == "B"
                           else f" of data set {label}")


def check_dead_start(params: ReflParams, v: NDArray[np.float64], stack: Any) -> None:
    """Refuse a model whose dead layers do not fit in their layer at the start values."""
    bad = _overfull_all(params, v, stack)
    if bad:
        label, i = bad[0]
        raise ValueError(
            f"the dead layers of {_where(label, i)} (L{i}.dead_above + L{i}.dead_below) are "
            f"thicker than the layer itself (L{i}.thickness): make them thinner or the layer "
            "thicker, or the layer would have no magnetic part")


def dead_notes(params: ReflParams, v: NDArray[np.float64], stack: Any) -> list[str]:
    """A warning for each layer whose dead layers do not fit at a fitted point: they were
    scaled down together to the layer, so its magnetic part is gone."""
    return [f"the dead layers of {_where(label, i)} do not fit in it: they are cut to the "
            f"layer's thickness together and it has no magnetic part left"
            for label, i in _overfull_all(params, v, stack)]


def dead_layer_rows(base: NDArray[np.float64], params: Any, v: NDArray[np.float64], i: int,
                    d: Dead, spin: int) -> NDArray[np.float64]:
    """The rows of layer ``i`` of ``base`` (``layer_stack``'s rows for one spin state): the
    layer split by its dead layers' values in ``params`` (any view of the parameters)."""
    shift = spin * along_guide(params, v, i) if spin else 0.0
    above = float(params.get(v, layer_param_name(i, "dead_above"), 0.0))
    below = float(params.get(v, layer_param_name(i, "dead_below"), 0.0))
    return dead_split(base[i], float(base[min(i + 1, len(base) - 1)][3]), d, above, below, shift)


def dead_split(row: NDArray[np.float64], below_roughness: float, d: Dead, above: float,
               below: float, shift: float = 0.0) -> NDArray[np.float64]:
    """The rows of one dead layer. ``row`` is the layer's ordinary row (thickness, SLD with any
    spin shift ``shift`` already added, absorption, roughness of its top interface) and
    ``below_roughness`` the roughness of the interface under it (the next layer's row)."""
    t, sld, isld, rough = (float(x) for x in row)
    da, core, db = split(t, above if d.above else 0.0, below if d.below else 0.0)
    out = []
    if d.above:
        out.append([da, sld - shift, isld, rough])
    out.append([core, sld, isld, rough])
    if d.below:
        out.append([db, sld - shift, isld, below_roughness])
    return np.asarray(out, dtype=float)
