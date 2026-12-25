r"""What the data cannot say when the second domain has its own magnetic profile.

Pure calc layer. Here the two stacks share everything structural (every second-stack value
except ``msld`` and ``mangle`` is TIED to its first-stack twin) and every magnetic layer of the
second stack has its own magnetic SLD and angle (``calc.refl_domain.domain_ties`` with
``free=("msld", "mangle")``). A layer's moment is the vector ``M = msld * exp(i angle)``; a
domain's four cross sections cannot tell a profile from its mirror image (every ``M``
conjugated), and the two domains add incoherently with share ``s``. The exact degeneracies,
checked against the rank of the numerical Jacobian (tests/test_refl_domain_own_rank.py):

1. **Share 0 (or 1).** One domain has no area: its own values have no effect.
2. **A layer with no moment** (``msld`` 0 in that domain): its angle has no effect.
3. **Same profile** (second equal to the first, or to its mirror image): the share has no
   effect, and a value free in both domains moves against its twin.
4. **Same size of moment, one rigid rotation apart.** When the first profile is collinear
   (all its moments along one axis) and the second is that whole profile turned to another
   axis, each cross section is quadratic in the cosine of the axis angle, so the share and the
   two axes are three unknowns in two numbers. Only when every one of those angles is free.
5. **90 degrees** (discrete): with every angle of a domain fixed across the field, the profile
   and its reverse (every ``msld`` negated) give the same intensities.

Swapping the two domains and the sign of free angles are in ``calc.refl_domain``. With non-flip
data only there is no further exact degeneracy, only weakness, which shows as large errors.
"""

from __future__ import annotations

import re

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_mixture import MIX_FRACTION, MOMENT_ANGLE, MOMENT_SCALE
from quantized.calc.refl_model import ReflParams

__all__ = ["own_profile_notes", "own_twin_notes"]

_TOL = 1e-9
_LAYER = re.compile(r"^B\.L(0|[1-9][0-9]*)\.(msld|mangle)$", re.ASCII)


def _is_own_profile(params: ReflParams, stack: ReflStack) -> bool:
    mix = stack.mixture
    if (mix is None or stack.graded or stack.sets is not None or mix.n_layers != stack.n_layers
            or MIX_FRACTION not in params.index or MOMENT_ANGLE in params.index
            or MOMENT_SCALE in params.index):
        return False
    found = False
    for name in params.names:
        if not name.startswith("B."):
            continue
        twin = name[2:]
        if _LAYER.match(name):
            found = True
        elif twin not in params.index or params.root[params.index[name]] != params.root[
                params.index[twin]]:
            return False  # structure not shared: an ordinary second stack
    return found


class _Domain:
    """One stack's magnetic layers: moment vectors and the free roots behind them."""

    def __init__(self, params: ReflParams, v: NDArray[np.float64], prefix: str, n: int) -> None:
        self.msld: list[float] = []
        self.angle: list[float] = []
        self.msld_root: list[int | None] = []
        self.angle_root: list[int | None] = []
        self.msld_name: list[str] = []
        for i in range(n):
            for field, values, roots in (("msld", self.msld, self.msld_root),
                                         ("mangle", self.angle, self.angle_root)):
                name = f"{prefix}L{i}.{field}"
                k = params.index.get(name)
                values.append(float(v[k]) if k is not None else 0.0)
                free = k is not None and not params.expr[k] and params.root[k] in params.free
                roots.append(params.root[k] if free else None)  # type: ignore[index]
            self.msld_name.append(f"{prefix}L{i}.msld")
        self.m = np.asarray(self.msld) * np.exp(1j * np.radians(self.angle))


