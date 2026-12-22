r"""A mixture of two stacks that do not interfere: R = (1 - f) R1 + f R2.

Pure calc layer, used by :func:`quantized.calc.refl_graded.model_stack` and
:func:`quantized.calc.refl_fit.channel_model`.

What it models. The beam lights up two kinds of area on the sample at once and
the two kinds do not interfere: the intensities add, the amplitudes do not.
Typical cases are a film that does not cover the whole substrate (the rest is
bare substrate), and magnetic domains with different magnetisation. Other
programs name the same thing differently: refl1d's ``MixedExperiment`` takes
a list of experiments and a ``ratio`` (relative areas); GenX lets a sample
carry several ``Stack`` objects with ``coherent=False``; BornAgain builds an
incoherent sum of "domains" (areas) with weights. Here the second stack covers
the fraction ``f`` of the beam footprint and the first stack the rest.

Wire format. The model stays a flat parameter list, so every fitting path
(plain fit, several starts, fringe seeding, global search) works unchanged:

* the first stack is the ordinary ``L{i}.{field}`` set;
* the second stack's layers are ``B.L{i}.{field}`` (same fields, its own
  layer count, same sign conventions);
* ``mix.fraction`` is ``f``, in [0, 1];
* a second-stack parameter may be tied to any parameter, so substrate SLD,
  roughness and so on can be shared: ``B.L2.sld`` with ``tie = "L3.sld"``.

Scale and background are shared and applied ONCE to the sum (both are linear,
so ``scale * (1 - f) R1 + scale * f R2 + bg`` equals ``(1 - f)`` of the first
stack's full curve plus ``f`` of the second's, each carrying scale and
background; the resolution smearing is applied to each stack's curve before
mixing, which is the same as smearing the sum). Graded layers belong to the
first stack only.

Magnetism. A stack may carry ``msld`` and ``mangle`` per layer (``B.L1.msld``,
``B.L1.mangle``); the two stacks are then two magnetic domains, and with a spin-flip
channel or a tilted layer each cross section is the share-weighted sum of the two stacks'
spin-matrix intensities (``calc.refl_spin_model``), still incoherent. A second stack that
repeats the first stack's layers with only another angle needs one free parameter beyond the
share: tie every ``B.`` field but ``mangle`` to its first-stack twin
(``calc.refl_domain.domain_ties``).

A second domain written as ONE factor and ONE angle: ``mix.moment_scale`` f (-1 to 1) and
``mix.moment_angle`` a (-90 to 90 degrees from the field) read every ``B.L{i}.msld`` that exists
as ``f * msld`` and every such layer's angle as ``a`` (``calc.refl_domain.moment_domain`` builds
it with the layers tied to the first stack). Without them nothing is read differently, bit for
bit. A value or bound outside its range is refused. ``(f, a)`` and ``(-f, a + 180)`` are one
state, hence the half-turn range of the angle and a reversed domain being a negative factor.
What the data cannot say about it is in ``calc.refl_domain_moment``.

What the data cannot say (reported by ``calc.refl_domain``):

* swapping the stacks and using ``1 - share`` gives the same curves, whenever the model is
  symmetric under the swap (the stacks have the same layers, free parameters correspond);
* the sign of the angles of one stack, taken alone: a stack is its own mirror image, so a
  stack at ``+angle`` and the same stack at ``-angle`` give the same intensities, and a
  mixture of the two is one stack (its share is then not determined);
* a share against a second stack's angle when that stack is nearly collinear: the spin-flip
  intensity it adds is ``share * sin(angle)^2``, so only the product is fixed.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable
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
from quantized.calc.refl_model import (
    LAYER_FIELDS,
    ReflChannel,
    ReflParams,
    has_expr,
    layer_field,
    layer_magnetics,
    layer_stack,
    validate_model,
)
from quantized.calc.refl_period import RowBlock, expand_rows, reflect_rows
from quantized.calc.refl_repeat import RepeatBlock, drift_name, row_blocks, top_name
from quantized.calc.refl_sets import PRIMARY

__all__ = ["MIX_FRACTION", "MOMENT_ANGLE", "MOMENT_SCALE", "Mixture", "split_mixture",
           "stack_labels"]

MIX_FRACTION = "mix.fraction"
#: One size factor in [-1, 1] and one angle in [-90, 90] degrees from the field for the whole
#: second stack: ``B.L{i}.msld`` is read as ``factor * B.L{i}.msld`` and ``B.L{i}.mangle`` as
#: ``angle``, for every layer where the second stack has an msld. (f, a) and (-f, a + 180) are
#: one state, so the angle is held to one half turn and a reversed domain is a negative factor.
MOMENT_SCALE = "mix.moment_scale"
MOMENT_ANGLE = "mix.moment_angle"
_MOMENT = (MOMENT_SCALE, MOMENT_ANGLE)
_LIMIT = {MOMENT_SCALE: (-1.0, 1.0), MOMENT_ANGLE: (-90.0, 90.0)}
_PREFIX = "B."
_SET_SECOND = re.compile(r"^S([0-9]+)\.B\.(.+)$", re.ASCII)
_SET_MIX = re.compile(r"^S([0-9]+)\.(mix\.(?:fraction|moment_scale|moment_angle))$", re.ASCII)


def _is_second(name: str) -> bool:
    return name.startswith(_PREFIX)


def set_name(sample: str, name: str) -> str:
    """The name a data set's own value of a ``mix.*`` parameter has: ``S2.mix.fraction``."""
    return name if sample == PRIMARY else f"{sample}.{name}"


