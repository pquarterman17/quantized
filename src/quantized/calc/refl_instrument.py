r"""Per-data-set instrument values: angle offset and sample broadening, and how a channel's
points are laid out for the model.

Pure calc layer. Both follow refl1d's probe definitions (``theta_offset`` and
``sample_broadening``), written out here:

* **Angle offset** ``o`` (degrees, ``theta_offset``): the sample sits ``o`` degrees away from
  perfect alignment, so a point measured at the nominal angle ``theta`` (from its Q and the
  wavelength, ``sin(theta) = Q lambda / 4 pi``) has the model's value at the shifted
  ``Q' = 4 pi sin(theta + o) / lambda``. Positive ``o`` moves the model to larger Q. The
  resolution of the point is not recomputed (it stays the data's own).
* **Sample broadening** ``w`` (degrees, ``sample_broadening``, FWHM): extra angular divergence
  from sample curvature. With the beam's own FWHM angular divergence ``dT`` (``angular_divergence``)
  and the nominal angle, the 1-sigma Q resolution ``dQ`` of a point becomes
  ``sqrt(|dQ^2 + (4 pi cos(theta) / lambda)^2 (2 w' dT' + w'^2)|)`` with ``w'`` and ``dT'``
  the 1-sigma widths in radians (FWHM / 2.3548); a negative ``w`` can focus, hence the
  absolute value.

Both are ordinary fit parameters named per channel like ``scale`` (``theta_offset``,
``sample_broadening`` unless the channel names its own). They need the wavelength of the data
set, and the broadening its angular divergence, per point or one value; a channel without them
cannot use the parameter and is refused in one sentence. An absent or zero value changes
nothing, bit for bit.

What the data cannot tell apart, reported by :func:`instrument_notes`: the offset moves the
fringes in Q exactly as a different thickness (or scale of Q) does, and is not told apart from
the critical edge's position if the SLD is free; the broadening washes out fringes exactly as
roughness and a coarser resolution do.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_model import FWHM_TO_SIGMA, ReflChannel, ReflParams
from quantized.calc.refl_smear import smear_linear

__all__ = ["channel_grid", "check_instrument", "evaluate_curve", "instrument_active",
           "instrument_notes"]

_LAYER = re.compile(r"^(?:S[0-9]+\.)?L(?:0|[1-9][0-9]*)\.(thickness|roughness)$", re.ASCII)


def instrument_active(params: ReflParams, name: str) -> bool:
    """Whether the parameter ``name`` can be anything but 0: it varies, is tied or derived,
    or starts away from 0."""
    i = params.index.get(name)
    return i is not None and (i in params.free or params.tie[i] is not None
                              or params.expr[i] is not None or params.values[i] != 0.0)


def check_instrument(chans: list[ReflChannel], params: ReflParams) -> None:
    """Refuse an angle offset or a sample broadening a channel cannot use, plainly."""
    for c in chans:
        off = instrument_active(params, c.offset_name)
        brd = instrument_active(params, c.broadening_name)
        if not (off or brd):
            continue
        what = "angle offset" if off and not brd else (
            "sample broadening" if brd and not off else "angle offset and sample broadening")
        if c.wavelength is None:
            raise ValueError(f"{c.label}: the {what} needs the wavelength of this data set "
                             "(in angstrom)")
        if brd and c.divergence is None:
            raise ValueError(f"{c.label}: the sample broadening also needs the angular "
                             "divergence of the beam for this data set (FWHM, in degrees)")
        top = float(np.max(c.q_all[c.mask])) * float(np.max(c.wavelength)) / (4.0 * math.pi)
        if top >= 1.0:
            raise ValueError(f"{c.label}: Q reaches beyond 4 pi / wavelength, which no angle "
                             "gives; check the wavelength")


def _masked(value: NDArray[np.float64] | float | None, m: NDArray[np.bool_]
            ) -> NDArray[np.float64] | float | None:
    return value[m] if isinstance(value, np.ndarray) else value


def channel_grid(ch: ReflChannel, params: ReflParams, v: NDArray[np.float64],
                 m: NDArray[np.bool_]) -> tuple[NDArray[np.float64], Any]:
    """``(q, resolution)`` the model is evaluated at for the masked points of a channel: the
    data's own unless the channel has an angle offset or a sample broadening that is not 0."""
    q = ch.q_all[m]
    res: Any = ch.dq[m] if ch.dq is not None else ch.resolution
    off = params.get(v, ch.offset_name, 0.0)
    wid = params.get(v, ch.broadening_name, 0.0)
    if off == 0.0 and wid == 0.0:
        return q, res
    lam = _masked(ch.wavelength, m)
    assert lam is not None  # check_instrument
    theta = np.arcsin(np.clip(q * lam / (4.0 * math.pi), 0.0, 1.0))
    sigma = None if res is None else np.asarray(res, dtype=float) * (
        q if np.ndim(res) == 0 else 1.0)
    if wid != 0.0:
        div = _masked(ch.divergence, m)
        assert div is not None
        s_t = np.radians(div) * FWHM_TO_SIGMA
        s_w = math.radians(wid) * FWHM_TO_SIGMA
        base = 0.0 if sigma is None else sigma**2
        k = 4.0 * math.pi / lam * np.cos(theta)
        sigma = np.sqrt(np.abs(base + k**2 * (2.0 * s_w * s_t + s_w**2)))
    if off != 0.0:
        q = np.maximum(4.0 * math.pi * np.sin(theta + math.radians(off)) / lam, 1e-6)
    return np.asarray(q, dtype=float), (None if sigma is None else np.broadcast_to(sigma, q.shape))


