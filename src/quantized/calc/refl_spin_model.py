r"""Wiring of the spin matrix engine (``calc.refl_spinflip``) into the reflectivity fit.

Pure calc layer, used by :mod:`quantized.calc.refl_graded` (the stack decides once
whether it needs the matrix engine) and :func:`quantized.calc.refl_fit.channel_model`.

When the matrix engine is used
------------------------------
The scalar engine (two Parratt curves, ``++`` and ``--``) is exact for a collinear
model and is kept for it, so every existing fit is numerically identical and as fast.
The matrix engine is used for ALL polarised channels of a model when

* some channel is a spin-flip channel, ``"+-"`` (incident +, outgoing -) or ``"-+"``; or
* some layer's ``L{i}.mangle`` can leave the guide-field line: it varies, is tied or
  derived, or is fixed at anything but a multiple of 180 degrees (0 and 180 stay
  collinear: the scalar engine takes ``msld * cos(mangle)``).

Unpolarised channels never see the magnetism and always use the scalar engine.

Refused, with a plain message, rather than computed wrongly: graded layers and a
mixture of two stacks together with a spin-flip channel or a tilted layer (their
slabs carry no angle yet), and a spin-flip channel in a model with no magnetic layer.

Imperfect polarisation is not modelled: the data must be polarisation-corrected.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import TYPE_CHECKING, Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_model import ReflChannel, ReflParams, has_expr
from quantized.calc.refl_spinflip import CHANNELS, cross_sections

if TYPE_CHECKING:
    from quantized.calc.refl_graded import ReflStack

__all__ = ["field_line_angles", "mirror_warning", "needs_spin_matrix", "spin_matrix_curve"]

_MANGLE = re.compile(r"^(?:S[0-9]+\.|B\.)?L(0|[1-9][0-9]*)\.mangle$", re.ASCII)
_MSLD = re.compile(r"^(?:S[0-9]+\.|B\.)?L(0|[1-9][0-9]*)\.msld$", re.ASCII)
_CACHE_SIZE = 8


def _is_collinear_fixed(spec: dict[str, Any]) -> bool:
    free = bool(spec.get("vary")) or spec.get("tie") not in (None, "") or has_expr(spec)
    return not free and float(spec["value"]) % 180.0 == 0.0


def needs_spin_matrix(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                      graded: Sequence[dict[str, Any]] | None) -> bool:
    """Whether the model needs the matrix engine; ``ValueError`` for what it cannot do."""
    flip = any(c.get("spin") in ("+-", "-+") for c in channels)
    names = [str(p["name"]) for p in parameters]
    tilted = any(_MANGLE.match(str(p["name"])) and not _is_collinear_fixed(p) for p in parameters)
    if not (flip or tilted):
        return False
    what = "a spin-flip channel" if flip else "a tilted magnetisation (L<i>.mangle)"
    if graded:
        raise ValueError(f"{what} cannot be combined with graded layers yet: a graded layer's "
                         "slabs carry no magnetisation angle")
    if any(n.startswith("B.") or n == "mix.fraction" for n in names):
        raise ValueError(f"{what} cannot be combined with a mixture of two stacks yet")
    if flip and not any(_MSLD.match(n) for n in names):
        raise ValueError("a spin-flip channel needs a magnetic layer: give a layer an msld "
                         "(L<i>.msld) and the angle of its magnetisation (L<i>.mangle)")
    return True


def spin_matrix_curve(ch: ReflChannel, params: ReflParams, v: NDArray[np.float64],
                      stack: ReflStack, m: NDArray[np.bool_]) -> NDArray[np.float64]:
    """One polarised channel (``++``, ``+-``, ``-+``, ``--``) as scale * R + background.

    All four cross sections of a stack and Q grid come from one call, kept for the
    other channels of the same evaluation (same parameter vector, sample, Q points and
    resolution), so a four-channel fit on a shared grid pays for one."""
    assert ch.xs is not None
    q = ch.q_all[m]
    res: Any = ch.dq[m] if ch.dq is not None else ch.resolution
    key = (id(params), v.tobytes(), stack.sample, q.tobytes(),
           None if res is None else np.asarray(res, dtype=float).tobytes())
    hit = stack.xs_cache.get(key)
    if hit is None:
        rows, msld, angle = stack.build_magnetic(params, v)
        r = cross_sections(q, rows, msld, angle, resolution=res)
        if len(stack.xs_cache) >= _CACHE_SIZE:
            stack.xs_cache.pop(next(iter(stack.xs_cache)), None)
        stack.xs_cache[key] = hit = (params, r)  # keeps params alive: id() stays unique
    r = hit[1][CHANNELS.index(ch.xs)]
    scale = params.get(v, ch.scale_name, 1.0)
    background = params.get(v, ch.background_name, 0.0)
    return np.asarray(np.maximum(scale * r + background, 0.0), dtype=float)


def field_line_angles(params: ReflParams, v: NDArray[np.float64],
                      errs: NDArray[np.float64], held: NDArray[np.bool_]) -> list[int]:
    """Indices of fitted ``mangle`` parameters whose error bar reaches the field line.

    A layer magnetised along (0) or against (180) the guide field flips no spin, and the
    spin-flip intensity grows only as sin(angle)^2, so near the line the data can bound an
    angle but not measure it: a quoted error bar there would be a straight-line
    approximation to a quadratic. Within two standard errors of the line the angle is
    reported as not determined."""
    out = []
    for i in params.free:
        if not _MANGLE.match(params.names[i]) or held[i] or not np.isfinite(errs[i]):
            continue
        phi = float(v[i]) % 180.0
        if min(phi, 180.0 - phi) < 2.0 * float(errs[i]):
            out.append(i)
    return out


def mirror_warning(params: ReflParams, v: NDArray[np.float64]) -> str | None:
    """A warning when fitted angles have an equally good mirror image, else None.

    Intensities do not change when every ``mangle`` changes sign, so a fit can land on
    either sign. It only matters if some varying angle is off the guide-field line AND
    the negated solution lies inside the allowed bounds of every varying angle, and every
    fixed angle is itself unchanged by negation (a multiple of 180)."""
    free = [(k, i) for k, i in enumerate(params.free) if _MANGLE.match(params.names[i])]
    if not free:
        return None
    if all(float(v[i]) % 180.0 == 0.0 for _, i in free):
        return None
    for i, name in enumerate(params.names):
        if _MANGLE.match(name) and i not in params.free and float(v[params.root[i]]) % 180.0:
            return None  # a fixed tilted angle breaks the mirror: relative signs are fixed
    for k, i in free:
        lo, hi = float(params.lo[k]), float(params.lo[k] + params.span[k])
        if not lo <= -float(v[i]) <= hi:
            return None
    names = ", ".join(params.names[i] for _, i in free)
    return (f"the data cannot tell the sign of the angles ({names}): negating all of them "
            "fits equally well. Bound them to one side of zero to choose")
