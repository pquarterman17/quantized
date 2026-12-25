"""Where DREAM's chains start with a free magnetic angle (``calc.refl_dream_start``, BUG-048),
and the ``misfit`` a run reports when even its best draw is far from the data.

The start rule is tested on constructed residuals, with no sampler and so no luck. The
end-to-end cases use a problem small enough that the outcome is the same for every seed tried
(seeds 0 to 29, 2026-12-25); the run without the rule stayed at 0 for 27 of those 30.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc import refl_dream, refl_dream_start
from quantized.calc.refl_dream import plan_sampling, sample_reflectivity
from quantized.calc.refl_dream_check import misfit
from quantized.calc.refl_dream_model import Posterior
from quantized.calc.refl_dream_start import screening_cost, seed_orientations
from quantized.calc.refl_fit import fit_reflectivity, model_curves
from quantized.calc.refl_model import ReflParams
from quantized.calc.report_emit import from_refl_fit
from test_refl_flip_domains import XS, _first

pytest.importorskip("bumps")


def _model(angle: float, start: float | None = None,
           bounds: tuple[float, float] = (-180.0, 180.0)) -> list[dict[str, Any]]:
    """The layer at ``angle``; its angle free from ``start`` when one is given."""
    p = _first(False)
    next(x for x in p if x["name"] == "L1.mangle").update(
        value=angle if start is None else start, vary=start is not None,
        min=bounds[0], max=bounds[1])
    return p


def _data(angle: float, frac: float = 0.03) -> list[dict[str, Any]]:
    rng = np.random.default_rng(3)
    q = np.geomspace(0.012, 0.1, 20)
    out = []
    for c, r in zip(XS, model_curves(_model(angle), q.tolist(), list(XS.values())), strict=True):
        dr = frac * r + 1e-6
        out.append({"q": q.tolist(), "r": (r + rng.normal(0, 1, q.size) * dr).tolist(),
                    "dr": dr.tolist(), "spin": XS[c], "label": c})
    return out


# ── the start rule, on constructed residuals ────────────────────────────────

def _params(*angles: str, bounds: tuple[float, float] = (-180.0, 180.0),
            msld_min: float | None = None, held: tuple[str, float] | None = None) -> ReflParams:
    spec: list[dict[str, Any]] = [
        {"name": n, "value": 0.0, "vary": True, "min": bounds[0], "max": bounds[1]} for n in angles
    ]
    if msld_min is not None:
        spec.append({"name": "L1.msld", "value": 1e-6, "vary": True, "min": msld_min,
                     "max": 2e-6})
    if held is not None:
        spec.append({"name": held[0], "value": held[1], "vary": False})
    return ReflParams(spec)


def _toward(params: ReflParams, truth: dict[str, float], strength: float = 100.0):
    """Residuals smallest (zero) where every angle is at ``truth``."""
    columns = [(k, params.names[i]) for k, i in enumerate(params.free)]

    def residuals(x: np.ndarray) -> np.ndarray:
        out = []
        for k, name in columns:
            if name in truth:
                a = np.radians(params.lo[k] + x[k] * params.span[k])
                t = np.radians(truth[name])
                out += [strength * (np.cos(a) - np.cos(t)), strength * (np.sin(a) - np.sin(t))]
            else:
                out.append(x[k] - 0.5)
        return np.asarray(out)

    return residuals


def _ball(params: ReflParams, n: int = 20, width: float = 0.05) -> tuple[np.ndarray, np.ndarray]:
    x0 = params.x0()
    pop = x0 + np.random.default_rng(0).uniform(-width, width, (n, x0.size))
    pop = np.clip(pop, 0.0, 1.0)
    pop[0] = x0
    return x0, pop


def _degrees(params: ReflParams, pop: np.ndarray, column: int = 0) -> np.ndarray:
    return np.asarray(params.lo[column] + pop[:, column] * params.span[column])


def _seed(params: ReflParams, truth: dict[str, float], **ball: Any) -> np.ndarray:
    x0, pop = _ball(params, **ball)
    return seed_orientations(params, x0, pop, _toward(params, truth), lambda x: None)


def test_no_free_angle_returns_the_population_it_was_given() -> None:
    params = _params(msld_min=0.0, held=("L1.mangle", 30.0))
    x0, pop = _ball(params)

    def never(x: np.ndarray) -> np.ndarray:
        raise AssertionError("the model was evaluated")

    assert seed_orientations(params, x0, pop, never, never) is pop
    assert screening_cost(params) == 0


def test_the_fit_in_the_right_orientation_keeps_its_ball() -> None:
    params = _params("L1.mangle")
    x0, pop = _ball(params)
    assert seed_orientations(params, x0, pop, _toward(params, {"L1.mangle": 0.0}),
                             lambda x: None) is pop


def test_an_antiparallel_truth_gets_every_chain_on_one_side_of_the_cut() -> None:
    params = _params("L1.mangle")
    angles = _degrees(params, _seed(params, {"L1.mangle": 180.0}))
    assert angles.min() > 175.0 and angles.max() <= 180.0


@pytest.mark.parametrize("truth", [30.0, 150.0])
def test_a_truth_the_sign_cannot_tell_is_never_split_into_its_twins(truth: float) -> None:
    params = _params("L1.mangle")
    angles = _degrees(params, _seed(params, {"L1.mangle": truth}))
    np.testing.assert_allclose(angles, truth, atol=2.0)


def test_a_held_tilted_angle_makes_the_mirror_a_different_solution() -> None:
    params = _params("L1.mangle", held=("L2.mangle", 90.0))
    angles = _degrees(params, _seed(params, {"L1.mangle": -120.0}))
    np.testing.assert_allclose(angles, -120.0, atol=2.0)


def test_two_orientations_that_fit_equally_share_the_chains() -> None:
    """With a held tilted angle the data here are even: +a and -a are both exact."""
    params = _params("L1.mangle", held=("L2.mangle", 90.0))
    x0, pop = _ball(params)

    def residuals(x: np.ndarray) -> np.ndarray:
        a = np.radians(params.lo[0] + x[0] * params.span[0])
        return np.asarray([100.0 * (np.cos(a) - np.cos(np.radians(70.0)))])

    angles = _degrees(params, seed_orientations(params, x0, pop, residuals, lambda x: None))
    assert (np.abs(np.abs(angles) - 70.0) < 2.0).all()
    assert (angles > 0).sum() == (angles < 0).sum() == 10


def test_two_angles_keep_their_relative_orientation() -> None:
    params = _params("L1.mangle", "L2.mangle")
    pop = _seed(params, {"L1.mangle": 0.0, "L2.mangle": 180.0})
    np.testing.assert_allclose(_degrees(params, pop, 0), 0.0, atol=2.0)
    np.testing.assert_allclose(np.abs(_degrees(params, pop, 1)), 180.0, atol=2.0)


def test_bounds_of_0_to_360() -> None:
    params = _params("L1.mangle", bounds=(0.0, 360.0))
    angles = _degrees(params, _seed(params, {"L1.mangle": 180.0}))
    np.testing.assert_allclose(angles, 180.0, atol=2.0)


def test_a_moment_free_to_go_negative_gets_no_antiparallel_copy() -> None:
    """``(msld, a + 180)`` is ``(-msld, a)``: seeding it would make two modes of one answer."""
    def seeded(msld_min: float) -> np.ndarray:
        params = _params("L1.mangle", msld_min=msld_min)
        x0, pop = _ball(params)

        def residuals(x: np.ndarray) -> np.ndarray:
            a = np.radians(params.lo[0] + x[0] * params.span[0])
            # minima at 0 and 180 with a barrier between; 180 is the far better one
            return np.asarray([100.0 * np.sin(a), 10.0 * (np.cos(a) + 1.0),
                               x[1] - 0.5])

        out = seed_orientations(params, x0, pop, residuals, lambda x: None)
        return np.abs(_degrees(params, out))

    assert seeded(-2e-6).max() < 30.0
    assert seeded(0.0).min() > 170.0


def test_many_angles_try_a_bounded_number_of_orientations() -> None:
    sizes = [2, 4, 4, 4, 4]
    combos = refl_dream_start._combinations(sizes)
    assert len(combos) <= refl_dream_start.MAX_ORIENTATIONS
    assert all({c[j] for c in combos} == set(range(s)) for j, s in enumerate(sizes))


def test_the_planned_evaluations_allow_for_the_screen() -> None:
    model = _model(0.0, 0.0)
    plan = plan_sampling(model, _data(180.0), samples=600, burn=40)
    assert screening_cost(ReflParams(model)) > 0
    out = sample_reflectivity(model, _data(180.0), samples=600, burn=40, band_draws=2, seed=1)
    assert out["convergence"]["n_evaluations"] <= plan["n_evaluations"]


# ── end to end ───────────────────────────────────────────────────────────────

def _run(model: list[dict[str, Any]], data: list[dict[str, Any]], seed: int,
         **kw: Any) -> dict[str, Any]:
    settings = {"samples": 600, "burn": 40, "pop": 10, "band_draws": 2, **kw}
    return sample_reflectivity(model, data, seed=seed, **settings)


@pytest.mark.parametrize("seed", range(6))
def test_an_antiparallel_layer_started_along_the_field_is_found(seed: int) -> None:
    out = _run(_model(180.0, 0.0), _data(180.0), seed)
    assert abs(out["parameters"][0]["median"]) == pytest.approx(180.0, abs=1.0)
    assert out["misfit"] is None


def test_after_a_least_squares_fit_that_stopped_along_the_field() -> None:
    data = _data(180.0)
    fit = fit_reflectivity(_model(180.0, 0.0), data)
    angle = next(p["value"] for p in fit["parameters"] if p["name"] == "L1.mangle")
    assert abs(angle) < 1.0 and fit["verdict"]["status"] == "poor"
    out = _run(_model(180.0, 0.0), data, 1, centre={"L1.mangle": angle})
    assert abs(out["parameters"][0]["median"]) == pytest.approx(180.0, abs=1.0)


def _without_the_rule(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(refl_dream, "seed_orientations", lambda *a: a[2])


@pytest.mark.parametrize(("model", "truth"), [
    (_model(40.0), 40.0),  # nothing magnetic is free: the thickness is
    (_model(0.0, 0.0), 0.0),  # the angle is free and the start is already right
])
def test_these_draws_are_those_of_a_run_without_the_rule(
    model: list[dict[str, Any]], truth: float, monkeypatch: pytest.MonkeyPatch
) -> None:
    next(x for x in model if x["name"] == "L1.thickness").update(vary=True)
    new = _run(model, _data(truth), 7)
    _without_the_rule(monkeypatch)
    old = _run(model, _data(truth), 7)
    for key in ("parameters", "correlation", "map_chi2", "r_bands", "sld_bands"):
        assert new[key] == old[key], key


def _quantiles_by_quadrature(data: list[dict[str, Any]]) -> np.ndarray:
    """The posterior of the one free angle on [0, 180], by integrating it on a grid."""
    params = _model(60.0, 0.0, (0.0, 180.0))
    s = refl_dream._Setup(params, data, None, "dr", 200, 0, 10, 1, 1)
    target = Posterior(s.params, s.chans, s.masks, s.stack)
    x = np.linspace(0.0, 1.0, 1441)
    chi2 = np.array([np.sum(target.residuals(np.array([v])) ** 2) for v in x])
    w = np.exp(-0.5 * (chi2 - chi2.min()))
    w[[0, -1]] /= 2.0
    c = np.cumsum(w) - w / 2.0
    return np.asarray(np.interp([0.16, 0.5, 0.84], c / w.sum(), 180.0 * x))


@pytest.mark.parametrize("start", ["screened", "arbitrary"])
def test_the_start_does_not_change_the_posterior(
    start: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Weak data (error bars as large as the signal) with a posterior several degrees wide."""
    data = _data(60.0, frac=1.0)
    want = _quantiles_by_quadrature(data)
    if start == "arbitrary":  # every chain far to one side of where the posterior is
        monkeypatch.setattr(refl_dream, "seed_orientations",
                            lambda *a: 0.8 + 0.2 * np.asarray(a[2]))
    out = _run(_model(60.0, 0.0, (0.0, 180.0)), data, 1, samples=8000, burn=200)
    row = out["parameters"][0]
    got = [row["interval68"][0], row["median"], row["interval68"][1]]
    np.testing.assert_allclose(got, want, atol=1.5)
    assert want[2] - want[0] > 8.0  # wide enough for the comparison to mean something


