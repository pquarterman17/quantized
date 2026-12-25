"""The notes of ``calc.refl_domain_own`` against the numerical rank of the Jacobian of the four
cross sections, over random models of a second domain with its own magnetic profile: one and two
magnetic layers, second moments and angles at special and generic values, a random set free. The
numerical side knows nothing of the notes: central differences of ``model_curves``, dead columns
plus the support of the null space."""

from __future__ import annotations

import os
from typing import Any

import numpy as np

from _refl_moment_build import film
from quantized.calc.refl_domain import domain_ties
from quantized.calc.refl_domain_own import own_profile_notes
from quantized.calc.refl_fit import model_curves
from quantized.calc.refl_graded import model_stack
from quantized.calc.refl_model import ReflParams

Q = np.geomspace(0.01, 0.2, 60).tolist()
SPINS = ["+", "+-", "-+", "-"]


def build(layers: int, values: dict[str, float]) -> list[dict[str, Any]]:
    first = film(layers)
    for p in first:
        p["value"] = values.get(p["name"], p["value"])
    second = domain_ties(first, free=("msld", "mangle"))
    for p in second:
        p["value"] = values.get(p["name"], p["value"])
    return first + second


def scale_of(name: str) -> float:
    return 1e-6 if name.endswith("msld") else 1.0


def numeric(layers: int, values: dict[str, float], free: list[str]) -> set[str]:
    base = np.concatenate(model_curves(build(layers, values), Q, SPINS))
    w = 1.0 / (0.03 * base + 1e-6)
    cols = []
    for name in free:
        h = 1e-5 * scale_of(name)
        x = values[name]
        low = x if name == "mix.fraction" and x < h else x - h  # a share cannot go below 0
        hi = np.concatenate(model_curves(build(layers, {**values, name: x + h}), Q, SPINS))
        lo = np.concatenate(model_curves(build(layers, {**values, name: low}), Q, SPINS))
        cols.append(w * (hi - lo) / (x + h - low) * scale_of(name))
    j = np.array(cols).T
    norm = np.linalg.norm(j, axis=0)
    alive = [k for k in range(len(free)) if norm[k] > 1e-5]
    dead = {free[k] for k in range(len(free)) if k not in alive}
    if not alive:
        return dead
    _, sv, vt = np.linalg.svd(j[:, alive] / norm[alive], full_matrices=False)
    rank = int((sv > 1e-6 * sv[0]).sum())
    return dead | {free[alive[k]] for row in vt[rank:] for k in range(len(alive))
                   if abs(row[k]) > 0.02}


def predicted(layers: int, values: dict[str, float], free: list[str]) -> set[str]:
    model = build(layers, values)
    for p in model:
        n = p["name"]
        if p.get("tie"):
            continue
        lim = 1e-3 if n.endswith("msld") else 1e4
        p.update(vary=n in free, min=-lim, max=lim)
        if n == "mix.fraction":
            p.update(min=0.0, max=1.0)
    stack = model_stack(model, [{"q": np.asarray(Q), "r": np.ones(len(Q)), "spin": "+-"}])
    params = ReflParams(model)
    x = np.asarray([values[params.names[i]] for i in params.free])
    v = params.full(np.asarray((x - params.lo) / params.span))  # ``full`` reads 0..1 units
    _, idx = own_profile_notes(params, v, stack)
    return {params.names[i] for i in idx}


def draw(rng: np.random.Generator) -> tuple[int, dict[str, float], list[str]]:
    layers = int(rng.integers(1, 3))
    kind = str(rng.choice(["generic", "same", "mirror", "turned", "turned_back", "zero",
                           "second_zero"]))
    values = {p["name"]: float(p["value"]) for p in film(layers)}
    t = float(rng.choice([25.0, 70.0, -40.0]))
    a = float(rng.choice([60.0, 130.0, -100.0]))
    for i in range(1, layers + 1):
        m = values[f"L{i}.msld"]
        values[f"L{i}.mangle"] = t
        if kind == "generic":
            values[f"L{i}.mangle"] = t + 33.0 * (i - 1)
        bm, ba = m * float(rng.uniform(0.3, 0.8)), a + 40.0 * (i - 1)
        if kind == "same":
            bm, ba = m, values[f"L{i}.mangle"]
        elif kind == "mirror":
            bm, ba = m, -values[f"L{i}.mangle"]
        elif kind == "turned":
            bm, ba = m, a
        elif kind == "turned_back":
            bm, ba = -m, a
        elif kind == "second_zero" and i == 1:
            bm = 0.0
        values[f"B.L{i}.msld"], values[f"B.L{i}.mangle"] = bm, ba
    share = 0.0 if kind == "zero" else float(rng.uniform(0.15, 0.45))
    values["mix.fraction"] = share
    names = [f"{p}L{i}.{f}" for i in range(1, layers + 1) for p in ("", "B.")
             for f in ("msld", "mangle")] + ["mix.fraction"]
    if rng.random() < 0.35:
        free = names
    else:
        free = [n for n in names if rng.random() < 0.65] or ["mix.fraction"]
    return layers, values, free


def test_notes_match_the_rank_of_the_jacobian() -> None:
    rng = np.random.default_rng(int(os.environ.get("QZ_RANK_SEED", "5")))
    wrong = []
    deficient = 0
    for case in range(int(os.environ.get("QZ_RANK_CASES", "400"))):
        layers, values, free = draw(rng)
        want = numeric(layers, values, free)
        got = predicted(layers, values, free)
        deficient += bool(want)
        if want != got:
            wrong.append((case, layers, sorted(free), sorted(want), sorted(got),
                          {k: v for k, v in values.items() if "m" in k}))
    assert deficient > 50
    assert not wrong, f"{len(wrong)} mismatches, first: {wrong[:3]}"