def own_profile_notes(params: ReflParams, v: NDArray[np.float64], stack: ReflStack
                      ) -> tuple[list[str], set[int]]:
    """``(warnings, indices)``: what the data cannot fix (items 1 to 5 of the module docs);
    the indices are into ``params.names``."""
    if not _is_own_profile(params, stack):
        return [], set()
    n = stack.n_layers
    a, b = _Domain(params, v, "", n), _Domain(params, v, "B.", n)
    k = params.index[MIX_FRACTION]
    s = float(v[k])
    rs = params.root[k] if not params.expr[k] and params.root[k] in params.free else None
    size = float(max(np.abs(a.m).max(), np.abs(b.m).max()))
    if size == 0.0:
        return [], set()
    tol = _TOL * size
    out: list[str] = []
    idx: set[int] = set()

    def own_roots(one: _Domain, other: _Domain) -> set[int]:
        """The free values that are this domain's alone."""
        theirs = {*other.msld_root, *other.angle_root}
        return {r for r in (*one.msld_root, *one.angle_root) if r is not None and r not in theirs}

    for share, empty, full, who in ((s, b, a, "second"), (1.0 - s, a, b, "first")):
        if abs(share) < _TOL:
            gone = own_roots(empty, full)
            if gone:
                out.append(f"the {who} domain has no share of the area, so its magnetisation has "
                           "no effect (no error reported for it)")
            return out, gone
    for i in range(n):
        for one, who in ((a, "first"), (b, "second")):
            r = one.angle_root[i]
            if r is not None and abs(one.m[i]) <= tol and (
                    abs(a.m[i]) > tol or abs(b.m[i]) > tol):
                out.append(f"a layer with no moment in the {who} domain: its angle has no effect "
                           f"({params.names[r]}, no error reported)")
                idx.add(r)
    mirrored = bool(np.all(np.abs(b.m - np.conj(a.m)) <= tol))
    if mirrored or bool(np.all(np.abs(b.m - a.m) <= tol)):
        same: set[int] = set() if rs is None else {rs}
        for i in range(n):
            for ra, rb in ((a.msld_root[i], b.msld_root[i]),
                           (a.angle_root[i], b.angle_root[i])):
                if ra is not None and rb is not None and ra != rb:
                    same |= {ra, rb}
        if same:
            out.append("the two domains have the same magnetisation, so the share has no effect "
                       "and their values cannot be told apart (no error reported for them)")
        return out, idx | same
    out.extend(_across_field(params, a, b))
    on = [i for i in range(n) if abs(a.m[i]) > tol or abs(b.m[i]) > tol]
    if rs is None or any(abs(a.m[i]) <= tol or abs(b.m[i]) <= tol for i in on):
        return out, idx
    turn = np.asarray([b.m[i] / a.m[i] for i in on])
    axis = np.asarray([a.m[i] / a.m[on[0]] for i in on])
    if (np.abs(turn - turn[0]).max() > _TOL or abs(abs(turn[0]) - 1.0) > _TOL
            or np.abs(axis.imag).max() > _TOL):
        return out, idx
    for m in (a.m[on[0]], b.m[on[0]]):
        if abs(float(m.imag)) <= tol:
            return out, idx  # an axis on the field line drops out of the family
    ra_all = [a.angle_root[i] for i in on]
    rb_all = [b.angle_root[i] for i in on]
    if any(r is None for r in (*ra_all, *rb_all)) or set(ra_all) & set(rb_all):
        return out, idx
    roots = sorted({r for r in (*ra_all, *rb_all) if r is not None})
    idx |= {*roots, rs}
    out.append(f"the angles of the two domains ({', '.join(params.names[r] for r in roots)}) and "
               "the share cannot all be fitted: with the same size of moment in every layer of "
               "both domains the intensities depend on the angles only through two "
               "share-weighted averages of cos(angle), so a whole family of values fits equally "
               "well (no error reported for them). Fix one angle, or a moment that differs "
               "between the domains")
    return out, idx


def _across_field(params: ReflParams, a: _Domain, b: _Domain) -> list[str]:
    """Item 5: a warning for each domain whose moment can be reversed inside its limits."""
    out = []
    for one, who in ((a, "first"), (b, "second")):
        on = [i for i in range(len(one.msld)) if one.msld[i] != 0.0]
        if not on or any(one.angle_root[i] is not None or abs(one.angle[i] % 180.0 - 90.0) > _TOL
                         for i in on):
            continue
        reversible = True
        for i in on:
            r = one.msld_root[i]
            if r is None:
                reversible = False
                break
            j = params.free.index(r)
            lo, hi = float(params.lo[j]), float(params.lo[j] + params.span[j])
            reversible = reversible and lo <= -one.msld[i] <= hi
        if reversible:
            out.append(f"the data cannot tell the sign of the moment of the {who} domain across "
                       "the field: a moment and its reverse give the same intensities. Bound the "
                       "magnetic SLD to one side of zero to choose")
    return out


def own_twin_notes(params: ReflParams, v: NDArray[np.float64], stack: ReflStack,
                   errs: NDArray[np.float64], held: NDArray[np.bool_]
                   ) -> tuple[list[str], set[int]]:
    """``(warnings, indices)``: when one domain's value of a layer is held as not determined and
    the other domain's value of it agrees within 3 of its own errors, that error bar is only
    the one with its twin held where it stopped, so the twin gets none either."""
    if not _is_own_profile(params, stack):
        return [], set()
    idx: set[int] = set()
    for name in params.names:
        if not (_LAYER.match(name) and name[2:] in params.index):
            continue
        a, b = params.root[params.index[name[2:]]], params.root[params.index[name]]
        for one, twin in ((a, b), (b, a)):
            if (one != twin and held[one] and not held[twin] and twin in params.free
                    and abs(float(v[one] - v[twin])) <= 3.0 * float(errs[twin])):
                idx.add(twin)
    if not idx:
        return [], set()
    listed = ", ".join(params.names[i] for i in sorted(idx))
    return ([f"a value the data do not determine in one domain agrees with its twin in the other, "
             f"so neither can be given alone (no error reported): {listed}"], idx)
