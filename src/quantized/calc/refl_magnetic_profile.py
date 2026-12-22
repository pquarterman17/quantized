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

from quantized.calc.refl_profile_grid import profile_points
from quantized.calc.sld import plateau_range, sld_profile

if TYPE_CHECKING:
    from quantized.calc.refl_graded import ReflStack
    from quantized.calc.refl_model import ReflChannel, ReflParams

__all__ = ["magnetic_profiles"]


def _angle_curve(z: NDArray[np.float64], thickness: NDArray[np.float64],
                 msld: NDArray[np.float64], angle: NDArray[np.float64]) -> list[float | None]:
    """The angle of the layer each depth lies in; ``None`` in a layer with no magnetisation."""
    edges = np.cumsum(thickness[1:-1])  # the interfaces below layers 1 .. n-2
    layer = np.searchsorted(edges, z, side="right") if edges.size else np.zeros(z.size, int)
    layer = np.clip(layer + 1, 0, msld.size - 1)
    layer = np.where(z < 0.0, 0, layer)
    return [float(angle[k]) if msld[k] != 0.0 else None for k in layer]


def magnetic_profiles(stack: ReflStack, params: ReflParams, v: NDArray[np.float64],
                      chans: list[ReflChannel], *, n_points: int = 500) -> list[dict[str, Any]]:
    """One ``{set, z, nuclear, magnetic, angle}`` per sample that has a polarised channel.

    Empty unless the model needs the matrix engine (a spin-flip channel or a tilted layer):
    a collinear model keeps its two spin profiles and its response unchanged."""
    if not stack.matrix:
        return []
    out = []
    for sample in sorted({c.sample for c in chans if c.spin}):
        rows, msld, angle = stack.for_sample(sample).build_magnetic(params, v)
        z_range = plateau_range([rows])
        # A short period needs a finer depth grid than the default (calc.refl_profile_grid).
        n = (profile_points([rows], n_points, z_range[1] - z_range[0]) if stack.has_repeats
             else n_points)
        z, nuclear = sld_profile(rows, n_points=n, z_range=z_range)
        magnetic_rows = rows.copy()
        magnetic_rows[:, 1] = msld
        _, magnetic = sld_profile(magnetic_rows, n_points=n, z_range=z_range)
        out.append({"set": sample, "z": z.tolist(), "nuclear": nuclear.tolist(),
                    "magnetic": magnetic.tolist(),
                    "angle": _angle_curve(z, rows[:, 0], msld, angle)})
    return out
