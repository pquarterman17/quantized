r"""The magnetic depth profile of a stack the spin matrix engine computes.

A collinear stack has one SLD profile per spin state, ``sld +- msld``. That is the whole
story only while every layer is magnetised along the guide field. For a tilted stack (a
layer's ``mangle`` off the field line) and for any spin-flip channel, the two spin
profiles hide the part of the magnetisation perpendicular to the field, so the honest
picture is refl1d's: the nuclear SLD, the magnetic SLD (``rhoM``) and the angle of the
magnetisation (``thetaM``) as three curves of depth.

Pure calc layer. The nuclear and magnetic curves share the error-function interfaces of
``calc.sld.sld_profile``; the angle is the nominal one of each layer (an angle has no
meaningful blend across an interface) and is ``None`` where the layer is not magnetic.

Angle convention, as in ``calc.refl_spinflip``: degrees from the guide field, 0 = along it.
refl1d's ``thetaM`` is ``270 + angle``.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_mixture import stack_labels
from quantized.calc.refl_profile_grid import profile_points
from quantized.calc.sld_substrate import (
    plateau_range_substrate,
    sld_profile_substrate,
    substrate_total,
)

if TYPE_CHECKING:
    from quantized.calc.refl_graded import ReflStack
    from quantized.calc.refl_model import ReflChannel, ReflParams

__all__ = ["magnetic_profiles", "profile_curves"]


def _angle_curve(z: NDArray[np.float64], thickness: NDArray[np.float64],
                 msld: NDArray[np.float64], angle: NDArray[np.float64]) -> list[float | None]:
    """The angle of the layer each depth lies in; ``None`` in a layer with no magnetisation."""
    edges = np.cumsum(thickness[1:-1])  # the interfaces below layers 1 .. n-2
    layer = np.searchsorted(edges, z, side="right") if edges.size else np.zeros(z.size, int)
    layer = np.clip(layer + 1, 0, msld.size - 1)
    layer = np.where(z < 0.0, 0, layer)
    return [float(angle[k]) if msld[k] != 0.0 else None for k in layer]


def _stacks(stack: ReflStack, params: ReflParams, v: NDArray[np.float64], sample: str
            ) -> list[tuple[str | None, NDArray[np.float64], NDArray[np.float64],
                            NDArray[np.float64]]]:
    """``(label, rows, msld, angle)`` of the sample's stack, or of both stacks of a mixture."""
    view = stack.for_sample(sample)
    rows, msld, angle = view.build_magnetic(params, v)
    if view.mixture is None:
        return [(None, rows, msld, angle)]
    first, second = stack_labels(view.mixture.fraction(params, v, view.sample))
    r2, m2, a2 = view.mixture.second_magnetic(params, v, view.sample)
    return [(first, rows, msld, angle), (second, r2, m2, a2)]


def profile_curves(stack: ReflStack, params: ReflParams, v: NDArray[np.float64], sample: str,
                   *, n_points: int = 500) -> list[dict[str, Any]]:
    """One ``{set, [stack,] z, nuclear, magnetic, angle}`` per stack of one sample, on a depth
    axis the stacks of a mixture share."""
    shown = _stacks(stack, params, v, sample)
    z_range = plateau_range_substrate([r for _, r, _, _ in shown])
    # A short period needs a finer depth grid than the default (calc.refl_profile_grid).
    n = (profile_points([r for _, r, _, _ in shown], n_points, z_range[1] - z_range[0])
         if stack.has_repeats else n_points)
    out = []
    for name, rows, msld, angle in shown:
        z, nuclear = sld_profile_substrate(rows, n_points=n, d_range=z_range)
        magnetic_rows = rows.copy()
        magnetic_rows[:, 1] = msld
        _, magnetic = sld_profile_substrate(magnetic_rows, n_points=n, d_range=z_range)
        out.append({"set": sample, **({"stack": name} if name else {}),
                    "z": z.tolist(), "nuclear": nuclear.tolist(), "magnetic": magnetic.tolist(),
                    "angle": _angle_curve(substrate_total(rows) - z, rows[:, 0], msld, angle)})
    return out


def magnetic_profiles(stack: ReflStack, params: ReflParams, v: NDArray[np.float64],
                      chans: list[ReflChannel], *, n_points: int = 500) -> list[dict[str, Any]]:
    """The profiles of every sample that has a polarised channel (one per stack of a mixture,
    named with its share of the area).

    Empty unless the model needs the matrix engine (a spin-flip channel or a tilted layer):
    a collinear model keeps its two spin profiles and its response unchanged."""
    if not stack.matrix:
        return []
    out: list[dict[str, Any]] = []
    for sample in sorted({c.sample for c in chans if c.spin}):
        out += profile_curves(stack, params, v, sample, n_points=n_points)
    return out
