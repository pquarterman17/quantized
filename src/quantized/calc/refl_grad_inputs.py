r"""What the kernels read for one curve, and how it moves with the free parameters.

Pure calc layer. The chain rule of the exact gradient of a reflectivity fit is

    d model / d x_k  =  sum over kernel inputs  (d model / d input)  *  (d input / d x_k)

The first factor comes from the kernels (``calc.refl_grad_scalar``, ``calc.refl_grad_spin``). The
second never evaluates a reflectivity: the inputs of a curve (scale, background, mixture share,
angle offset, sample broadening, and every number the kernel reads, written out as the model
builds them) come from the model's own cheap builders (``ReflStack.compact``,
``build_magnetic``, the mixture's second stack), called at a few points around the current
free vector and differenced. Ties, expressions, graded layers, dead layers, repeat blocks and
their drift, a second stack and a data set's own cells all pass through ``ReflParams.full`` and
the builders exactly as in a model evaluation, so one path covers every feature. The builders
are affine in most parameters (central differences are exact up to rounding there) and smooth
in the rest (a graded layer's spline), so a central difference of step ``H`` in the
bound-normalised coordinate has an error of order ``H^2`` times a third derivative. A point on a
bound uses the three-point one-sided formula.

If the inputs of a perturbed point do not have the same structure as at the base (a layer
appears, a block changes size), the parameter has no exact chain and is reported as such: the
caller takes a difference of the model for that column.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_model import ReflChannel, ReflParams
from quantized.calc.refl_period import drifts, explode_drifted, fold_single

__all__ = ["Call", "Inputs", "Stencil", "gather", "group_key", "stencil_for"]

F64 = NDArray[np.float64]
#: Step of the central differences of the builders, in the bound-normalised coordinate.
H = 1e-4
#: A roughness at or below this (Angstrom) is 0 for the derivative (the solver keeps a start on a
#: bound strictly inside by ~1e-10 of the range).
ZERO_SIGMA = 1e-3
N_HEAD = 5  # scale, background, share, angle offset, sample broadening


@dataclass(frozen=True)
class Call:
    """One kernel evaluation: the rows (and blocks, or magnetic SLDs and angles) it reads."""

    kind: str  # "scalar" | "spin"
    which: int  # 0: the first stack, 1: the second
    lay: F64
    blocks: tuple[tuple[int, int, int, float | None], ...] = ()
    msld: F64 | None = None
    angle: F64 | None = None
    start: int = 0  # offset of this call's numbers in ``Inputs.vec``
    size: int = 0


@dataclass
class Inputs:
    """Everything the kernels read for one channel at one parameter vector."""

    mode: str  # "plain" | "mixture" | "spin"
    scale: float
    background: float
    share: float
    offset: float
    width: float
    calls: list[Call]
    vec: F64 = field(default_factory=lambda: np.zeros(0))
    signature: tuple[Any, ...] = ()
    #: Entries of ``vec`` that are roughnesses of exactly 0 (the kernels' derivative there is 0).
    zero_roughness: NDArray[np.bool_] = field(default_factory=lambda: np.zeros(0, dtype=bool))


def _scalar_call(rows: F64, blocks: Any, which: int) -> Call:
    lay, kept = fold_single(np.asarray(rows, dtype=float), blocks)
    if drifts(kept):
        lay, kept = explode_drifted(lay, kept)
    tup = tuple((int(b[0]), int(b[1]), int(b[2]), None if b[3] is None else float(b[3]))
                for b in kept)
    return Call("scalar", which, np.asarray(lay, dtype=float), tup)


def gather(ch: ReflChannel, params: ReflParams, v: F64, stack: ReflStack) -> Inputs:
    """The kernel inputs of the channel ``ch`` at the full parameter vector ``v``; ``stack``
    is the channel's own (``stack.for_channel(ch)``)."""
    share = 0.0
    calls: list[Call] = []
    if stack.matrix and ch.spin:
        mode = "spin"
        if stack.mixture is not None:
            share = stack.mixture.fraction(params, v, ch.sample)
        rows, msld, angle = stack.build_magnetic(params, v)
        calls.append(Call("spin", 0, rows, msld=msld, angle=angle))
        if stack.mixture is not None:
            r2, m2, a2 = stack.mixture.second_magnetic(params, v, stack.sample)
            calls.append(Call("spin", 1, r2, msld=m2, angle=a2))
    else:
        rows, blocks = stack.compact(params, v, ch.spin)
        calls.append(_scalar_call(rows, blocks, 0))
        mode = "plain"
        if stack.mixture is not None:
            mode = "mixture"
            share = stack.mixture.fraction(params, v, ch.sample)
            r2, b2 = stack.mixture.second_compact(params, v, ch.spin, ch.sample)
            calls.append(_scalar_call(r2, b2, 1))
    head = [params.get(v, ch.scale_name, 1.0), params.get(v, ch.background_name, 0.0), share,
            params.get(v, ch.offset_name, 0.0), params.get(v, ch.broadening_name, 0.0)]
    parts: list[F64] = [np.asarray(head, dtype=float)]
    zero: list[NDArray[np.bool_]] = [np.zeros(N_HEAD, dtype=bool)]
    pos = N_HEAD
    out: list[Call] = []
    sig: list[Any] = [mode]
    for c in calls:
        pieces = [c.lay.ravel()]
        zr = np.zeros(c.lay.shape, dtype=bool)
        zr[1:, 3] = c.lay[1:, 3] <= ZERO_SIGMA
        flags = [zr.ravel()]
        if c.kind == "scalar":
            tops = np.array([0.0 if b[3] is None else b[3] for b in c.blocks], dtype=float)
            pieces.append(tops)
            flags.append(np.array([b[3] is not None and b[3] <= ZERO_SIGMA for b in c.blocks],
                                  dtype=bool))
        else:
            assert c.msld is not None and c.angle is not None
            pieces += [c.msld, c.angle]
            flags += [np.zeros(c.lay.shape[0], dtype=bool)] * 2
        flat = np.concatenate(pieces)
        parts.append(flat)
        zero.append(np.concatenate(flags))
        out.append(Call(c.kind, c.which, c.lay, c.blocks, c.msld, c.angle, pos, flat.size))
        pos += flat.size
        sig.append((c.kind, c.which, c.lay.shape,
                    tuple((b[0], b[1], b[2], b[3] is None) for b in c.blocks)))
    return Inputs(mode, head[0], head[1], share, head[3], head[4], out,
                  np.concatenate(parts), tuple(sig), np.concatenate(zero))


