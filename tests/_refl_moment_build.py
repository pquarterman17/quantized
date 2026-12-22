"""Random magnetic stacks and their second domain, written two ways, for tests of
``mix.moment_scale`` / ``mix.moment_angle`` (``calc.refl_mixture``)."""

from __future__ import annotations

from typing import Any

import numpy as np

from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_model import ReflParams

SPINS = ["+", "+-", "-+", "-"]


def random_first(rng: np.random.Generator, *, layers: int | None = None, expr: bool = True
                 ) -> list[dict[str, Any]]:
    """A random first stack: 1 to 3 film layers, some magnetic (random sign), some angles
    absent, an expression or a tie on a magnetic SLD now and then."""
    n_film = layers or int(rng.integers(1, 4))
    out: list[dict[str, Any]] = [{"name": "L0.sld", "value": 0.0}]
    mags = [i for i in range(1, n_film + 1) if rng.random() < 0.7] or [1]
    for i in range(1, n_film + 1):
        out += [{"name": f"L{i}.thickness", "value": float(rng.uniform(40, 400))},
                {"name": f"L{i}.sld", "value": float(rng.uniform(1e-6, 6e-6))},
                {"name": f"L{i}.roughness", "value": float(rng.uniform(1, 8))}]
        if rng.random() < 0.3:
            out.append({"name": f"L{i}.isld", "value": float(rng.uniform(0, 3e-7))})
        if i in mags:
            m = float(rng.uniform(0.3e-6, 3e-6) * rng.choice([-1, 1]))
            spec: dict[str, Any] = {"name": f"L{i}.msld", "value": m}
            if expr and i > mags[0] and rng.random() < 0.3:
                spec = {"name": f"L{i}.msld", "value": 0.0, "expr": f"-0.5*L{mags[0]}.msld"}
            out.append(spec)
            if rng.random() < 0.6:
                out.append({"name": f"L{i}.mangle", "value": float(rng.uniform(-180, 180))})
    out += [{"name": f"L{n_film + 1}.sld", "value": 2.07e-6},
            {"name": f"L{n_film + 1}.roughness", "value": 3.0}]
    return out


def resolved(first: list[dict[str, Any]]) -> dict[str, float]:
    p = ReflParams(first)
    v = p.full(np.zeros(0))
    return {n: float(v[i]) for n, i in p.index.items()}


def engine_model(first: list[dict[str, Any]], share: float, f: float, a: float
                 ) -> list[dict[str, Any]]:
    """The domain through ``mix.moment_*`` (``moment_domain``)."""
    second = moment_domain(first, share=share, scale=f, angle=a)
    for p in second:
        if p["name"] == "mix.moment_angle":
            p.update(value=a, vary=False)
        elif p["name"] == "mix.moment_scale":
            p.update(value=f, vary=False)
        elif p["name"] == "mix.fraction":
            p.update(value=share, vary=False)
    return first + second


def hand_model(first: list[dict[str, Any]], share: float, f: float, a: float
               ) -> list[dict[str, Any]]:
    """The same model typed out: ``B.L{i}.msld = f * L{i}.msld``, ``B.L{i}.mangle = a``."""
    val = resolved(first)
    second: list[dict[str, Any]] = []
    for p in first:
        name = str(p["name"])
        field = name.split(".")[1]
        if field == "mangle":
            continue
        if field == "msld":
            second.append({"name": "B." + name, "value": f * val[name]})
            second.append({"name": "B." + name.replace("msld", "mangle"), "value": a})
        else:
            second.append({"name": "B." + name, "value": val[name]})
    second.append({"name": "mix.fraction", "value": share})
    return first + second


def film(layers: int, *, equal_angles: bool = False) -> list[dict[str, Any]]:
    """A fixed film of ``layers`` magnetic layers (thickness, SLD, msld, angle each)."""
    out: list[dict[str, Any]] = [{"name": "L0.sld", "value": 0.0}]
    for i in range(1, layers + 1):
        out += [{"name": f"L{i}.thickness", "value": 150.0 + 60 * i},
                {"name": f"L{i}.sld", "value": (3.5 + 0.6 * i) * 1e-6},
                {"name": f"L{i}.roughness", "value": 4.0},
                {"name": f"L{i}.msld", "value": (1.5 - 0.7 * (i - 1)) * 1e-6},
                {"name": f"L{i}.mangle", "value": 25.0 + (0 if equal_angles else 30.0 * (i - 1))}]
    out += [{"name": f"L{layers + 1}.sld", "value": 2.07e-6},
            {"name": f"L{layers + 1}.roughness", "value": 3.0}]
    return out