# ── misfit ───────────────────────────────────────────────────────────────────

@pytest.mark.parametrize(("reduced", "dof", "said"), [
    (1.0, 250, False), (2.25, 250, False),  # error bars 1.5 times too small: an ordinary fit
    (3.9, 250, False), (4.1, 250, True), (20000.0, 280, True),
    (6.0, 3, False), (12.0, 3, True),  # very few degrees of freedom: chance reaches 4
])
def test_when_a_run_is_called_a_misfit(reduced: float, dof: int, said: bool) -> None:
    assert (misfit(reduced * dof, dof + 2, 2) is not None) == said


def test_a_run_whose_model_cannot_fit_says_so_first_and_in_the_report() -> None:
    model = _model(0.0)  # the angle held along the field, the data antiparallel
    next(x for x in model if x["name"] == "L1.thickness").update(vary=True)
    out = _run(model, _data(180.0), 1)
    off = out["misfit"]
    assert off["n_points"] == 80 and off["reduced_chi2"] > off["limit"] == 4.0
    assert off["chi2"] == out["map_chi2"]
    assert out["warnings"][0] == off["message"] and "on 80 points" in off["message"]
    result = {"weighting": "dr", "parameters": [{"name": "L1.thickness", "value": 300.0}],
              "posterior": out}
    text = str(from_refl_fit(result).sections)
    assert f"The model does not fit: {off['message']}" in text
    del out["misfit"]  # a result saved before the field existed
    assert "The model does not fit:" not in str(from_refl_fit(result).sections)