@dataclass
class Stencil:
    """Where the builders are read around ``x``, per free parameter: ``plan[k]`` is a list of
    ``(shift of x[k] or None for the base point, coefficient)``; the difference is their sum
    divided by ``steps[k]``. Points are made on demand (:class:`_Point`), so a parameter nobody
    asks about costs nothing."""

    plan: list[list[tuple[float | None, float]]]
    steps: F64


def stencil_for(x: F64, h: float = H) -> Stencil:
    """Central points ``x +- h e_k`` (three-point one-sided ones against a bound)."""
    plan: list[list[tuple[float | None, float]]] = []
    for k in range(x.size):
        lo_ok, hi_ok = x[k] - h >= 0.0, x[k] + h <= 1.0
        if lo_ok and hi_ok:
            plan.append([(h, 1.0), (-h, -1.0)])
        elif hi_ok:  # at the lower bound
            plan.append([(None, -3.0), (h, 4.0), (2 * h, -1.0)])
        else:  # at the upper bound
            plan.append([(None, 3.0), (-h, -4.0), (-2 * h, 1.0)])
    return Stencil(plan, np.full(x.size, 2.0 * h))


def group_key(ch: ReflChannel, st: ReflStack) -> tuple[Any, ...]:
    """What channels must share to read the same kernel inputs: the data set, the spin (only
    where the scalar engine builds its rows with it), and the names of the values applied to
    the curve. Channels with one key have the same dependence on every parameter."""
    spin = bool(st.matrix and ch.spin)
    return (ch.sample, None if spin else ch.spin, spin, ch.scale_name, ch.background_name,
            ch.offset_name, ch.broadening_name)
