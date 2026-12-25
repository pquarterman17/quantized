"""A second domain with its own magnetic profile (structure tied, ``msld`` and ``mangle`` per
layer the second stack's own): a fit from the workspace's start values recovers simulated data,
the fit gives no error bar to what the data cannot fix, and the exact gradients cover the rows."""

from __future__ import annotations

import os
from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_domain import domain_ties
from quantized.calc.refl_dream import sample_reflectivity
from quantized.calc.refl_fit import fit_reflectivity, model_curves
from quantized.calc.refl_layercheck import check_part

Q = np.geomspace(0.008, 0.16, 90)
SPINS = ["+", "+-", "-+", "-"]
TRUTH = {"L1.msld": 2.0e-6, "L2.msld": 1.2e-6, "B.L1.msld": 1.4e-6, "B.L2.msld": 0.7e-6,
         "B.L1.mangle": 65.0, "B.L2.mangle": 120.0, "mix.fraction": 0.32}


def model(values: dict[str, float], free: tuple[str, ...]) -> list[dict[str, Any]]:
    """Two magnetic layers; first domain along the field; ``values`` override the start."""
    first: list[dict[str, Any]] = [{"name": "L0.sld", "value": 0.0}]
    for i, (d, sld, m) in enumerate(((220.0, 4.0e-6, 2.0e-6), (130.0, 6.0e-6, 1.2e-6)), 1):
        first += [{"name": f"L{i}.thickness", "value": d}, {"name": f"L{i}.sld", "value": sld},
                  {"name": f"L{i}.roughness", "value": 5.0},
                  {"name": f"L{i}.msld", "value": values.get(f"L{i}.msld", m)}]
    first += [{"name": "L3.sld", "value": 2.07e-6}, {"name": "L3.roughness", "value": 3.0}]
    second = domain_ties(first, free=("msld", "mangle"))
    second += [{"name": f"B.L{i}.mangle", "value": 0.0} for i in (1, 2)]
    out = first + second
    for p in out:
        n = p["name"]
        p["value"] = values.get(n, p["value"])
        if n in free:
            lim = {"msld": (0.0, 4e-6), "mangle": (0.0, 180.0), "fraction": (0.0, 0.5)}
            lo, hi = lim[n.split(".")[-1]]
            p.update(vary=True, min=lo, max=hi)
    return out


def channels(values: dict[str, float], seed: int) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    out = []
    for spin, r in zip(SPINS, model_curves(model(values, ()), Q.tolist(), SPINS), strict=True):
        dr = 0.04 * r + 2e-7
        out.append({"q": Q.tolist(), "r": (r + dr * rng.standard_normal(len(Q))).tolist(),
                    "dr": dr.tolist(), "spin": spin})
    return out


FREE = tuple(TRUTH)
# The workspace's start values: the first domain as typed (here 10 % off), the second domain a
# scaled copy of it (factor 0.9) across the field, share 0.25.
START = {"L1.msld": 2.2e-6, "L2.msld": 1.08e-6, "B.L1.msld": 0.9 * 2.2e-6,
         "B.L2.msld": 0.9 * 1.08e-6, "B.L1.mangle": 90.0, "B.L2.mangle": 90.0,
         "mix.fraction": 0.25}


def test_a_fit_from_the_start_values_recovers_the_truth_within_its_errors() -> None:
    seeds = int(os.environ.get("QZ_OWN_SEEDS", "8"))
    pulls: dict[str, list[float]] = {n: [] for n in TRUTH}
    for seed in range(seeds):
        fit = fit_reflectivity(model(START, FREE), channels(TRUTH, seed))
        assert 0.8 < fit["reduced_chi2"] < 1.25, (seed, fit["reduced_chi2"], fit["warnings"])
        by = {p["name"]: p for p in fit["parameters"]}
        for n, true in TRUTH.items():
            assert by[n]["stderr"], (seed, n, fit["warnings"])
            pulls[n].append((by[n]["value"] - true) / by[n]["stderr"])
    for n, z in pulls.items():
        print(n, round(float(np.mean(z)), 2), round(float(np.std(z)), 2), np.abs(z).max())
        assert np.abs(z).max() < 4.0, (n, z)
        assert abs(np.mean(z)) < 1.0, (n, z)
        assert 0.4 < np.std(z) < 1.7, (n, z)


def test_no_error_bar_for_what_the_data_cannot_fix() -> None:
    # Same size of moment in every layer of both domains, one rigid turn apart.
    values = {"L1.msld": 2e-6, "L2.msld": 1.2e-6, "B.L1.msld": 2e-6, "B.L2.msld": 1.2e-6,
              "B.L1.mangle": 60.0, "B.L2.mangle": 60.0, "mix.fraction": 0.3}

    def turned(free: tuple[str, ...]) -> list[dict[str, Any]]:
        angles = [{"name": f"L{i}.mangle", "value": 20.0} for i in (1, 2)]
        for p in angles:
            if p["name"] in free:
                p.update(vary=True, min=0.0, max=180.0)
        return model(values, free) + angles

    free = ("B.L1.mangle", "B.L2.mangle", "mix.fraction", "L1.mangle", "L2.mangle")
    data = []
    for spin, r in zip(SPINS, model_curves(turned(()), Q.tolist(), SPINS), strict=True):
        data.append({"q": Q.tolist(), "r": r.tolist(), "dr": (0.04 * r + 2e-7).tolist(),
                     "spin": spin})
    fit = fit_reflectivity(turned(free), data)
    by = {p["name"]: p for p in fit["parameters"]}
    for n in free:
        assert by[n]["stderr"] is None and by[n]["not_determined"], (n, by[n])
    assert any("every layer of both domains" in w for w in fit["warnings"]), fit["warnings"]


@pytest.mark.parametrize("values", [TRUTH, START])
def test_exact_gradients_cover_the_own_rows(values: dict[str, float]) -> None:
    fits = [fit_reflectivity(model(values, FREE), channels(TRUTH, 0), gradient=g)
            for g in (True, False)]
    assert fits[0]["gradient"]["method"] == "exact" and not fits[0]["gradient"].get("differenced")
    for a, b in zip(fits[0]["parameters"], fits[1]["parameters"], strict=True):
        assert a["value"] == pytest.approx(b["value"], rel=1e-4, abs=1e-9), a["name"]
        if a["stderr"] is not None:
            assert a["stderr"] == pytest.approx(b["stderr"], rel=2e-2), a["name"]


def test_dream_bands_and_the_second_domain_check_take_the_own_rows() -> None:
    fit = fit_reflectivity(model(START, FREE), channels(TRUTH, 1))
    values = {p["name"]: p["value"] for p in fit["parameters"]}
    params = [{**p, "value": values.get(p["name"], p["value"])} for p in model(START, FREE)]
    dream = sample_reflectivity(params, channels(TRUTH, 1), samples=2000, burn=50, seed=1)
    by = {p["name"]: p for p in dream["parameters"]}
    assert set(FREE) <= set(by)
    assert dream["sld_bands"]
    check = check_part(params, channels(TRUTH, 1), {"kind": "domain"})
    assert check["verdict"]["state"] == "supported", check["verdict"]