def _mix_name(params: ReflParams, name: str, sample: str) -> str | None:
    """The parameter a data set reads for ``name``: its own, else the first set's, else None
    (a missing value follows the first set)."""
    own = set_name(sample, name)
    if own in params.index:
        return own
    return name if name in params.index else None


def moment_value(params: ReflParams, v: NDArray[np.float64], name: str,
                 sample: str = PRIMARY) -> float | None:
    """The size factor or the angle of the second stack's magnetisation, None when absent.
    A data set's own value (``S2.mix.moment_scale``) wins over the first set's.
    Refuses a value outside its range (a tie or an expression can leave it)."""
    used = _mix_name(params, name, sample)
    if used is None:
        return None
    x = float(v[params.index[used]])
    lo, hi = _LIMIT[name]
    if not lo <= x <= hi:
        raise ValueError(f"{used} is {x:g}, outside {lo:g} to {hi:g}")
    return x


class _SecondView:
    """The second stack's parameters under their plain names (``L2.sld``). With a moment
    factor and angle (``mix.moment_*``) the magnetic SLD of every layer that has one is read
    scaled and its angle read as the shared angle; without them, exactly the stored values.

    Of a data set other than the first, a second-stack value tied to its first-stack twin
    (the domain: the same layers) follows the data set's own cell of that twin, so the domain
    is the data set's film; the factor and angle are the data set's own where it gives them."""

    def __init__(self, params: ReflParams, sample: str = PRIMARY) -> None:
        self._p = params
        self._s = sample
        self._moment = any(_mix_name(params, n, sample) for n in _MOMENT)

    def _stored(self, v: NDArray[np.float64], name: str, default: float) -> float:
        if self._s != PRIMARY:  # the data set's own cell of the second stack (S2.B.L1.sld)
            own = f"{self._s}.{_PREFIX}{name}"
            if own in self._p.index:
                return self._p.get(v, own, default)
        i = self._p.index.get(_PREFIX + name)
        if i is not None and self._s != PRIMARY and self._p.tie[i] == name:
            cell = f"{self._s}.{name}"
            if cell in self._p.index:
                return self._p.get(v, cell, default)
        return self._p.get(v, _PREFIX + name, default)

    def get(self, v: NDArray[np.float64], name: str, default: float) -> float:
        x = self._stored(v, name, default)
        if not self._moment:
            return x
        lf = layer_field(name)
        if lf is None or lf[1] not in ("msld", "mangle"):
            return x
        if _PREFIX + f"L{lf[0]}.msld" not in self._p.index:
            return x
        if lf[1] == "msld":
            f = moment_value(self._p, v, MOMENT_SCALE, self._s)
            return x if f is None else f * x
        a = moment_value(self._p, v, MOMENT_ANGLE, self._s)
        return x if a is None else a


