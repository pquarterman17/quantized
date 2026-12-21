r"""A mixture of two stacks that do not interfere: R = (1 - f) R1 + f R2.

Pure calc layer, used by :func:`quantized.calc.refl_graded.model_stack` and
:func:`quantized.calc.refl_fit.channel_model`.

What it models. The beam lights up two kinds of area on the sample at once and
the two kinds do not interfere: the intensities add, the amplitudes do not.
Typical cases are a film that does not cover the whole substrate (the rest is
bare substrate), and magnetic domains with different magnetisation. Other
programs name the same thing differently: refl1d's ``MixedExperiment`` takes
a list of experiments and a ``ratio`` (relative areas); GenX lets a sample
carry several ``Stack`` objects with ``coherent=False``; BornAgain builds an
incoherent sum of "domains" (areas) with weights. Here the second stack covers
the fraction ``f`` of the beam footprint and the first stack the rest.

Wire format. The model stays a flat parameter list, so every fitting path
(plain fit, several starts, fringe seeding, global search) works unchanged:

* the first stack is the ordinary ``L{i}.{field}`` set;
* the second stack's layers are ``B.L{i}.{field}`` (same fields, its own
  layer count, same sign conventions);
* ``mix.fraction`` is ``f``, in [0, 1];
* a second-stack parameter may be tied to any parameter, so substrate SLD,
  roughness and so on can be shared: ``B.L2.sld`` with ``tie = "L3.sld"``.

Scale and background are shared and applied ONCE to the sum (both are linear,
so ``scale * (1 - f) R1 + scale * f R2 + bg`` equals ``(1 - f)`` of the first
stack's full curve plus ``f`` of the second's, each carrying scale and
background; the resolution smearing is applied to each stack's curve before
mixing, which is the same as smearing the sum). Graded layers belong to the
first stack only.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_model import (
    LAYER_FIELDS,
    ReflChannel,
    ReflParams,
    has_expr,
    layer_field,
    layer_stack,
    validate_model,
)
from quantized.calc.reflectivity import parratt_refl

__all__ = ["MIX_FRACTION", "Mixture", "split_mixture", "stack_labels"]

MIX_FRACTION = "mix.fraction"
_PREFIX = "B."


def _is_second(name: str) -> bool:
    return name.startswith(_PREFIX)


class _SecondView:
    """The second stack's parameters under their plain names (``L2.sld``)."""

    def __init__(self, params: ReflParams) -> None:
        self._p = params

    def get(self, v: NDArray[np.float64], name: str, default: float) -> float:
        return self._p.get(v, _PREFIX + name, default)


class Mixture:
    """The second stack and its share of the area."""

    def __init__(self, n_layers: int) -> None:
        self.n_layers = n_layers

    def fraction(self, params: ReflParams, v: NDArray[np.float64]) -> float:
        return params.get(v, MIX_FRACTION, 0.0)

    def second_rows(
        self, params: ReflParams, v: NDArray[np.float64], spin: int
    ) -> NDArray[np.float64]:
        return layer_stack(_SecondView(params), v, self.n_layers, spin)  # type: ignore[arg-type]

    def reflect(self, ch: ReflChannel, params: ReflParams, v: NDArray[np.float64],
                first_rows: NDArray[np.float64], m: NDArray[np.bool_]) -> NDArray[np.float64]:
        """The mixed curve of one channel on its masked points."""
        res: Any = ch.dq[m] if ch.dq is not None else ch.resolution
        scale = params.get(v, ch.scale_name, 1.0)
        bg = params.get(v, ch.background_name, 0.0)
        f = self.fraction(params, v)
        q = ch.q_all[m]
        r1 = parratt_refl(q, first_rows, scale=scale, background=bg, resolution=res)
        r2 = parratt_refl(q, self.second_rows(params, v, ch.spin), scale=scale, background=bg,
                          resolution=res)
        return np.asarray((1.0 - f) * r1 + f * r2, dtype=float)


def stack_labels(f: float) -> tuple[str, str]:
    """Legend names of the two stacks with their shares of the area."""
    return f"stack 1 · {100 * (1 - f):.1f} %", f"stack 2 · {100 * f:.1f} %"


def split_mixture(
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], Mixture | None]:
    """Take the mixture's parameters out of the list and check them.

    Returns the first stack's parameters (what the rest of the model sees)
    and the :class:`Mixture`, or ``None`` when the model has none. Raises
    ``ValueError`` naming the first problem."""
    second = [p for p in parameters if _is_second(str(p["name"]))]
    frac = [p for p in parameters if p["name"] == MIX_FRACTION]
    first = [p for p in parameters if not _is_second(str(p["name"])) and p["name"] != MIX_FRACTION]
    if not second and not frac:
        return first, None
    if not frac:
        raise ValueError(f"the second stack needs its share of the area ({MIX_FRACTION})")
    if not second:
        raise ValueError(f"{MIX_FRACTION} is given but there is no second stack (B.L0.sld, ...)")
    if any(c.get("stack") for c in channels) or any(
            re.match(r"^S[0-9]+\.", str(p["name"])) for p in parameters):
        raise ValueError("a mixture of two stacks cannot be combined with several samples")
    f = frac[0]
    value = float(f["value"])
    if not 0.0 <= value <= 1.0:
        raise ValueError(f"{MIX_FRACTION} must lie between 0 and 1")
    varies = bool(f.get("vary")) and f.get("tie") in (None, "") and not has_expr(f)
    if varies and not (f.get("min") is not None and f.get("max") is not None
                       and 0.0 <= float(f["min"]) and float(f["max"]) <= 1.0):
        raise ValueError(f"{MIX_FRACTION} needs bounds inside 0 to 1 to vary")
    plain = []
    for p in second:
        name = str(p["name"])[len(_PREFIX):]
        lf = layer_field(name)
        if lf is None or lf[1] not in LAYER_FIELDS:
            raise ValueError(
                f"{p['name']}: the second stack takes layer fields only (B.L1.thickness, ...); "
                "scale and background are shared")
        plain.append({**p, "name": name})
    try:
        n = validate_model(plain, channels)
    except ValueError as exc:
        raise ValueError(f"second stack: {exc}") from exc
    return first, Mixture(n)


def mixture_summary(
    params: ReflParams, v: NDArray[np.float64], stderr: Callable[[int], float | None]
) -> dict[str, Any]:
    """The fitted share of the second stack, for the fit result."""
    f = params.get(v, MIX_FRACTION, 0.0)
    first, second = stack_labels(f)
    return {"fraction": f, "stderr": stderr(params.index[MIX_FRACTION]),
            "stacks": [first, second]}
