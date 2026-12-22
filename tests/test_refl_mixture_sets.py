"""A second stack of its own values together with several data sets.

Request shape (what the frontend will send once it lifts its refusal):

* ``B.L{i}.{field}`` is the second stack's value for every data set that gives none of its own;
* ``S{k}.B.L{i}.{field}`` is data set ``S{k}``'s own value of it, an ordinary parameter (fixed,
  free, tied to another data set's cell to group them, an expression);
* ``mix.fraction``, ``mix.moment_scale``, ``mix.moment_angle`` and their ``S{k}.`` cells are the
  share and the second domain's moment and angle, as before.

Proof: over 120 random models of 2-4 data sets, every data set's curves (all four cross sections
and the unpolarised one) equal the single-data-set request typed out by hand with that data
set's resolved values, to 1e-12; ties between the cells of two data sets group them; the
refusals that remain are plain sentences.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity

Q = np.linspace(0.01, 0.2, 30)
SPINS: list[str | None] = ["+", "+-", "-+", "-", None]
FIELDS = ("thickness", "sld", "roughness", "msld", "mangle")


def _chan(spin: str | None, stack: str | None) -> dict[str, Any]:
    return {"q": Q.tolist(), "r": np.ones(Q.size).tolist(), "dr": np.ones(Q.size).tolist(),
            "spin": spin, "stack": stack, "resolution": 0.02, "label": f"{stack or 'S1'} {spin}"}


def _channels(n_sets: int) -> list[dict[str, Any]]:
    return [_chan(s, None if k == 1 else f"S{k}") for k in range(1, n_sets + 1) for s in SPINS]


def _stack(rng: np.random.Generator, n_film: int) -> dict[str, float]:
    out: dict[str, float] = {"L0.sld": 0.0}
    for i in range(1, n_film + 1):
        out[f"L{i}.thickness"] = float(rng.uniform(40, 400))
        out[f"L{i}.sld"] = float(rng.uniform(1e-6, 6e-6))
        out[f"L{i}.roughness"] = float(rng.uniform(1, 8))
        out[f"L{i}.msld"] = float(rng.uniform(0.3e-6, 3e-6) * rng.choice([-1, 1]))
        out[f"L{i}.mangle"] = float(rng.uniform(-180, 180))
    out[f"L{n_film + 1}.sld"] = 2.07e-6
    out[f"L{n_film + 1}.roughness"] = 3.0
    return out


def _spec(d: dict[str, float]) -> list[dict[str, Any]]:
    return [{"name": n, "value": v} for n, v in d.items()]


def _random(rng: np.random.Generator, n_sets: int) -> tuple[
        list[dict[str, Any]], list[tuple[dict[str, float], dict[str, float], dict[str, float]]]]:
    """The joint request and, per data set, its resolved (first stack, second stack, mix)."""
    n_film = int(rng.integers(1, 3))
    first, second = _stack(rng, n_film), _stack(rng, n_film + int(rng.integers(0, 2)))
    mix = {"mix.fraction": float(rng.uniform(0.1, 0.8)),
           "mix.moment_scale": 0.0, "mix.moment_angle": 0.0}
    params = _spec(first) + [{"name": "B." + n, "value": v} for n, v in second.items()]
    params.append({"name": "mix.fraction", "value": mix["mix.fraction"]})
    resolved = [(dict(first), dict(second), {"mix.fraction": mix["mix.fraction"]})]
    for k in range(2, n_sets + 1):
        f, b, m = dict(first), dict(second), {"mix.fraction": mix["mix.fraction"]}
        for n in list(first):
            if n.split(".")[1] in FIELDS and rng.random() < 0.25:
                f[n] = first[n] * float(rng.uniform(0.7, 1.3))
                params.append({"name": f"S{k}.{n}", "value": f[n]})
        for n in list(second):
            if n.split(".")[1] in FIELDS and rng.random() < 0.35:
                b[n] = second[n] * float(rng.uniform(0.6, 1.4)) if "mangle" not in n else float(
                    rng.uniform(-180, 180))
                params.append({"name": f"S{k}.B.{n}", "value": b[n]})
        if rng.random() < 0.6:
            m["mix.fraction"] = float(rng.uniform(0.05, 0.9))
            params.append({"name": f"S{k}.mix.fraction", "value": m["mix.fraction"]})
        resolved.append((f, b, m))
    return params, resolved


def _single(first: dict[str, float], second: dict[str, float], mix: dict[str, float]
            ) -> np.ndarray:
    typed = _spec(first) + [{"name": "B." + n, "value": v} for n, v in second.items()]
    typed.append({"name": "mix.fraction", "value": mix["mix.fraction"]})
    out = evaluate_reflectivity(typed, [_chan(s, None) for s in SPINS])
    return np.array([c["model"] for c in out["curves"]])


def test_every_data_set_equals_its_hand_written_single_set_request() -> None:
    rng = np.random.default_rng(20261224)
    for _ in range(120):
        n_sets = int(rng.integers(2, 5))
        params, resolved = _random(rng, n_sets)
        out = evaluate_reflectivity(params, _channels(n_sets))
        got = np.array([c["model"] for c in out["curves"]]).reshape(n_sets, len(SPINS), Q.size)
        for k, (f, b, m) in enumerate(resolved):
            np.testing.assert_allclose(got[k], _single(f, b, m), rtol=1e-12, atol=0)


def test_a_tie_between_two_data_sets_cells_groups_them() -> None:
    rng = np.random.default_rng(5)
    params, _ = _random(rng, 3)
    params = [p for p in params if not p["name"].startswith(("S2.B.", "S3.B."))]
    params += [{"name": "S2.B.L1.thickness", "value": 77.0},
               {"name": "S3.B.L1.thickness", "value": 5.0, "tie": "S2.B.L1.thickness"}]
    out = evaluate_reflectivity(params, _channels(3))
    got = np.array([c["model"] for c in out["curves"]]).reshape(3, len(SPINS), Q.size)
    typed = [p for p in params if p["name"] != "S3.B.L1.thickness"]
    typed.append({"name": "S3.B.L1.thickness", "value": 77.0})
    same = np.array([c["model"] for c in evaluate_reflectivity(typed, _channels(3))["curves"]])
    np.testing.assert_allclose(got.reshape(same.shape), same, rtol=1e-12)


def _fit_model(rng: np.random.Generator) -> list[dict[str, Any]]:
    params, _ = _random(rng, 2)
    return params


def test_cells_of_the_second_stack_are_fitted_like_any_other_value() -> None:
    rng = np.random.default_rng(9)
    params = _fit_model(rng)
    params = [p for p in params if not p["name"].startswith("S2.B.")]
    params.append({"name": "S2.B.L1.thickness", "value": 150.0, "vary": True, "min": 100.0,
                   "max": 200.0})
    truth = [{**p, "value": 170.0} if p["name"] == "S2.B.L1.thickness" else dict(p)
             for p in params]
    curves = evaluate_reflectivity(truth, _channels(2))["curves"]
    data = [{**_chan(c["spin"], None if c["set"] == "S1" else c["set"]), "r": c["model"],
             "dr": [0.03 * x + 1e-12 for x in c["model"]]} for c in curves]
    out = fit_reflectivity(params, data, max_nfev=80)
    row = next(p for p in out["parameters"] if p["name"] == "S2.B.L1.thickness")
    assert row["vary"] and row["value"] == pytest.approx(170.0, abs=0.5)


@pytest.mark.parametrize(("name", "text"), [
    ("S2.B.L9.sld", "the second stack has"),
    ("S2.B.scale", "layer fields of the second stack only"),
    ("S5.B.L1.sld", "no data set is assigned"),
    ("S1.B.L1.sld", "S2 to S8"),
])
def test_what_cannot_be_is_refused_in_a_sentence(name: str, text: str) -> None:
    rng = np.random.default_rng(3)
    params, _ = _random(rng, 2)
    with pytest.raises(ValueError, match=text):
        evaluate_reflectivity([*params, {"name": name, "value": 1.0}], _channels(2))


def test_a_data_sets_second_stack_without_any_second_stack_is_refused() -> None:
    first = _spec(_stack(np.random.default_rng(1), 1))
    with pytest.raises(ValueError, match="no second stack"):
        evaluate_reflectivity(first + [{"name": "S2.B.L1.sld", "value": 1e-6}], _channels(2))


def test_the_second_stack_of_a_data_set_has_its_dead_layers() -> None:
    """A dead layer of the second stack of one data set only (``S2.B.L1.dead_above``)."""
    rng = np.random.default_rng(2)
    params, _ = _random(rng, 2)
    plain = evaluate_reflectivity(params, _channels(2))["curves"]
    dead = evaluate_reflectivity(
        [*params, {"name": "S2.B.L1.dead_above", "value": 20.0}], _channels(2))["curves"]
    # Data set 1 reads no dead layer, but every data set has the same rows: its layer is a row of
    # no thickness, which differs from none by the composition of two interfaces (1e-5 here)
    for a, b in zip(plain[:5], dead[:5], strict=True):
        np.testing.assert_allclose(a["model"], b["model"], rtol=1e-3)
    assert not np.allclose(plain[6]["model"], dead[6]["model"], rtol=1e-6)


GOLDEN = Path(__file__).parent / "golden" / "refl_mixture_sets_refl1d.json"


def _golden_request() -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    """The four-field, two-domain case as one request: nuclear values and the first stack's dead
    layers shared; the second stack's film B thickness its own and shared; each field's share,
    its first domain's moments and the second domain's angles separate (the two angles of a
    field tied together); the second domain's film-A moment grouped (fields 3 and 4 tied to the
    cell of field 3)."""
    doc = json.loads(GOLDEN.read_text(encoding="utf-8"))
    sets = doc["sets"]

    def layer_params(prefix: str, lay: dict[str, list[float]], fields: tuple[str, ...]
                     ) -> list[dict[str, Any]]:
        out = []
        for i in range(len(lay["thickness"])):
            for f in fields:
                if f == "thickness" and i in (0, len(lay["thickness"]) - 1):
                    continue
                if f == "roughness" and i == 0:
                    continue
                out.append({"name": f"{prefix}L{i}.{f}", "value": lay[f][i]})
        return out

    first = sets[0]["first"]
    params = layer_params("", first, ("thickness", "sld", "roughness"))
    params += [{"name": "L1.dead_above", "value": first["dead_above"][1]},
               {"name": "L1.dead_below", "value": first["dead_below"][1]}]
    second = sets[0]["second"]
    params += layer_params("B.", second, ("thickness", "sld", "roughness"))
    for k, s in enumerate(sets, start=1):
        pre = "" if k == 1 else f"S{k}."
        for i in (1, 2):
            params.append({"name": f"{pre}L{i}.msld", "value": s["first"]["msld"][i]})
            params.append({"name": f"{pre}L{i}.mangle", "value": 0.0})
        a = {"name": f"{pre}B.L1.mangle", "value": s["second"]["mangle"][1]}
        params += [a, {"name": f"{pre}B.L2.mangle", "value": s["second"]["mangle"][2],
                       "tie": a["name"]}]
        if k <= 3:
            params.append({"name": f"{pre}B.L1.msld", "value": s["second"]["msld"][1]})
        else:
            params.append({"name": f"{pre}B.L1.msld", "value": 0.0, "tie": "S3.B.L1.msld"})
        params.append({"name": f"{pre}B.L2.msld", "value": s["second"]["msld"][2]})
        params.append({"name": f"{pre}mix.fraction", "value": s["share"]})
    # fields 1 and 2 read the cell of the first stack; give the second stack's group on them
    params = [p for p in params if p["name"] not in ("S2.B.L1.msld",)]
    q = doc["q"]
    chans = [{"q": q, "r": [1.0] * len(q), "dr": [1.0] * len(q), "spin": s,
              "stack": None if k == 1 else f"S{k}"}
             for k in range(1, 5) for s in ("+", "+-", "-+", "-")]
    return params, chans, doc


def test_four_fields_two_domains_equal_refl1d() -> None:
    params, chans, doc = _golden_request()
    out = evaluate_reflectivity(params, chans)
    got = np.array([c["model"] for c in out["curves"]]).reshape(4, 4, -1)
    for k, s in enumerate(doc["sets"]):
        np.testing.assert_allclose(got[k], np.asarray(s["refl1d"]), rtol=1e-7, atol=2e-9)


def test_four_fields_two_domains_are_recovered_from_noisy_data() -> None:
    """Known truth: noisy data (5 % error bars) made from the model above, fitted from a start
    off the truth in the shares, the second domain's angles and the grouped moment."""
    params, chans, doc = _golden_request()
    truth = evaluate_reflectivity(params, chans)["curves"]
    rng = np.random.default_rng(31)
    data = []
    for ch, c in zip(chans, truth, strict=True):
        r = np.asarray(c["model"])
        sd = 0.05 * r + 1e-9
        data.append({**ch, "r": (r + rng.normal(0.0, sd)).tolist(), "dr": sd.tolist(),
                     "label": f"{c['set']} {c['spin']}"})
    free = {"S2.mix.fraction": (0.0, 0.9), "S3.mix.fraction": (0.0, 0.9),
            "S4.mix.fraction": (0.0, 0.9), "mix.fraction": (0.0, 0.9),
            "S3.B.L1.msld": (0.0, 4e-6), "S3.B.L1.mangle": (0.0, 120.0)}
    start = {"S2.mix.fraction": 0.3, "S3.mix.fraction": 0.2, "S4.mix.fraction": 0.5,
             "mix.fraction": 0.2, "S3.B.L1.msld": 1.3e-6, "S3.B.L1.mangle": 70.0}
    fit_params = [{**p, "value": start.get(p["name"], p["value"]),
                   **({"vary": True, "min": free[p["name"]][0], "max": free[p["name"]][1]}
                      if p["name"] in free else {})} for p in params]
    out = fit_reflectivity(fit_params, data, max_nfev=200)
    truth_v = {p["name"]: p["value"] for p in params}
    rows = {p["name"]: p for p in out["parameters"]}
    for name in free:
        err = rows[name]["stderr"]
        assert err is not None, name
        assert abs(rows[name]["value"] - truth_v[name]) < 4.0 * err, name
    assert out["reduced_chi2"] < 1.6