class Mixture:
    """The second stack and its share of the area."""

    def __init__(self, n_layers: int, dead: dict[int, Dead] | None = None) -> None:
        self.n_layers = n_layers
        # layers written as dead / core rows (calc.refl_dead)
        self.dead: dict[int, Dead] = dict(dead or {})
        self.blocks: tuple[RepeatBlock, ...] = ()  # repeat blocks of this stack (calc.refl_repeat)

    def view(self, params: ReflParams, sample: str = PRIMARY) -> Any:
        """The second stack's parameters of one data set under their plain names."""
        return _SecondView(params, sample)

    def fraction(self, params: ReflParams, v: NDArray[np.float64], sample: str = PRIMARY) -> float:
        """The share of the area of the second stack, a data set's own where it gives one."""
        return params.get(v, _mix_name(params, MIX_FRACTION, sample) or MIX_FRACTION, 0.0)

    def second_compact(
        self, params: ReflParams, v: NDArray[np.float64], spin: int, sample: str = PRIMARY
    ) -> tuple[NDArray[np.float64], list[RowBlock]]:
        """The second stack's rows with its repeat blocks unwritten (``ReflStack.compact``)."""
        view: Any = _SecondView(params, sample)
        rows, sizes = self._rows(view, v, spin)
        tops = [None if math.isnan(t := view.get(v, top_name(k), math.nan)) else t
                for k in range(len(self.blocks))]
        drifts = [(view.get(v, drift_name(k, "thickness"), 0.0),
                   view.get(v, drift_name(k, "roughness"), 0.0)) for k in range(len(self.blocks))]
        return rows, row_blocks(sizes, self.blocks, tops, drifts)

    def _rows(self, view: Any, v: NDArray[np.float64], spin: int
              ) -> tuple[NDArray[np.float64], list[int]]:
        """The second stack's engine rows and how many each layer gives (dead layers split)."""
        base = layer_stack(view, v, self.n_layers, spin)
        if not self.dead:
            return base, [1] * self.n_layers
        parts = [dead_layer_rows(base, view, v, i, self.dead[i], spin) if i in self.dead
                 else base[i][None, :] for i in range(self.n_layers)]
        return np.vstack(parts), [p.shape[0] for p in parts]

    def second_rows(
        self, params: ReflParams, v: NDArray[np.float64], spin: int, sample: str = PRIMARY
    ) -> NDArray[np.float64]:
        rows, blocks = self.second_compact(params, v, spin, sample)
        return expand_rows(rows, blocks) if blocks else rows

    def second_magnetic(
        self, params: ReflParams, v: NDArray[np.float64], sample: str = PRIMARY
    ) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
        """``(rows, msld, mangle)`` of the second stack for the spin matrix engine, repeat
        blocks written out (as :meth:`ReflStack.build_magnetic` does for the first)."""
        view: Any = _SecondView(params, sample)
        msld, angle = layer_magnetics(view, v, self.n_layers)
        rows, blocks = self.second_compact(params, v, 0, sample)
        if self.dead:
            sizes = rows_per_layer(self.n_layers, self.dead)
            msld = np.repeat(msld, sizes) * core_rows(sizes, self.dead)
            angle = np.repeat(angle, sizes)
        if blocks:
            wide = expand_rows(np.column_stack([rows, msld, angle]), blocks)
            rows, msld, angle = wide[:, :4], wide[:, 4], wide[:, 5]
        return rows, msld, angle

    def reflect(self, ch: ReflChannel, params: ReflParams, v: NDArray[np.float64],
                first: tuple[NDArray[np.float64], list[RowBlock]], m: NDArray[np.bool_],
                grid: tuple[NDArray[np.float64], Any] | None = None) -> NDArray[np.float64]:
        """The mixed curve of one channel on its masked points (or on ``grid``, a ``(q,
        resolution)`` the caller chose, ``calc.refl_instrument``)."""
        q, res = grid if grid is not None else (
            ch.q_all[m], ch.dq[m] if ch.dq is not None else ch.resolution)
        scale = params.get(v, ch.scale_name, 1.0)
        bg = params.get(v, ch.background_name, 0.0)
        f = self.fraction(params, v, ch.sample)
        r1 = reflect_rows(q, *first, scale=scale, background=bg, resolution=res)
        r2 = reflect_rows(q, *self.second_compact(params, v, ch.spin, ch.sample), scale=scale,
                          background=bg, resolution=res)
        return np.asarray((1.0 - f) * r1 + f * r2, dtype=float)


def stack_labels(f: float) -> tuple[str, str]:
    """Legend names of the two stacks with their shares of the area."""
    return f"stack 1 · {100 * (1 - f):.1f} %", f"stack 2 · {100 * f:.1f} %"


def _base(name: str) -> str:
    """``mix.moment_angle`` for ``S2.mix.moment_angle``."""
    m = _SET_MIX.match(name)
    return m.group(2) if m else name


