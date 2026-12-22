"""Fringe seeding of a superlattice's PERIOD (``calc/refl_repeat_seed``).

The fringes of the whole stack give its total thickness and the Bragg peaks give the period; the
seed scales the block's free thicknesses together to fit the total. It must help where the
evidence is there, and say so and change nothing where it is not.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from _refl_repeat_synth import block_model, noisy_curve
from quantized.calc.refl_fit import fit_reflectivity, model_curves
from quantized.calc.refl_strategy import fringe_seed_fit

PERIOD = [(50.0, 4e-6, 0.0, 2.0), (30.0, 1e-6, 0.0, 2.0)]
Q = np.linspace(0.008, 0.3, 500)


def _data(count: int = 20, noise: float = 0.01, res: float = 0.002, seed: int = 1
          ) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    ps, reps = block_model(PERIOD, count, free=True)
    truth = model_curves(ps, Q.tolist(), [None], repeats=reps, resolution=res)[0]
    r, dr = noisy_curve(truth, seed, noise)
    return ps, reps, [{"q": Q, "r": r, "dr": dr, "resolution": res}]


def _scaled(ps: list[dict[str, Any]], k: float) -> list[dict[str, Any]]:
    return [{**p, "value": p["value"] * k} if p["name"] in ("L1.thickness", "L2.thickness")
            else p for p in ps]


def _thick(res: dict[str, Any]) -> tuple[float, float]:
    v = {p["name"]: p["value"] for p in res["parameters"]}
    return v["L1.thickness"], v["L2.thickness"]


@pytest.mark.parametrize("k", [0.85, 1.15])
def test_the_period_seed_rescues_a_start_a_local_fit_cannot_leave(k: float) -> None:
    ps, reps, chan = _data()
    start = _scaled(ps, k)
    plain = fit_reflectivity(start, chan, repeats=reps)
    seeded = fringe_seed_fit(start, chan, repeats=reps)
    assert plain["chi2"] > 20 * seeded["chi2"]  # the local fit is stuck in a neighbouring minimum
    t1, t2 = _thick(seeded)
    assert t1 == pytest.approx(50.0, rel=0.01) and t2 == pytest.approx(30.0, rel=0.01)
    s = seeded["strategy"]
    assert s["seeded_from_fringes"] and s["seeded"] == "period"
    assert 1550 < s["fft_stack_thickness"] < 1650
    assert "period" in s["message"] and "20 times" in s["message"]


def test_noise_that_hides_the_total_fringes_leaves_the_values_and_says_so() -> None:
    ps, reps, chan = _data(noise=0.05, res=0.01)
    start = _scaled(ps, 1.15)
    plain = fit_reflectivity(start, chan, repeats=reps)
    out = fringe_seed_fit(start, chan, repeats=reps)
    assert not out["strategy"]["seeded_from_fringes"]
    assert "not read from the fringes" in out["strategy"]["message"]
    assert "your starting values" in out["strategy"]["message"]
    assert out["chi2"] == pytest.approx(plain["chi2"], rel=1e-9)


def test_a_wrong_repeat_count_is_not_seeded() -> None:
    ps, reps, chan = _data(count=20)
    wrong = [{**reps[0], "count": 13}]
    out = fringe_seed_fit(_scaled(ps, 1.15), chan, repeats=wrong)
    assert not out["strategy"]["seeded_from_fringes"]
    assert "repeat count" in out["strategy"]["message"] or "20 times" in out["strategy"][
        "message"] or "13 times" in out["strategy"]["message"]


def test_nothing_to_seed_is_said_plainly() -> None:
    ps, reps, chan = _data()
    fixed = [{**p, "vary": False} if p["name"].endswith("thickness") else p for p in ps]
    out = fringe_seed_fit(fixed, chan, repeats=reps)
    assert "no thickness in the repeat block is free" in out["strategy"]["message"]
    few = fringe_seed_fit(ps, chan, repeats=[{**reps[0], "count": 2}])
    assert "3 or more periods" in few["strategy"]["message"]