def test_dream_and_the_profiles_follow_each_data_sets_second_stack() -> None:
    pytest.importorskip("bumps")
    from quantized.calc.refl_dream import sample_reflectivity

    params, chans, _doc = _golden_request()
    truth = evaluate_reflectivity(params, chans)
    assert {p["set"] for p in truth["magnetic_profiles"]} == {"S1", "S2", "S3", "S4"}
    stacks = {(p["set"], p["stack"]) for p in truth["magnetic_profiles"]}
    assert ("S4", "stack 2 · 45.0 %") in stacks
    data = [{**ch, "r": c["model"], "dr": [0.05 * x + 1e-9 for x in c["model"]],
             "label": f"{c['set']} {c['spin']}"} for ch, c in zip(chans, truth["curves"],
                                                                 strict=True)]
    free = [{**p, "vary": True, "min": 0.0, "max": 0.9, "value": 0.4}
            if p["name"] == "S4.mix.fraction" else p for p in params]
    out = sample_reflectivity(free, data, samples=900, burn=20, pop=4, band_draws=12, seed=2)
    row = next(p for p in out["parameters"] if p["name"] == "S4.mix.fraction")
    lo, hi = row["interval95"]
    assert lo < 0.45 < hi
    assert {b["set"] for b in out["magnetic_bands"]} == {"S1", "S2", "S3", "S4"}