def _check_moment(moment: list[dict[str, Any]], second: list[dict[str, Any]],
                  channels: list[dict[str, Any]]) -> None:
    """Refuse a size factor or angle outside its range, in value or bounds, plainly."""
    magnetic = any(re.match(r"^B\.L(0|[1-9][0-9]*)\.msld$", str(p["name"])) for p in second)
    polarised = any(c.get("spin") in ("+", "-", "+-", "-+") for c in channels)
    for p in moment:
        name = str(p["name"])
        lo, hi = _LIMIT[_base(name)]
        what = "the size factor" if _base(name) == MOMENT_SCALE else "the angle"
        if not lo <= float(p["value"]) <= hi:
            raise ValueError(f"{name} ({what} of the second domain) must lie between "
                             f"{lo:g} and {hi:g}")
        for key in ("min", "max"):
            b = p.get(key)
            if b is not None and not lo <= float(b) <= hi:
                raise ValueError(f"{name}: its bounds must lie between {lo:g} and {hi:g}")
        varies = bool(p.get("vary")) and p.get("tie") in (None, "") and not has_expr(p)
        if varies and (p.get("min") is None or p.get("max") is None):
            raise ValueError(f"{name} needs bounds between {lo:g} and {hi:g} to vary")
        if varies and not magnetic:
            raise ValueError(f"{name} has no effect: the second stack has no magnetic layer "
                             "(B.L<i>.msld)")
        if varies and not polarised:
            raise ValueError(f"{name} cannot be fitted without a polarised (+/-) channel")


def _check_share(f: dict[str, Any]) -> None:
    name = str(f["name"])
    if not 0.0 <= float(f["value"]) <= 1.0:
        raise ValueError(f"{name} must lie between 0 and 1")
    varies = bool(f.get("vary")) and f.get("tie") in (None, "") and not has_expr(f)
    if varies and not (f.get("min") is not None and f.get("max") is not None
                       and 0.0 <= float(f["min"]) and float(f["max"]) <= 1.0):
        raise ValueError(f"{name} needs bounds inside 0 to 1 to vary")


def _check_sets(channels: list[dict[str, Any]], own: list[dict[str, Any]]) -> None:
    """A mixture with several data sets: a data set's own share, factor and angle name a data
    set that has data. (The second stack itself may differ from data set to data set:
    ``S2.B.L1.sld`` is data set S2's own value, the others read ``B.L1.sld``.)"""
    have = {str(c.get("stack") or PRIMARY) for c in channels}
    for p in own:
        sid = f"S{_SET_MIX.match(str(p['name'])).group(1)}"  # type: ignore[union-attr]
        if not 2 <= int(sid[1:]) <= 8:
            raise ValueError(f"{p['name']}: data sets are S2 to S8; the first one's values are "
                             "written mix.fraction, not S1.mix.fraction")
        if sid not in have:
            raise ValueError(f"{sid} has parameters but no data set is assigned to it")


def split_mixture(
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], Mixture | None]:
    """Take the mixture's parameters out of the list and check them.

    Returns the first stack's parameters (what the rest of the model sees)
    and the :class:`Mixture`, or ``None`` when the model has none. Raises
    ``ValueError`` naming the first problem. With several data sets the second stack is a
    domain of each data set's own film and a data set may give its own ``S{k}.mix.*``."""
    second = [p for p in parameters if _is_second(str(p["name"]))]
    own_second = [p for p in parameters if _SET_SECOND.match(str(p["name"]))]
    frac = [p for p in parameters if p["name"] == MIX_FRACTION]
    moment = [p for p in parameters if p["name"] in _MOMENT]
    own = [p for p in parameters if _SET_MIX.match(str(p["name"]))]
    first = [p for p in parameters if not _is_second(str(p["name"])) and p["name"] != MIX_FRACTION
             and p["name"] not in _MOMENT and not _SET_MIX.match(str(p["name"]))
             and not _SET_SECOND.match(str(p["name"]))]
    if not second and not frac and not moment and not own and not own_second:
        return first, None
    if own_second and not second:
        raise ValueError(f"{own_second[0]['name']} is a data set's own value of the second "
                         "stack, but there is no second stack (B.L0.sld, ...)")
    if not frac and (moment or own) and not second:
        raise ValueError("the moment of the second domain needs a second stack")
    if not frac:
        raise ValueError(f"the second stack needs its share of the area ({MIX_FRACTION})")
    if not second:
        raise ValueError(f"{MIX_FRACTION} is given but there is no second stack (B.L0.sld, ...)")
    _check_moment(moment + [p for p in own if _base(str(p["name"])) in _MOMENT], second, channels)
    sets_used = any(c.get("stack") for c in channels) or any(
        re.match(r"^S[0-9]+\.", str(p["name"])) for p in parameters)
    if sets_used:
        _check_sets(channels, own)
    elif own:
        raise ValueError(f"{own[0]['name']} names a data set, but no data set other than the "
                         "first has data")
    _check_share(frac[0])
    for p in own:
        if _base(str(p["name"])) == MIX_FRACTION:
            _check_share(p)
    plain = []
    for p in second:
        name = str(p["name"])[len(_PREFIX):]
        lf = layer_field(name)
        if lf is None or lf[1] not in LAYER_FIELDS:
            raise ValueError(
                f"{p['name']}: the second stack takes layer fields only (B.L1.thickness, ...); "
                "scale and background belong to the measurement, not to a stack"
            )
        plain.append({**p, "name": name})
    try:
        n = validate_model(plain, channels)
    except ValueError as exc:
        raise ValueError(f"second stack: {exc}") from exc
    cells = _check_own_second(own_second, plain, channels, n)
    return first, Mixture(n, declared_dead([str(p["name"]) for p in plain]
                                           + [str(p["name"]) for p in cells]))


