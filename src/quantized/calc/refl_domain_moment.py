r"""What the data cannot say about a second domain written as one factor and one angle.

Pure calc layer. In a domain (``mix.moment_scale`` f, ``mix.moment_angle`` a; see
``calc.refl_mixture``) every magnetic layer of the second stack has the moment ``f * msld`` of
the first stack's layer, at the one angle ``a`` from the field. For ONE magnetic layer, with
first-stack moment ``m`` at angle ``t``, each domain's four cross sections depend on its moment
vector only through ``(M_par, M_perp^2)`` (a stack and its mirror image, ``M_perp -> -M_perp``,
give the same intensities), so the mixture ``(1 - s) R(m, t) + s R(f m, a)`` has these
degeneracies; the table was checked against the rank of the numerical Jacobian over every
combination of free parameters at special and generic values (tests/test_refl_domain_moment.py):

1. **Factor 0.** The second domain has no moment: its angle has no effect (and at a = 90 degrees
   neither has the factor, to first order).
2. **Equal moments (|f| = 1).** Then both domains have the same size of moment ``m`` and each
   cross section is exactly quadratic in ``cos(angle)`` (the spinor rotation of one layer), so
   the mixture sees only two share-weighted averages of ``cos`` and ``cos^2``: share ``s``, first
   angle ``t`` and second angle ``a`` are one unknown too many. Any other factor breaks it, and
   the old stack swap with it: swapping the domains needs ``1/f`` as a factor, inside -1..1 only
   for ``|f| = 1``.
3. **Same state.** At ``|f| = 1`` with the second domain equal to the first (``a = t``, or
   mirror image), the share has no effect and the two angles move together.
4. **Sign of the factor at 90 degrees** (discrete): ``(f, 90)`` and ``(-f, 90)`` are mirror images
   of one another and give the same intensities, whatever the layers.

Several magnetic layers: only items 1 and 4 are stated (the cos-quadratic family needs one
layer). The angle on the field line (0 or 180) is reported by
``calc.refl_spin_model.field_line_angles``, as for any angle.
"""

from __future__ import annotations

import math
import re
from typing import TYPE_CHECKING

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_mixture import MIX_FRACTION, MOMENT_ANGLE, MOMENT_SCALE
from quantized.calc.refl_model import ReflParams

if TYPE_CHECKING:
    from quantized.calc.refl_graded import ReflStack

__all__ = ["moment_degeneracies", "moment_factor_sign_notes"]

_TOL = 1e-9
_SECOND_MSLD = re.compile(r"^B\.L(0|[1-9][0-9]*)\.msld$", re.ASCII)


def _angle_equal(a: float, b: float) -> bool:
    """Equal as magnetisation states: the same angle or its mirror image."""
    d = (a - b) % 360.0
    e = (a + b) % 360.0
    return min(d, 360.0 - d) < _TOL or min(e, 360.0 - e) < _TOL


def _same_mod(a: float, b: float) -> bool:
    d = (a - b) % 360.0
    return min(d, 360.0 - d) < _TOL


def _free(params: ReflParams, name: str) -> int | None:
    """The root index of ``name`` when it is a free parameter of its own, else None."""
    i = params.index.get(name)
    if i is None or params.expr[i]:
        return None
    r = params.root[i]
    return r if r in params.free else None


def _magnetic_layers(params: ReflParams, v: NDArray[np.float64]) -> list[int]:
    return [int(m.group(1)) for n in params.names if (m := _SECOND_MSLD.match(n))
            and float(v[params.index[n]]) != 0.0]


