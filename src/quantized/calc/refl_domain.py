r"""Two magnetic domains: building the second stack, and what the data cannot say about it.

Pure calc layer. A mixture of two stacks (``calc.refl_mixture``) with the spin matrix engine
models two kinds of area on the sample whose magnetisation differs: the cross sections are
``(1 - f) R_1 + f R_2``. Three degeneracies belong to that model, and a fit that does not say
so quotes error bars for numbers the data cannot fix.

1. **Stack swap.** ``(f, A, B)`` and ``(1 - f, B, A)`` give the same curves. It is a real
   second solution whenever the model is symmetric under the swap: the stacks have the same
   layers and repeat blocks, every free parameter has a free twin whose bounds contain its
   value, and the share's bounds contain ``1 - f``. Then the share and every parameter in
   which the stacks differ are reported as not determined. A model that breaks the symmetry
   (the share bounded to one side of 50 %, one stack's angle fixed) has no such solution.
2. **Sign of the angles, per stack.** A stack and its mirror image (every angle negated) give
   the same four intensities, and the stacks add incoherently, so each stack has its own
   sign: ``+angle`` and ``-angle`` domains of the same layers are one stack, and their
   share is not determined. Angles tied across stacks flip together.
3. **Two angles and a share, the same layers.** With one tilted layer per domain, every cross
   section is exactly quadratic in ``cos(angle)`` (``a + b cos + c cos^2``, the spinor
   rotation of one layer), so a mixture sees only the share-weighted averages of ``cos(angle)``
   and ``cos(angle)^2``: two moments, three unknowns. The angles of the two domains and the
   share cannot all be fitted (a one-parameter family fits equally well) while everything
   else in the two stacks is the same; fix one angle, or give the stacks different layers.
4. **Share against angle.** A second stack adds spin-flip intensity ``f sin(angle)^2``;
   the non-flip channels separate the two only weakly, and not at all for a small angle.
   Reported when the fitted correlation of the share with an angle is above
   :data:`CORRELATED`.

:func:`domain_ties` builds the common case, the same layers with only the angle differing.
:func:`moment_domain` builds the second domain as the first stack's magnetisation scaled and
turned as a whole (one factor, one angle); its degeneracies, which replace items 1 and 3 for it,
are in ``calc.refl_domain_moment``: only ``|factor| = 1`` can swap the stacks or leave the share
and both angles in one family.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import TYPE_CHECKING, Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_mixture import MIX_FRACTION, MOMENT_ANGLE, MOMENT_SCALE
from quantized.calc.refl_model import LAYER_FIELDS, ReflParams, layer_field
from quantized.calc.refl_repeat import is_block_name

if TYPE_CHECKING:
    from quantized.calc.refl_graded import ReflStack

__all__ = ["CORRELATED", "angle_units", "domain_ties", "moment_domain", "moment_notes",
           "share_correlation_notes", "sign_notes", "swap_notes"]

#: |correlation| of the share with an angle above which the two are reported as one number.
CORRELATED = 0.99
_ANGLE = re.compile(
    r"^((?:S[0-9]+\.|B\.)?)L(?:0|[1-9][0-9]*)\.mangle$|^()mix\.moment_angle$", re.ASCII)
_TOL = 1e-9


def domain_ties(
    first: Sequence[dict[str, Any]], *, free: Sequence[str] = ("mangle",), share: float = 0.5,
    angle: float | None = None,
) -> list[dict[str, Any]]:
    """The second stack of two domains with the same layers: ``B.L{i}.{field}`` for every
    layer parameter of ``first``, each TIED to its first-stack twin except the fields in
    ``free`` (default the angle), which carry their own value, bounds and ``vary``; plus
    ``mix.fraction`` (free, 0 to 1). ``angle`` sets the starting angle of the second stack.

    Only the angle (and the share) is then a new unknown: thickness, roughness and the SLDs
    stay one set for both domains, which is what two magnetic domains of one film are."""
    out: list[dict[str, Any]] = []
    for p in first:
        name = str(p["name"])
        lf = layer_field(name)
        if lf is None or lf[1] not in LAYER_FIELDS:
            continue
        spec = {**p, "name": "B." + name}
        if lf[1] in free:
            if angle is not None and lf[1] == "mangle":
                spec["value"] = float(angle)
            spec.pop("tie", None)
            spec.pop("expr", None)
        else:
            spec.update(tie=name, vary=False)
            spec.pop("expr", None)
        out.append(spec)
    out.append({"name": MIX_FRACTION, "value": share, "vary": True, "min": 0.0, "max": 1.0})
    return out


def moment_domain(
    first: Sequence[dict[str, Any]], *, share: float = 0.25, scale: float = 0.9,
    angle: float = 90.0,
) -> list[dict[str, Any]]:
    """The second domain as the first stack with its magnetisation scaled and turned as a
    whole: ``B.L{i}.{field}`` TIED to its first-stack twin for every layer parameter of
    ``first`` except the angle, plus ``mix.moment_scale`` (``scale``, free, -1 to 1),
    ``mix.moment_angle`` (``angle`` from the field, fixed, bounds 0 to 90 once freed) and
    ``mix.fraction`` (``share``, free, 0 to 0.5). Without any ``msld`` in ``first`` there is
    no moment to scale and only the share is added."""
    out: list[dict[str, Any]] = []
    magnetic = False
    for p in first:
        name = str(p["name"])
        lf = layer_field(name)
        if lf is None or lf[1] not in LAYER_FIELDS or lf[1] == "mangle":
            continue
        magnetic = magnetic or lf[1] == "msld"
        out.append({**{k: v for k, v in p.items() if k not in ("expr", "tie")},
                    "name": "B." + name, "tie": name, "vary": False})
    out.append({"name": MIX_FRACTION, "value": share, "vary": True, "min": 0.0, "max": 0.5})
    if magnetic:
        out.append({"name": MOMENT_SCALE, "value": scale, "vary": True, "min": -1.0, "max": 1.0})
        out.append({"name": MOMENT_ANGLE, "value": angle, "vary": False, "min": 0.0, "max": 90.0})
    return out


def _stack_of(name: str) -> str:
    if name == MOMENT_ANGLE:  # the second domain's one angle belongs to the second stack
        return "B."
    m = _ANGLE.match(name)
    return m.group(1) if m else ""


def _label(group: tuple[str, ...], mixture: bool) -> str:
    if mixture:
        parts = ["the second stack" if g == "B." else "the first stack" for g in group]
        return " and ".join(parts)
    return ""


def angle_units(params: ReflParams) -> list[list[tuple[int, str]]]:
    """The ``(index, name)`` angle parameters that share one overall sign: those of one stack,
    merged with any other stack it shares a free angle with by a tie."""
    names = [(i, n) for i, n in enumerate(params.names) if _ANGLE.match(n)]
    parent = {g: g for g in sorted({_stack_of(n) for _, n in names})}

    def find(g: str) -> str:
        while parent[g] != g:
            g = parent[g]
        return g

    owner: dict[int, str] = {}
    for i, n in names:
        r = params.root[i]
        g = _stack_of(n)
        if r in owner:
            parent[find(g)] = find(owner[r])
        else:
            owner[r] = g
    units: dict[str, list[tuple[int, str]]] = {}
    for i, n in names:
        units.setdefault(find(_stack_of(n)), []).append((i, n))
    return list(units.values())


def sign_notes(params: ReflParams, v: NDArray[np.float64]) -> list[str]:
    """One warning per set of angles whose sign the data cannot tell (see the module docs).

    A set is the angles of one stack (first, second, or one sample of a joint fit), merged
    with any other stack it shares a free angle with by a tie. It matters only if some
    varying angle of it is off the guide-field line AND the negated solution lies inside
    every one of its varying bounds, AND every fixed angle of it is unchanged by negation (a
    multiple of 180): a fixed tilted angle fixes the relative signs."""
    units = angle_units(params)
    groups = {_stack_of(n) for n in params.names if _ANGLE.match(n)}
    mixture = any(n.startswith("B.") for n in params.names)
    notes = []
    for members in units:
        free = [(k, i) for k, i in enumerate(params.free) if any(i == m for m, _ in members)]
        if not free or all(float(v[i]) % 180.0 == 0.0 for _, i in free):
            continue
        if any(i not in params.free and float(v[params.root[i]]) % 180.0 for i, _ in members):
            continue
        if not all(float(params.lo[k]) <= -float(v[i]) <= float(params.lo[k] + params.span[k])
                   for k, i in free):
            continue
        listed = ", ".join(params.names[i] for _, i in free)
        who = _label(tuple(sorted({_stack_of(n) for _, n in members})), mixture)
        if mixture or len(groups) > 1:
            notes.append(f"the data cannot tell the sign of the angles of {who or 'one sample'} "
                         f"({listed}): a stack and its mirror image give the same intensities, "
                         "so negating them fits equally well. Bound them to one side of zero "
                         "to choose")
        else:
            notes.append(f"the data cannot tell the sign of the angles ({listed}): negating all "
                         "of them fits equally well. Bound them to one side of zero to choose")
    return notes


def _twin(name: str, names: set[str]) -> str | None:
    """The first-stack name of a second-stack one, or the reverse; None for neither."""
    if name.startswith("B."):
        return name[2:] if name[2:] in names else None
    return "B." + name if "B." + name in names else None


def swap_notes(params: ReflParams, v: NDArray[np.float64], stack: ReflStack
               ) -> tuple[list[str], set[int]]:
    """``(warnings, indices)``: whether the swapped solution ``(1 - f, B, A)`` exists, and the
    free parameters (indices into ``params.names``) whose value differs in it, which the data
    cannot fix. Empty when the model has no mixture or is not symmetric under the swap."""
    mix = stack.mixture
    if mix is None or stack.graded or stack.sets is not None:
        return [], set()
    if MOMENT_ANGLE in params.index or MOMENT_SCALE in params.index:
        return [], set()  # a domain: only |factor| = 1 can swap (calc.refl_domain_moment)
    if mix.n_layers != stack.n_layers or [(b.first, b.last, b.count) for b in mix.blocks] != [
            (b.first, b.last, b.count) for b in stack.blocks]:
        return [], set()
    names = set(params.names)
    second = [n for n in params.names if n.startswith("B.")]
    plain = [n for n in params.names if n != MIX_FRACTION and not n.startswith("B.")
             and (layer_field(n) is not None or is_block_name(n))]
    if len(second) != len(plain):
        return [], set()
    new: dict[int, float] = {}
    changed: set[int] = set()

    def put(root: int, value: float) -> bool:
        if root in new and abs(new[root] - value) > _TOL * max(1.0, abs(value)):
            return False
        new[root] = value
        return True

    for b in second:
        a = _twin(b, names)
        if a is None:
            return [], set()
        ia, ib = params.index[a], params.index[b]
        va, vb = float(v[ia]), float(v[ib])
        if params.expr[ia] or params.expr[ib]:
            return [], set()
        ra, rb = params.root[ia], params.root[ib]
        for r, value in ((ra, vb), (rb, va)):
            if r in params.free:
                if not put(r, value):
                    return [], set()
                if abs(value - float(v[r])) > _TOL * max(1.0, abs(value)):
                    changed.add(r)
            elif abs(value - float(v[r])) > _TOL * max(1.0, abs(value)):
                return [], set()  # a fixed or derived value would have to move
    f = float(v[params.index[MIX_FRACTION]])
    rf = params.root[params.index[MIX_FRACTION]]
    if params.expr[params.index[MIX_FRACTION]]:
        return [], set()
    if rf in params.free:
        if not put(rf, 1.0 - f):
            return [], set()
        if abs(1.0 - 2.0 * f) > _TOL:
            changed.add(rf)
    elif abs(1.0 - 2.0 * f) > _TOL:
        return [], set()
    for k, i in enumerate(params.free):
        if i in new:
            lo, hi = float(params.lo[k]), float(params.lo[k] + params.span[k])
            slack = _TOL * max(1.0, abs(new[i]))
            if not lo - slack <= new[i] <= hi + slack:
                return [], set()
    if not changed:
        return [], set()
    pct = 100.0 * (1.0 - f)
    return ([f"the two stacks can trade places: swapping them and using a share of {pct:.1f} % "
             "fits equally well, so the data cannot say which stack is which (no error "
             "reported for the share or for what differs between the stacks). Bound the share "
             "to one side of 50 %, or fix a parameter of one stack, to choose"], changed)


def moment_notes(params: ReflParams, v: NDArray[np.float64], stack: ReflStack
                 ) -> tuple[list[str], set[int]]:
    """``(warnings, indices)`` for the exact degeneracy of two free angles and a free share
    over otherwise equal stacks (item 3 of the module docs): the three parameters, which the
    data cannot tell apart."""
    mix = stack.mixture
    if mix is None or MIX_FRACTION not in params.index or stack.sets is not None:
        return [], set()
    rf = params.root[params.index[MIX_FRACTION]]
    if rf not in params.free or mix.n_layers != stack.n_layers:
        return [], set()
    second = [n for n in params.names if n.startswith("B.")]
    pairs = [(n[2:], n) for n in second if n[2:] in params.index]
    if len(pairs) != len(second):
        return [], set()
    tilt = []
    for a, b in pairs:
        ia, ib = params.index[a], params.index[b]
        if _ANGLE.match(a) and params.root[ia] in params.free and params.root[ib] in params.free \
                and params.root[ia] != params.root[ib]:
            tilt.append((ia, ib))
        elif abs(float(v[ia]) - float(v[ib])) > _TOL * max(1.0, abs(float(v[ia]))):
            return [], set()  # the stacks differ here: the angles are told apart by the layers
    if len(tilt) != 1:
        return [], set()
    ia, ib = tilt[0]
    idx = {rf, params.root[ia], params.root[ib]}
    return ([f"the angles of the two domains ({params.names[ia]}, {params.names[ib]}) and "
             f"the share cannot all be fitted: with the same layers in both stacks the "
             "intensities depend on the angles only through the share-weighted averages of "
             "cos(angle) and cos(angle)^2, so a whole family of values fits equally well "
             "(no error reported for any of the three). Fix one angle, for example a domain "
             "along the field, or give the two stacks different layers"], idx)


def share_correlation_notes(params: ReflParams,
                            corr: Sequence[Sequence[float | None]]) -> list[str]:
    """A warning for each free angle the share is strongly correlated with."""
    if MIX_FRACTION not in params.index:
        return []
    fi = params.root[params.index[MIX_FRACTION]]
    if fi not in params.free:
        return []
    k = params.free.index(fi)
    out = []
    for j, i in enumerate(params.free):
        c = corr[k][j] if k < len(corr) and j < len(corr[k]) else None
        if i != fi and _ANGLE.match(params.names[i]) and c is not None and abs(c) >= CORRELATED:
            out.append(f"the share and {params.names[i]} move together (correlation {c:+.2f}): "
                       "a stack adds spin-flip intensity share x sin(angle)^2, so the data "
                       "fix mostly a combination of the two")
    return out