def _check_own_second(own_second: list[dict[str, Any]], plain: list[dict[str, Any]],
                      channels: list[dict[str, Any]], n: int) -> list[dict[str, Any]]:
    """Each data set's own cells of the second stack (``S2.B.L1.sld``): a layer field of one of
    the ``n`` layers, of a data set that has data; the second stack read through each data set
    is validated as a model of its own. Returns the cells under their plain names."""
    have = {str(c.get("stack") or PRIMARY) for c in channels}
    by_set: dict[str, dict[str, dict[str, Any]]] = {}
    for p in own_second:
        m = _SET_SECOND.match(str(p["name"]))
        assert m is not None
        sid, name = f"S{int(m.group(1))}", m.group(2)
        if not 2 <= int(sid[1:]) <= 8:
            raise ValueError(f"{p['name']}: data sets are S2 to S8; the first one's values are "
                             "written B.L1.sld, not S1.B.L1.sld")
        if sid not in have:
            raise ValueError(f"{sid} has parameters but no data set is assigned to it")
        lf = layer_field(name)
        if lf is None or lf[1] not in LAYER_FIELDS:
            raise ValueError(f"{p['name']}: a data set takes layer fields of the second stack "
                             "only (S2.B.L1.thickness, ...)")
        if lf[0] >= n:
            raise ValueError(f"{p['name']}: the second stack has {n} layers and every data set "
                             "has the same layer rows")
        by_set.setdefault(sid, {})[name] = {**p, "name": name}
    for sid, over in by_set.items():
        merged = [over.get(str(p["name"]), p) for p in plain]
        polarised = any(c.get("spin") in ("+", "-", "+-", "-+") and
                        str(c.get("stack") or PRIMARY) == sid for c in channels)
        for name, spec in over.items():
            lf = layer_field(name)
            free = spec.get("vary") and spec.get("tie") in (None, "") and not has_expr(spec)
            if lf and lf[1] in ("msld", "mangle") and free and not polarised:
                raise ValueError(f"{sid}.B.{name} cannot be fitted without a polarised (+/-) "
                                 f"channel in data set {sid}")
        try:
            validate_model(merged, channels)
        except ValueError as exc:
            raise ValueError(f"second stack of data set {sid}: {exc}") from exc
    return [s for over in by_set.values() for s in over.values()]


def mixture_summary(
    params: ReflParams, v: NDArray[np.float64], stderr: Callable[[int], float | None]
) -> dict[str, Any]:
    """The fitted share of the second stack, for the fit result; ``by_set`` adds the values of
    each data set that gives its own (``S2.mix.fraction`` ...), under the same names."""
    f = params.get(v, MIX_FRACTION, 0.0)
    first, second = stack_labels(f)
    out: dict[str, Any] = {"fraction": f, "stderr": stderr(params.index[MIX_FRACTION]),
                           "stacks": [first, second]}
    for key, name in (("moment_scale", MOMENT_SCALE), ("moment_angle", MOMENT_ANGLE)):
        if name in params.index:
            out[key] = float(v[params.index[name]])
            out[key + "_stderr"] = stderr(params.index[name])
    by_set: dict[str, dict[str, Any]] = {}
    for name, i in params.index.items():
        m = _SET_MIX.match(name)
        if m:
            key = m.group(2)[len("mix."):]
            rec = by_set.setdefault(f"S{int(m.group(1))}", {})
            rec[key] = float(v[i])
            rec[key + "_stderr"] = stderr(i)
    if by_set:
        out["by_set"] = dict(sorted(by_set.items()))
    return out
