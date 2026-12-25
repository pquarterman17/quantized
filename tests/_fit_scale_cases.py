"""Synthetic data for the fit-engine scale tests: one curve per registered model."""

from __future__ import annotations

import math
import warnings
from collections.abc import Callable, Iterator
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_models import FIT_MODELS

Arr = NDArray[np.float64]

#: Ordinary x axes, tried in turn until the model gives a finite, varying curve.
GRIDS = (
    np.linspace(0.5, 10.0, 40),
    np.linspace(-5.0, 5.0, 40),
    np.linspace(5.0, 300.0, 40),
    np.linspace(0.01, 0.99, 40),
)


def model_curve(name: str) -> tuple[Arr, Arr] | None:
    """``(x, y)`` of ``name`` near its catalogue parameters, ordinary in size;
    ``None`` when no grid gives a usable curve."""
    spec = FIT_MODELS[name]
    p0 = np.asarray(spec["p0"], dtype=float)
    for p in (1.2 * p0, np.where(p0 == 0, 0.3, 0.9 * p0)):
        p = np.clip(p, spec["lb"], spec["ub"])
        for x in GRIDS:
            try:
                with warnings.catch_warnings(), np.errstate(all="ignore"):
                    warnings.simplefilter("ignore")
                    y = np.asarray(spec["fcn"](x, p), dtype=float)
            except (ValueError, ArithmeticError):
                continue
            if y.shape == x.shape and np.all(np.isfinite(y)) and 0.01 < np.ptp(y) < 1e4:
                return x, y
    return None


def noisy(name: str, clean: Arr) -> Arr:
    """``clean`` with 2 % noise, the same on every call."""
    rng = np.random.default_rng(sum(ord(c) for c in name))
    return np.asarray(clean + 0.02 * np.ptp(clean) * rng.standard_normal(clean.size))


def ordinary_fits(name: str) -> Iterator[tuple[str, Arr, Arr, list[float]]]:
    """``(label, x, y, start)``: catalogue and automatic start, clean and 2 % noise."""
    curve = model_curve(name)
    if curve is None:
        return
    x, clean = curve
    for tag, y in (("clean", clean), ("noisy", noisy(name, clean))):
        yield f"{tag}/catalogue", x, y, [float(v) for v in FIT_MODELS[name]["p0"]]
        yield f"{tag}/automatic", x, y, auto_guess(name, x, y)


@dataclass(frozen=True)
class ScaledCase:
    """A model fitted at unit scale and in other units of x and y.

    ``units(sx, sy, p)`` gives the unit of each parameter when x and y are
    multiplied by ``sx`` and ``sy`` (:meth:`to_scale` has the two models where that
    is not a plain factor).
    """

    name: str
    truth: tuple[float, ...]
    start: tuple[float, ...]
    units: Callable[[float, float], list[float]]
    lo: float = 0.0
    hi: float = 10.0

    def data(self) -> tuple[Arr, Arr]:
        x = np.linspace(self.lo, self.hi, 50)
        y = np.asarray(FIT_MODELS[self.name]["fcn"](x, np.array(self.truth)), dtype=float)
        seed = sum(ord(c) for c in self.name)
        return x, y + 0.02 * np.ptp(y) * np.random.default_rng(seed).standard_normal(x.size)

    def to_scale(self, sx: float, sy: float, p: Arr) -> tuple[Arr, Arr]:
        """``p`` in the scaled units, and the Jacobian of that map (for errors)."""
        out, jac = np.array(p, dtype=float), np.eye(len(p))
        if self.name == "Power Law":  # A |x|^n: the unit of A depends on n itself
            unit = sy * sx ** -float(p[1])
            out[0], out[2] = p[0] * unit, p[2] * sy
            jac[0, 0], jac[2, 2], jac[0, 1] = unit, sy, -out[0] * math.log(sx)
        elif self.name == "Logarithmic":  # a ln|x| + b: a change of x unit shifts b
            out[:] = p[0] * sy, (p[1] - p[0] * math.log(sx)) * sy
            jac[:] = [[sy, 0], [-sy * math.log(sx), sy]]
        else:
            unit_v = np.array(self.units(sx, sy))
            out, jac = p * unit_v, np.diag(unit_v)
        return out, jac


SCALED = (
    ScaledCase("Linear", (2, 1), (1, 0), lambda a, b: [b / a, b]),
    ScaledCase("Cubic", (0.02, -0.3, 1, 2), (0.01, -0.1, 0.5, 1),
               lambda a, b: [b / a**3, b / a**2, b / a, b]),
    ScaledCase("Exponential Decay", (3, 2, 0.5), (2, 3, 0), lambda a, b: [b, a, b]),
    ScaledCase("Exponential Growth", (0.5, 4, 1), (0.3, 5, 0), lambda a, b: [b, a, b]),
    ScaledCase("Saturation Growth", (3, 2, 0.5), (2, 3, 0), lambda a, b: [b, a, b]),
    ScaledCase("Gaussian", (4, 5, 1.2), (3, 4.5, 1.5), lambda a, b: [b, a, a]),
    ScaledCase("Lorentzian", (4, 5, 1.2), (3, 4.5, 1.5), lambda a, b: [b, a, a]),
    ScaledCase("Pseudo-Voigt", (4, 5, 1.2, 0.4), (3, 4.5, 1.5, 0.5), lambda a, b: [b, a, a, 1]),
    ScaledCase("Power Law", (2, 1.5, 3), (1.5, 1.3, 2), lambda a, b: [], lo=0.5),
    ScaledCase("Logarithmic", (2, 1), (1, 0.5), lambda a, b: [], lo=0.5),
    ScaledCase("Logistic", (4, 1.5, 5, 0.5), (3, 1, 4.5, 0), lambda a, b: [b, 1 / a, a, b]),
    ScaledCase("Langmuir", (4, 2), (3, 1), lambda a, b: [b, a]),
    ScaledCase("Arrhenius", (4, 3), (3, 2), lambda a, b: [b, a], lo=0.5),
    ScaledCase("Square Root", (2, 1), (1, 0), lambda a, b: [b / a**0.5, b]),
)
SCALES = (1e-9, 1e-6, 1.0, 1e6, 1e9)
