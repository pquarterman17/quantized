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

Graded layers: every slab of a graded layer carries the layer's ``msld`` and ``mangle``
(constant across the layer; a graded magnetic SLD is not modelled). A mixture of two stacks:
each cross section is the share-weighted sum of the two stacks' matrix intensities, the second
stack's ``B.L{i}.msld`` / ``B.L{i}.mangle`` read like the first's, repeat blocks in either.
Share 0 and 1 are one stack, bit for bit.

Refused, with a plain message, rather than computed wrongly: a spin-flip channel in a model
with no magnetic layer, and (as before) a mixture together with several samples.

Imperfect polarisation is not modelled: the data must be polarisation-corrected.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_model import ReflChannel, ReflParams, has_expr
from quantized.calc.refl_spinflip import CHANNELS, cross_sections

if TYPE_CHECKING:
    from quantized.calc.refl_graded import ReflStack

__all__ = ["field_line_angles", "needs_spin_matrix", "spin_matrix_curve"]

_MANGLE = re.compile(r"^(?:S[0-9]+\.|B\.)?L(0|[1-9][0-9]*)\.mangle$", re.ASCII)
# The second domain's one angle (calc.refl_mixture), the first data set's or a data set's own.
_MOMENT_ANGLE = re.compile(r"^(?:S[0-9]+\.)?mix\.moment_angle$", re.ASCII)
_ANGLE_TAIL = "mix.moment_angle"
_MSLD = re.compile(r"^(?:S[0-9]+\.|B\.)?L(0|[1-9][0-9]*)\.msld$", re.ASCII)
_CACHE_SIZE = 8


def _is_collinear_fixed(spec: dict[str, Any]) -> bool:
    free = bool(spec.get("vary")) or spec.get("tie") not in (None, "") or has_expr(spec)
    return not free and float(spec["value"]) % 180.0 == 0.0


def needs_spin_matrix(parameters: list[dict[str, Any]], channels: list[dict[str, Any]]) -> bool:
    """Whether the model needs the matrix engine; ``ValueError`` for what it cannot do."""
    flip = any(c.get("spin") in ("+-", "-+") for c in channels)
    names = [str(p["name"]) for p in parameters]
    tilted = any((_MANGLE.match(str(p["name"])) or _MOMENT_ANGLE.match(str(p["name"])))
                 and not _is_collinear_fixed(p) for p in parameters)
    if not (flip or tilted):
        return False
    if flip and not any(_MSLD.match(n) for n in names):
        raise ValueError("a spin-flip channel needs a magnetic layer: give a layer an msld "
                         "(L<i>.msld) and the angle of its magnetisation (L<i>.mangle)")
    return True


def _stack_sections(stack: ReflStack, params: ReflParams, v: NDArray[np.float64],
                    q: NDArray[np.float64], res: Any) -> NDArray[np.float64]:
    """(4, N) cross sections of the model: its stack, or the share-weighted sum of the two
    stacks of a mixture (the domains do not interfere, so intensities add). A share of exactly
    0 or 1 is the one stack alone, bit for bit."""
    mix = stack.mixture
    f = 0.0 if mix is None else mix.fraction(params, v, stack.sample)
    r1 = r2 = None
    if f < 1.0:
        rows, msld, angle = stack.build_magnetic(params, v)
        r1 = cross_sections(q, rows, msld, angle, resolution=res)
    if mix is not None and f > 0.0:
        rows, msld, angle = mix.second_magnetic(params, v, stack.sample)
        r2 = cross_sections(q, rows, msld, angle, resolution=res)
    if r2 is None:
        assert r1 is not None
        return r1
    if r1 is None:
        return r2
    return np.asarray((1.0 - f) * r1 + f * r2, dtype=float)


def spin_matrix_curve(ch: ReflChannel, params: ReflParams, v: NDArray[np.float64],
                      stack: ReflStack, m: NDArray[np.bool_],
                      grid: tuple[NDArray[np.float64], Any] | None = None) -> NDArray[np.float64]:
    """One polarised channel (``++``, ``+-``, ``-+``, ``--``) as scale * R + background.

    All four cross sections of a stack and Q grid come from one call, kept for the
    other channels of the same evaluation (same parameter vector, sample, Q points and
    resolution), so a four-channel fit on a shared grid pays for one."""
    assert ch.xs is not None
    q, res = grid if grid is not None else (
        ch.q_all[m], ch.dq[m] if ch.dq is not None else ch.resolution)
    key = (id(params), v.tobytes(), stack.sample, q.tobytes(),
           None if res is None else np.asarray(res, dtype=float).tobytes())
    hit = stack.xs_cache.get(key)
    if hit is None:
        r = _stack_sections(stack, params, v, q, res)
        if len(stack.xs_cache) >= _CACHE_SIZE:
            stack.xs_cache.pop(next(iter(stack.xs_cache)), None)
        stack.xs_cache[key] = hit = (params, r)  # keeps params alive: id() stays unique
    r = hit[1][CHANNELS.index(ch.xs)]
    scale = params.get(v, ch.scale_name, 1.0)
    background = params.get(v, ch.background_name, 0.0)
    return np.asarray(np.maximum(scale * r + background, 0.0), dtype=float)


def _factor_reaches_zero(params: ReflParams, v: NDArray[np.float64], errs: NDArray[np.float64],
                         held: NDArray[np.bool_], prefix: str = "") -> bool:
    i = params.index.get(prefix + "mix.moment_scale")
    return bool(i is not None and i in params.free and not held[i] and np.isfinite(errs[i])
                and abs(float(v[i])) < 2.0 * float(errs[i]))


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
        name = params.names[i]
        domain = _MOMENT_ANGLE.match(name)
        if not (_MANGLE.match(name) or domain) or held[i] or not np.isfinite(errs[i]):
            continue
        phi = float(v[i]) % 180.0
        if min(phi, 180.0 - phi) < 2.0 * float(errs[i]):
            out.append(i)
        elif domain and _factor_reaches_zero(params, v, errs, held, name[:-len(_ANGLE_TAIL)]):
            out.append(i)  # the second domain may have no moment: its angle has no effect
    return out
