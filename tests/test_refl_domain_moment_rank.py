"""The degeneracy notes of ``calc.refl_domain_moment`` against the numerical rank of the
Jacobian of the four cross sections, over 600 random models (400 with one magnetic layer, 200
with two) with the factor, the angles and the share at special and generic values and a random
set of them free. The numerical side is independent of the notes: central differences of
``model_curves``, columns dead when they vanish, rank from the singular values, the undetermined
set the dead columns plus the support of the null space."""

from __future__ import annotations

from typing import Any

import numpy as np

from _refl_moment_build import film
from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_domain_moment import moment_degeneracies
from quantized.calc.refl_fit import model_curves
from quantized.calc.refl_graded import model_stack
from quantized.calc.refl_model import ReflParams

Q = np.geomspace(0.01, 0.2, 50).tolist()
SPINS = ["+", "+-", "-+", "-"]
SCALE = {"L1.msld": 1.5e-6, "L2.msld": 1e-6}
LIMIT = {"mix.moment_scale": (-1.0, 1.0), "mix.moment_angle": (-90.0, 90.0),
         "mix.fraction": (0.0, 1.0)}


def _build(layers: int, values: dict[str, float]) -> list[dict[str, Any]]:
    first = film(layers)
    for p in first:
        if p["name"] in values:
            p["value"] = values[p["name"]]
    second = moment_domain(first)
    for p in second:
        if p["name"] in values:
            p["value"] = values[p["name"]]
    return first + second


def _columns(layers: int, values: dict[str, float], free: list[str]) -> np.ndarray:
    base = np.concatenate(model_curves(_build(layers, values), Q, SPINS))
    w = 1.0 / (0.03 * base + 1e-6)
    cols = []
    for name in free:
        scale = SCALE.get(name, 1.0)
        h = 1e-5 * scale if name.endswith("msld") else 1e-5
        x = values[name]
        lo, hi = LIMIT.get(name, (-np.inf, np.inf))
        if x + h > hi:
            pts = (x - h, x - 2 * h)
        elif x - h < lo:
            pts = (x + 2 * h, x + h)
        else:
            pts = (x + h, x - h)
        out = []
        for pt in pts:
            out.append(np.concatenate(model_curves(_build(layers, {**values, name: pt}), Q, SPINS)))
        cols.append(w * (out[0] - out[1]) / (pts[0] - pts[1]) * scale)
    return np.array(cols).T


def numeric_undetermined(layers: int, values: dict[str, float], free: list[str]) -> set[str]:
    j = _columns(layers, values, free)
    norm = np.linalg.norm(j, axis=0)
    alive = [k for k in range(len(free)) if norm[k] > 1e-6]
    dead = {free[k] for k in range(len(free)) if k not in alive}
    if not alive:
        return dead
    _, sv, vt = np.linalg.svd(j[:, alive] / norm[alive], full_matrices=False)
    rank = int((sv > 1e-6 * sv[0]).sum())
    support = {free[alive[k]] for row in vt[rank:] for k in range(len(alive)) if abs(row[k]) > 0.05}
    return dead | support


def predicted_undetermined(layers: int, values: dict[str, float], free: list[str]) -> set[str]:
    model = _build(layers, values)
    for p in model:
        n = p["name"]
        p.update(vary=n in free, min=LIMIT.get(n, (-1e3, 1e3))[0], max=LIMIT.get(n, (-1e3, 1e3))[1])
    stack = model_stack(model, [{"q": np.asarray(Q), "r": np.ones(len(Q)), "spin": "+-"}])
    params = ReflParams(model)
    v = params.full(params.x0())
    _, idx = moment_degeneracies(params, v, stack)
    out = {params.names[i] for i in idx}
    # the angles on the field line are reported by calc.refl_spin_model.field_line_angles
    first = [n for n in values if n.endswith(".mangle") and n.startswith("L")]
    for n in free:
        if n == "mix.moment_angle" and values[n] % 180.0 == 0.0:
            out.add(n)  # the whole second stack is its own mirror image
        if n in first and values[n] % 180.0 == 0.0 and all(
                values[o] % 180.0 == 0.0 for o in first if o != n):
            out.add(n)
    return out


SEED = 612


def test_the_notes_agree_with_the_rank_over_600_random_models() -> None:
    rng = np.random.default_rng(SEED)
    mismatches: list[str] = []
    for k in range(600):
        layers = 1 if k < 400 else 2
        a = float(rng.choice([0.0, 90.0, rng.uniform(15, 85)]))
        f = float(rng.choice([0.0, 1.0, -1.0, rng.uniform(-0.95, 0.95)]))
        th = float(rng.choice([0.0, 90.0, a, rng.uniform(15, 165)]))
        values = {**{p["name"]: p["value"] for p in film(layers)}, "L1.mangle": th,
                  "mix.moment_angle": a, "mix.moment_scale": f,
                  "mix.fraction": float(rng.uniform(0.1, 0.5))}
        if layers == 2:
            values["L2.mangle"] = float(rng.choice([0.0, th, rng.uniform(15, 165)]))
        pool = ["L1.msld", "L1.mangle", "mix.fraction", "mix.moment_scale", "mix.moment_angle"]
        if layers == 2:
            pool.append("L2.mangle")
        size = int(rng.integers(1, len(pool) + 1))
        free = sorted(rng.choice(pool, size=size, replace=False).tolist())
        numeric = numeric_undetermined(layers, values, free)
        predicted = predicted_undetermined(layers, values, free)
        if numeric != predicted:
            mismatches.append(f"{layers} layer(s) {values} free={free}: rank says "
                              f"{sorted(numeric)}, notes say {sorted(predicted)}")
    assert not mismatches, "\n".join(mismatches[:10]) + f"\n{len(mismatches)} mismatches"
