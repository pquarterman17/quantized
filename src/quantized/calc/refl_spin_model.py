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

import os
import re
import threading
from typing import TYPE_CHECKING, Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_instrument import channel_grid
from quantized.calc.refl_model import ReflChannel, ReflParams, has_expr
from quantized.calc.refl_spinflip import CHANNELS, cross_sections

if TYPE_CHECKING:
    from quantized.calc.refl_graded import ReflStack

__all__ = ["field_line_angles", "needs_spin_matrix", "spin_matrix_curve", "warm_sections"]

_MANGLE = re.compile(r"^(?:S[0-9]+\.|B\.)?L(0|[1-9][0-9]*)\.mangle$", re.ASCII)
# The second domain's one angle (calc.refl_mixture), the first data set's or a data set's own.
_MOMENT_ANGLE = re.compile(r"^(?:S[0-9]+\.)?mix\.moment_angle$", re.ASCII)
_ANGLE_TAIL = "mix.moment_angle"
_MSLD = re.compile(r"^(?:S[0-9]+\.|B\.)?L(0|[1-9][0-9]*)\.msld$", re.ASCII)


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


_FRACTION = re.compile(r"^(?:S[0-9]+\.)?mix\.fraction$", re.ASCII)
_SECOND = re.compile(r"^B\.|^(?:S[0-9]+\.)?mix\.", re.ASCII)
_OTHER_SET = re.compile(r"^S([0-9]+)\.", re.ASCII)
#: Most bytes of cross sections kept for reuse between model evaluations of one fit.
_CACHE_BYTES = 96 * 2**20


def _state(stack: ReflStack, params: ReflParams, v: NDArray[np.float64], which: int = 1) -> bytes:
    """The values a stack's cross sections can depend on, as bytes: every parameter but the
    ones that are applied AFTER the cross sections (scale, background, the shares, the names the
    channels give their instrument values: those are in the grid) and the other data sets' own
    cells (a data set reads its own and the shared ones). The first stack (``which`` 0) never
    reads the second stack's values or the domain's factor and angle, so those are left out
    of its key too. A step in any of the left-out parameters finds the cross sections of the
    other values still there."""
    memo = stack.xs_state
    key = (id(params), stack.sample, which)
    hit = memo.get(key)
    if hit is None:
        keep = [i for i, n in enumerate(params.names) if n not in stack.inert
                and not _FRACTION.match(n) and not (which == 0 and _SECOND.match(n))
                and not ((m := _OTHER_SET.match(n)) and f"S{int(m.group(1))}" != stack.sample)]
        memo[key] = hit = (params, np.asarray(keep, dtype=np.intp))  # params kept: id() unique
    return v[hit[1]].tobytes()


def _compute(stack: ReflStack, params: ReflParams, v: NDArray[np.float64], which: int,
             q: NDArray[np.float64], res: Any) -> NDArray[np.float64]:
    """The cross sections of a data set's first (0) or second (1) stack at ``q``."""
    if which == 0:
        rows, msld, angle = stack.build_magnetic(params, v)
    else:
        assert stack.mixture is not None
        rows, msld, angle = stack.mixture.second_magnetic(params, v, stack.sample)
    return cross_sections(q, rows, msld, angle, resolution=res)


def _keep(stack: ReflStack, key: Any, got: NDArray[np.float64]) -> None:
    stack.xs_cache[key] = got
    stack.xs_bytes += got.nbytes
    while stack.xs_bytes > _CACHE_BYTES and len(stack.xs_cache) > 1:
        stack.xs_bytes -= stack.xs_cache.pop(next(iter(stack.xs_cache))).nbytes


def warm_sections(chans: list[ReflChannel], masks: list[NDArray[np.bool_]], params: ReflParams,
                  v: NDArray[np.float64], stack: ReflStack) -> None:
    """Compute the cross sections a model evaluation will need, in a bounded pool of threads.

    A joint fit of several data sets with a second domain needs one spin-matrix call per data
    set, grid and stack, each independent of the others and each spending its time in numpy
    loops that release the GIL. They are computed here (the results do not depend on how many
    threads there are or in which order they finish: every call is the same pure function of
    its inputs, and they are stored in the order they were listed), then
    :func:`spin_matrix_curve` finds them. Does nothing for fewer than 2 calls."""
    todo: dict[Any, tuple[ReflStack, int, NDArray[np.float64], Any]] = {}
    for ch, m in zip(chans, masks, strict=True):
        st = stack.for_channel(ch)
        if not (st.matrix and ch.spin) or ch.smearing != "fine":
            continue
        q, res = channel_grid(ch, params, v, m)
        f = 0.0 if st.mixture is None else st.mixture.fraction(params, v, st.sample)
        grid = (q.tobytes(), None if res is None else np.asarray(res, dtype=float).tobytes())
        for which, wanted in ((0, f < 1.0), (1, st.mixture is not None and f > 0.0)):
            key = (st.sample, which, _state(st, params, v, which), *grid)
            if wanted and key not in st.xs_cache and key not in todo:
                todo[key] = (st, which, q, res)
    if len(todo) < 2:
        return
    jobs = list(todo.items())
    done = _pool().map(lambda kv: _compute(kv[1][0], params, v, kv[1][1], kv[1][2], kv[1][3]),
                       jobs)
    for (key, (st, _w, _q, _r)), got in zip(jobs, done, strict=True):
        _keep(st, key, got)


_POOL: Any = None
_POOL_LOCK = threading.Lock()
#: Threads for spin-matrix calls, shared by every fit and sampler of the process.
MAX_THREADS = 4


def _pool() -> Any:
    global _POOL
    with _POOL_LOCK:
        if _POOL is None:
            from concurrent.futures import ThreadPoolExecutor

            _POOL = ThreadPoolExecutor(max_workers=max(1, min(MAX_THREADS, os.cpu_count() or 1)),
                                       thread_name_prefix="qz-refl-matrix")
        return _POOL


def _stack_sections(stack: ReflStack, params: ReflParams, v: NDArray[np.float64],
                    q: NDArray[np.float64], res: Any) -> NDArray[np.float64]:
    """(4, N) cross sections of the model: its stack, or the share-weighted sum of the two
    stacks of a mixture (the domains do not interfere, so intensities add). A share of exactly
    0 or 1 is the one stack alone, bit for bit. Each stack's cross sections are kept for the
    next evaluation that has the same values and grid (a fit's finite-difference steps change
    one parameter at a time)."""
    mix = stack.mixture
    f = 0.0 if mix is None else mix.fraction(params, v, stack.sample)
    grid = (q.tobytes(), None if res is None else np.asarray(res, dtype=float).tobytes())

    def one(which: int) -> NDArray[np.float64]:
        key = (stack.sample, which, _state(stack, params, v, which), *grid)
        got = stack.xs_cache.get(key)
        if got is None:
            got = _compute(stack, params, v, which, q, res)
            _keep(stack, key, got)
        return np.asarray(got, dtype=float)

    r1 = one(0) if f < 1.0 else None
    r2 = one(1) if mix is not None and f > 0.0 else None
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
    other channels of the same evaluation (same values, sample, Q points and resolution), so a
    four-channel fit on a shared grid pays for one."""
    assert ch.xs is not None
    q, res = grid if grid is not None else (
        ch.q_all[m], ch.dq[m] if ch.dq is not None else ch.resolution)
    r = _stack_sections(stack, params, v, q, res)
    r = r[CHANNELS.index(ch.xs)]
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
