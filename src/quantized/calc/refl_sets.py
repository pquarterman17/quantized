r"""Several samples fitted together: one set of layer rows, values that may differ.

Pure calc layer, used by :func:`quantized.calc.refl_graded.model_stack` and
:func:`quantized.calc.refl_fit.channel_model`. A joint fit of several samples
(say a film with and without a cap, grown in one run) shares most of its model.
The first sample, ``S1``, is the ordinary ``L{i}.{field}`` parameter set; each
further sample ``S2``..``S8`` may override single cells as ``S{k}.L{i}.{field}``.

Rules:

* every sample has the SAME layer rows (the layer count of ``S1``); only values
  differ, so a cell a sample does not give is a tied copy of ``L{i}.{field}``
  (it follows the first sample's value, including while that value is fitted);
* a given cell is an ordinary parameter: its own value, vary flag, bounds, and
  optionally a ``tie`` or an ``expr`` (``S2.L1.thickness`` = ``L1.thickness*1.1``);
* scale and background (and the angle offset and sample broadening) belong to a data set: every
  curve names its own (`channel.scale`, `channel.background`, ...; a data set's own may be written
  `S2.scale`), curves that name the same parameter share it;
* a graded layer's knots belong to ``S1`` only (the other samples reuse its
  shape, with their own thickness, roughness and msld);
* a data channel names its sample with ``stack`` (``None`` or ``S1`` = the first);
* each sample is validated as its own model, then the set as a whole.

A mixture of two stacks (``calc.refl_mixture``) cannot be combined with several
samples; both are refused rather than guessed at.
"""

from __future__ import annotations

import re
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_model import (
    LAYER_FIELDS,
    POLARISED,
    ReflParams,
    has_expr,
    knot_field,
    layer_field,
    validate_model,
)

__all__ = ["PRIMARY", "SetParams", "Sets", "sample_name", "split_sets"]

PRIMARY = "S1"
MAX_SAMPLES = 8
_CELL = re.compile(r"^S([0-9]+)\.(.+)$", re.ASCII)


def sample_name(stack: str | None) -> str:
    """The sample a channel's ``stack`` field names (``None`` = the first)."""
    return PRIMARY if stack in (None, "") else str(stack)


#: The values of a data set that a curve names itself (``S2.scale`` and so on are ordinary parameters
#: a channel's ``scale`` ... points at, not cells of the sample's layer rows).
_CURVE_VALUES = ("scale", "background", "theta_offset", "sample_broadening")


def _cell(name: str) -> tuple[str, str] | None:
    """``("S2", "L1.sld")`` for a per-sample layer parameter name, else None."""
    m = _CELL.match(name)
    if m and m.group(2) in _CURVE_VALUES:
        return None
    return (f"S{int(m.group(1))}", m.group(2)) if m else None


class SetParams:
    """One sample's view of the parameters: ``S{k}.<name>`` when given, else ``<name>``."""

    def __init__(self, params: ReflParams, sample: str) -> None:
        self._p = params
        self._prefix = f"{sample}."
        self.index = params.index

    def get(self, v: NDArray[np.float64], name: str, default: float) -> float:
        own = self._prefix + name
        return self._p.get(v, own if own in self._p.index else name, default)


class Sets:
    """The extra samples of a model: their ids and their per-cell parameters."""

    def __init__(self, cells: dict[str, list[dict[str, Any]]], ids: list[str]) -> None:
        self.cells = cells  # sample -> its parameter specs, under their S{k}. names
        self.ids = ids  # every sample a channel or a cell names, besides the first

    def validate(self, primary: list[dict[str, Any]], channels: list[dict[str, Any]], n: int,
                 graded: list[int]) -> None:
        """Validate each sample as its own model; ``n`` is the first sample's layer count."""
        for sid in self.ids:
            over = {c["name"][len(sid) + 1:]: {**c, "name": c["name"][len(sid) + 1:]}
                    for c in self.cells.get(sid, [])}
            polarised = any(c.get("spin") in POLARISED and sample_name(c.get("stack")) == sid
                            for c in channels)
            for name, spec in over.items():
                lf = layer_field(name)
                if lf is None or lf[1] not in LAYER_FIELDS:
                    if knot_field(name):
                        raise ValueError(f"{sid}.{name}: graded layers belong to the first "
                                         "sample; the others reuse their shape")
                    raise ValueError(f"{sid}.{name}: a sample takes layer fields only "
                                     "(S2.L1.thickness, ...); scale, background, angle offset and "
                                     "broadening are named per curve, not per sample")
                if lf[0] >= n:
                    raise ValueError(f"{sid}.{name}: the first sample has {n} layers and every "
                                     "sample has the same layer rows")
                free = spec.get("vary") and spec.get("tie") in (None, "") and not has_expr(spec)
                if lf[1] in ("msld", "mangle") and free and not polarised:
                    raise ValueError(f"{sid}.{name} cannot be fitted without a polarised (+/-) "
                                     f"channel in sample {sid}")
            merged = [over.pop(p["name"], p) if (layer_field(p["name"]) or knot_field(p["name"]))
                      else p for p in primary]
            try:
                validate_model(merged + list(over.values()), channels, graded=graded)
            except ValueError as exc:
                raise ValueError(f"sample {sid}: {exc}") from exc


def split_sets(
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], Sets | None]:
    """Take the per-sample cells out of the list and check what can be checked
    without the layer count (:meth:`Sets.validate` does the rest).

    Returns the first sample's parameters and the :class:`Sets`, or ``None``
    when the model has one sample. Raises ``ValueError`` naming the first problem."""
    cells: dict[str, list[dict[str, Any]]] = {}
    first: list[dict[str, Any]] = []
    for p in parameters:
        c = _cell(str(p["name"]))
        if c is None:
            first.append(p)
        elif c[0] == PRIMARY or not 2 <= int(c[0][1:]) <= MAX_SAMPLES:
            raise ValueError(f"{p['name']}: samples are S2 to S{MAX_SAMPLES}; the first sample's "
                             "parameters are written L1.thickness, not S1.L1.thickness")
        else:
            cells.setdefault(c[0], []).append(p)
    used: list[str] = []
    for i, ch in enumerate(channels):
        sid = sample_name(ch.get("stack"))
        if sid != PRIMARY and not re.fullmatch(rf"S[2-{MAX_SAMPLES}]", sid):
            raise ValueError(f"channel {i}: sample must be S2 to S{MAX_SAMPLES}, got {sid!r}")
        if sid != PRIMARY and sid not in used:
            used.append(sid)
    stray = sorted(set(cells) - set(used))
    if stray:
        raise ValueError(f"{stray[0]} has parameters but no data set is assigned to it")
    if not used:
        return first, None
    return first, Sets(cells, sorted(used))