def moment_degeneracies(params: ReflParams, v: NDArray[np.float64], stack: ReflStack
                        ) -> tuple[list[str], set[int]]:
    """``(warnings, indices)``: what the data cannot fix about the factor, the angle and the
    share (items 1 to 3 of the module docs); the indices are into ``params.names``."""
    mix = stack.mixture
    if mix is None or MOMENT_ANGLE not in params.index or stack.sets is not None:
        return [], set()
    ia = params.index[MOMENT_ANGLE]
    f = float(v[params.index[MOMENT_SCALE]]) if MOMENT_SCALE in params.index else 1.0
    a = float(v[ia])
    ra = _free(params, MOMENT_ANGLE)
    rf = _free(params, MOMENT_SCALE)
    out: list[str] = []
    idx: set[int] = set()
    if abs(f) < _TOL:
        if ra is not None:
            out.append("the second domain has no moment (factor 0), so its angle has no effect "
                       "(no error reported for it)")
            idx.add(ra)
        if rf is not None and abs(a % 180.0 - 90.0) < _TOL:
            idx.add(rf)
        return out, idx
    layers = _magnetic_layers(params, v)
    if not layers or abs(abs(f) - 1.0) > _TOL:
        return out, idx
    target = a if f > 0 else a + 180.0
    angles = [(f"L{i}.mangle", float(v[params.index[f"L{i}.mangle"]])
               if f"L{i}.mangle" in params.index else 0.0) for i in layers]
    rs = _free(params, MIX_FRACTION)
    rt = [_free(params, n) for n, _ in angles]
    names = params.names
    same_all = (all(_same_mod(t, target) for _, t in angles)
                or all(_same_mod(-t, target) for _, t in angles))
    if same_all:
        # The second domain is the first (or its mirror image): the share has no effect, and
        # the angles of the first stack and the second domain's one angle share one direction.
        if rs is not None:
            idx.add(rs)
        group = [*rt, ra]
        if (target % 180.0 != 0.0 and ra is not None and all(r is not None for r in rt)
                and len(set(group)) == len(group)):
            idx |= {r for r in group if r is not None}
        if idx:
            out.append("the two domains have the same moment and angle, so the share has no "
                       "effect and the angles cannot be told apart (no error reported for "
                       "them)")
        return out, idx
    # The family needs the first stack to be one rigid rotation: every magnetic layer at the same
    # angle, each of those angles a free parameter (tied ones are one), neither on the field line.
    t = angles[0][1]
    if not all(_same_mod(x, t) for _, x in angles) or t % 180.0 == 0.0 or a % 180.0 == 0.0:
        return out, idx
    if rs is None or ra is None or any(r is None for r in rt):
        return out, idx
    roots = sorted({r for r in rt if r is not None})
    if ra in roots or rs in roots or ra == rs:
        return out, idx
    idx |= {*roots, ra, rs}
    listed = ", ".join(names[r] for r in roots)
    out.append(f"the angles of the two domains ({listed}, {names[ra]}) and the share cannot all "
               "be fitted: with the same size of moment in both domains the intensities depend "
               "on the angles only through two share-weighted averages of cos(angle), so a "
               "whole family of values fits equally well (no error reported for them). Fix one "
               "angle, or let the factor differ from 1")
    return out, idx


def moment_factor_sign_notes(params: ReflParams, v: NDArray[np.float64]) -> list[str]:
    """The discrete ambiguity of item 4: at 90 degrees a moment and its reverse look alike.
    Only a warning (the value of the factor is still fixed up to its sign). One for the first
    data set's factor and one for each data set's own (``S2.mix.moment_scale``)."""
    out = []
    for prefix in ("", *sorted({n[:-len(MOMENT_SCALE)] for n in params.names
                                if re.fullmatch(r"S[0-9]+\." + re.escape(MOMENT_SCALE), n)})):
        scale, angle = prefix + MOMENT_SCALE, prefix + MOMENT_ANGLE
        rf = _free(params, scale)
        # a data set without its own angle turns by the first data set's
        angle = angle if angle in params.index else MOMENT_ANGLE
        if rf is None or angle not in params.index:
            continue
        if abs(float(v[params.index[angle]]) % 180.0 - 90.0) > _TOL:
            continue
        f = float(v[rf])
        k = params.free.index(rf)
        lo, hi = float(params.lo[k]), float(params.lo[k] + params.span[k])
        if f == 0.0 or not lo <= -f <= hi or not math.isfinite(f):
            continue
        who = "the second domain" if not prefix else f"the second domain of data set {prefix[:-1]}"
        out.append(f"the data cannot tell the sign of the moment of {who} at 90 degrees: "
                   "a moment and its reverse give the same intensities. Bound "
                   f"{'the factor' if not prefix else scale} to one side of zero to choose")
    return out