def evaluate_curve(ch: ReflChannel, params: ReflParams, v: NDArray[np.float64],
                   m: NDArray[np.bool_],
                   curve: Callable[[NDArray[np.float64], Any], NDArray[np.float64]]
                   ) -> NDArray[np.float64]:
    """The model of one channel: ``curve(q, resolution)`` at the channel's grid, smeared by the
    model itself (the default) or, for ``smearing = "data_points"``, the way refl1d does it:
    the curve at the data points only, joined by lines, then averaged (``calc.refl_smear``)."""
    q, res = channel_grid(ch, params, v, m)
    if ch.smearing != "data_points" or res is None:
        return curve(q, res)
    sigma = np.asarray(res, dtype=float)
    sigma = sigma * q if sigma.ndim == 0 else sigma
    if not np.any(sigma > 0):
        return curve(q, None)
    nodes = np.unique(q)
    if nodes.size < 2:
        return curve(q, None)
    y = np.asarray(curve(nodes, None), dtype=float)
    return np.asarray(smear_linear(nodes, y, q, sigma), dtype=float)


def instrument_notes(params: ReflParams, chans: list[ReflChannel]) -> tuple[list[str], set[int]]:
    """``(warnings, indices)`` for what a free angle offset or sample broadening cannot be told
    apart from, in the way ``calc.refl_errors`` marks a parameter the data do not determine.

    * a free offset together with a free thickness (or scale of Q): both move the fringes in
      Q, and for one data set the offset (a shift of Q by ``Q cot(theta) o``) is nearly a
      change of Q's scale, which a thickness change imitates over a short range;
    * a free sample broadening together with a free roughness: both damp the fringes and
      the high-Q tail.

    The indices are the offset (or broadening) parameter and the free parameters it is named
    with; they are reported as not determined, so they carry no error bar."""
    free = set(params.free)
    thick = [i for i in free if _LAYER.match(params.names[i])
             and params.names[i].endswith("thickness")]
    rough = [i for i in free if _LAYER.match(params.names[i])
             and params.names[i].endswith("roughness")]
    idx: set[int] = set()
    notes: list[str] = []
    seen: set[str] = set()
    for c in chans:
        for name, mates, why in (
                (c.offset_name, thick, "the angle offset and the film thickness both move the "
                 "fringes along Q"),
                (c.broadening_name, rough, "the sample broadening and the roughness both wash "
                 "out the fringes and the high-Q tail")):
            i = params.index.get(name)
            if i is None or i not in free or name in seen or not mates:
                continue
            seen.add(name)
            idx |= {i, *mates}
            notes.append(f"{why}, so the data of {c.label} cannot tell them apart (no error "
                         f"reported for {name} or for " + ", ".join(params.names[j] for j in mates)
                         + "). Fix one of them, or give it a narrow range")
    return notes, idx
