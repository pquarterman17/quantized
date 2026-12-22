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

What the data cannot tell apart is reported by :func:`instrument_notes` and marked as not
determined: an offset that moves together with the thickness, the scale or an SLD, a broadening
that moves together with a roughness.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_model import FWHM_TO_SIGMA, ReflChannel, ReflParams
from quantized.calc.refl_smear import smear_linear

__all__ = ["CORRELATED", "channel_grid", "check_instrument", "evaluate_curve", "instrument_active",
           "instrument_notes"]

_LAYER = re.compile(r"^(?:S[0-9]+\.)?L(?:0|[1-9][0-9]*)\.(thickness|roughness)$", re.ASCII)
#: |correlation| at or above which two fitted values are one unknown (as ``calc.refl_domain``).
CORRELATED = 0.99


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


def _candidates(params: ReflParams, chans: list[ReflChannel], what: str) -> set[int]:
    """Free parameters (indices into ``params.names``) an instrument value can be confused
    with: for the offset the thickness, scale and SLD of the film; for the broadening the
    roughness."""
    names = {c.scale_name for c in chans}
    out: set[int] = set()
    for i in params.free:
        n = params.names[i]
        m = _LAYER.match(n)
        tail = n.rsplit(".", 1)[-1]
        if what == "offset" and (n in names or (m and tail == "thickness")
                                 or tail in ("sld", "isld")):
            out.add(i)
        elif what == "broadening" and m and tail == "roughness":
            out.add(i)
    return out


def instrument_notes(params: ReflParams, chans: list[ReflChannel],
                     corr: Sequence[Sequence[float | None]]) -> tuple[list[str], set[int]]:
    """``(warnings, indices)`` for a free angle offset or sample broadening the data cannot
    tell apart from other free parameters: those whose fitted correlation with it (and so
    with each other) is at least :data:`CORRELATED` in size. The indices are reported as not
    determined, like any other direction the data do not fix (``calc.refl_errors``).

    What the checks on simulated data found (tests/test_refl_instrument_fit.py): a thin film
    without fringes measured over a short range cannot tell the offset, the thickness and the
    scale apart (correlations above 0.98), while a film with fringes over the whole range fixes
    all three (correlation of offset and thickness near -0.7). The broadening and the roughness
    both wash out fringes and are told apart only where the curve has them: without fringes
    the broadening is not determined at all, which ``calc.refl_errors`` already reports."""
    pos = {i: k for k, i in enumerate(params.free)}

    def r(i: int, j: int) -> float:
        k, m = pos[i], pos[j]
        v = corr[k][m] if k < len(corr) and m < len(corr[k]) else None
        return 0.0 if v is None or not math.isfinite(v) else float(v)

    idx: set[int] = set()
    notes: list[str] = []
    for what, names in (("offset", {c.offset_name for c in chans}),
                        ("broadening", {c.broadening_name for c in chans})):
        mates = _candidates(params, chans, what)
        for name in sorted(names):
            i = params.index.get(name)
            if i is None or i not in pos:
                continue
            group, todo = {i}, [i]
            while todo:  # everything tied to it through correlations of 0.99 or more
                a = todo.pop()
                for b in mates - group:
                    if abs(r(a, b)) >= CORRELATED:
                        group.add(b)
                        todo.append(b)
            if len(group) > 1:
                idx |= group
                notes.append(
                    f"the data cannot tell {name} apart from " + ", ".join(
                        params.names[j] for j in sorted(group - {i})) + " (they move together: "
                    "a change in one is made up by the others, no error reported for any of "
                    "them). Fix some of them, or measure over a wider range")
    return notes, idx
