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
it always was, bit for bit. A dead layer DECLARED as 0 is not bit for bit the layer without one:
the row of no thickness puts the magnetic interface and the nuclear one at one plane as two
interfaces (Nevot-Croce does not add them up), which moves R by about 1e-6 of itself, up to
2e-4 where the neighbouring roughness is large. refl1d merges the two at 1e-6 Å and under, which
is a step in the curve (1e-6 of R in a thickness of 1e-6 Å) that a finite-difference slope
cannot cross; this model has none, and equals refl1d for any thickness above that.

Roughness, the rule refl1d follows (``Magnetism.render`` in ``refl1d/sample/layers.py``): the
magnetic interface above the core has the width of the layer's own interface (``L{i}.roughness``),
the one below the core the width of the nuclear interface under the layer (the roughness of the
next layer's row); the nuclear interfaces keep their widths. Here that is the roughness of the
row ABOVE each new row: ``dead_above`` and the core both carry ``L{i}.roughness`` and the
``dead_below`` row carries the next layer's. (refl1d also lets the magnetism have interface
widths of its own; that is not offered.) In a repeat block the magnetic edge under its LAST layer
is written with the roughness of the next row, and a block repeats rows alike, so in every period
but the last that is the block's own repeat interface, ``L{first}.roughness``, which this does
not follow; a fit warns when the two differ (:func:`dead_notes`).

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


def overfull(view: Any, v: NDArray[np.float64], dead: dict[int, Dead]) -> list[int]:
    """The layers whose dead layers do not fit in them at values ``v``, by index; ``view`` is
    any view of the parameters (the stack's own, a data set's, the second stack's)."""
    out = []
    for i, d in dead.items():
        t = float(view.get(v, layer_param_name(i, "thickness"), 0.0))
        a = _thickness(view, v, i, "dead_above") if d.above else 0.0
        b = _thickness(view, v, i, "dead_below") if d.below else 0.0
        if a + b > t * (1.0 + 1e-12) + 1e-12:
            out.append(i)
    return out


def _overfull_all(params: ReflParams, v: NDArray[np.float64], stack: Any
                  ) -> list[tuple[str, bool, int]]:
    """``(data set, second stack, layer)`` of every layer whose dead layers do not fit."""
    out: list[tuple[str, bool, int]] = []
    for sid in stack.samples():
        if stack.dead:
            view: Any = params if sid == PRIMARY else SetParams(params, sid)
            out += [(sid, False, i) for i in overfull(view, v, stack.dead)]
        mix = stack.mixture
        if mix is not None and mix.dead:
            out += [(sid, True, i) for i in overfull(mix.view(params, sid), v, mix.dead)]
    return out


def _where(sid: str, second: bool, i: int, many: bool) -> str:
    return (f"layer {i}" + (" of the second stack" if second else "")
            + (f" of data set {sid}" if many and sid != PRIMARY else ""))


def check_dead_start(params: ReflParams, v: NDArray[np.float64], stack: Any) -> None:
    """Refuse a model whose dead layers do not fit in their layer at the start values."""
    bad = _overfull_all(params, v, stack)
    if bad:
        sid, second, i = bad[0]
        pre = "B." if second else ""
        raise ValueError(
            f"the dead layers of {_where(sid, second, i, len(stack.samples()) > 1)} "
            f"({pre}L{i}.dead_above + {pre}L{i}.dead_below) are thicker than the layer itself "
            f"({pre}L{i}.thickness): make them thinner or the layer thicker, or the layer would "
            "have no magnetic part")


def dead_notes(params: ReflParams, v: NDArray[np.float64], stack: Any) -> list[str]:
    """A warning for each layer whose dead layers do not fit at a fitted point: they were
    scaled down together to the layer, so its magnetic part is gone."""
    many = len(stack.samples()) > 1
    return [f"the dead layers of {_where(sid, second, i, many)} do not fit in it: they are cut "
            "to the layer's thickness together and it has no magnetic part left"
            for sid, second, i in _overfull_all(params, v, stack)] + _block_notes(params, v, stack)


def _block_notes(params: ReflParams, v: NDArray[np.float64], stack: Any) -> list[str]:
    """A warning for a ``dead_below`` on the last layer of a repeat block whose own repeat
    interface is not as rough as the one under the block (see the module header)."""
    out = []
    many = len(stack.samples()) > 1
    mix = stack.mixture
    seconds = [(mix, True)] if mix is not None else []
    for sid in stack.samples():
        for part, second in [(stack, False), *seconds]:
            view: Any = (mix.view(params, sid) if second
                         else params if sid == PRIMARY else SetParams(params, sid))
            for b in part.blocks:
                d = part.dead.get(b.last)
                if d is None or not d.below or b.count < 2:
                    continue
                inner, under = (float(view.get(v, layer_param_name(i, "roughness"), 0.0))
                                for i in (b.first, b.last + 1))
                if abs(inner - under) > 1e-6:
                    out.append(
                        f"the lower dead layer of {_where(sid, second, b.last, many)}"
                        f" uses the roughness under the whole block ({under:.3g} Å) in every"
                        f" repeat, not that between repeats ({inner:.3g} Å)")
    return out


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
