"""Where DREAM's chains start with a free magnetic angle (``calc.refl_dream_start``, BUG-048),
and the ``misfit`` a run reports when even its best draw is far from the data.

The start rule is tested on constructed residuals, with no sampler and so no luck. The
end-to-end cases use a problem small enough that the outcome is the same for every seed tried
(seeds 0 to 29, 2026-12-25, with a burn-in of 100: some chain can need more than 40). The run
without the rule stayed at 0 for 27 of 30.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc import refl_dream, refl_dream_start
from quantized.calc.refl_dream import plan_sampling, sample_reflectivity
from quantized.calc.refl_dream_check import misfit, stray
from quantized.calc.refl_dream_model import Posterior, start_ball
from quantized.calc.refl_dream_start import equivalent_notes, screening_cost, seed_orientations
from quantized.calc.refl_fit import fit_reflectivity, model_curves
from quantized.calc.refl_grad import exact_jacobian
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
def test_twins_are_never_split(truth: float) -> None:
    params = _params("L1.mangle")
    x0, pop = _ball(params)

    def residuals(x: np.ndarray) -> np.ndarray:  # even in the angle: -a predicts the same
        a = np.radians(params.lo[0] + x[0] * params.span[0])
        return np.asarray([100.0 * (np.cos(a) - np.cos(np.radians(truth)))])

    angles = _degrees(params, seed_orientations(params, x0, pop, residuals, lambda x: None))
    np.testing.assert_allclose(angles, truth, atol=2.0)


def test_a_held_tilted_angle_makes_the_mirror_a_different_solution() -> None:
    params = _params("L1.mangle", held=("L2.mangle", 90.0))
    angles = _degrees(params, _seed(params, {"L1.mangle": -120.0}))
    np.testing.assert_allclose(angles, -120.0, atol=2.0)


def test_two_solutions_that_fit_equally_but_predict_differently_share_the_chains() -> None:
    params = _params("L1.mangle")
    x0, pop = _ball(params)

    def residuals(x: np.ndarray) -> np.ndarray:  # zero at +70 and -70; a small odd part
        a = np.radians(params.lo[0] + x[0] * params.span[0])
        even = 100.0 * (np.cos(a) - np.cos(np.radians(70.0)))
        return np.asarray([even, 0.5 * (np.abs(np.sin(a)) - np.sin(a))])

    def even_only(x: np.ndarray) -> np.ndarray:
        return residuals(x)[:1]

    angles = _degrees(params, seed_orientations(params, x0, pop, even_only, lambda x: None))
    assert (angles > 0).all()  # twins: one side only
    split = _degrees(params, seed_orientations(params, x0, pop, residuals, lambda x: None))
    assert np.abs(np.abs(split) - 70.0).max() < 2.0
    assert (split > 0).sum() > (split < 0).sum() > 0  # -70 fits a little worse


def test_two_angles_keep_their_relative_orientation() -> None:
    params = _params("L1.mangle", "L2.mangle")
    pop = _seed(params, {"L1.mangle": 0.0, "L2.mangle": 180.0})
    np.testing.assert_allclose(_degrees(params, pop, 0), 0.0, atol=2.0)
    np.testing.assert_allclose(np.abs(_degrees(params, pop, 1)), 180.0, atol=2.0)


def test_bounds_of_0_to_360() -> None:
    params = _params("L1.mangle", bounds=(0.0, 360.0))
    angles = _degrees(params, _seed(params, {"L1.mangle": 180.0}))
    np.testing.assert_allclose(angles, 180.0, atol=2.0)


@pytest.mark.parametrize(("offset", "moved"), [(1.0, True), (3.0, True), (4.0, False)])
def test_chains_move_only_toward_something_that_nearly_fits(offset: float, moved: bool) -> None:
    """Every residual off by ``offset`` at the best angle: reduced chi-squared about its square."""
    params = _params("L1.mangle")
    x0, pop = _ball(params)

    def residuals(x: np.ndarray) -> np.ndarray:
        a = np.radians(params.lo[0] + x[0] * params.span[0])
        return np.r_[30.0 * (np.cos(a) + 1.0), 30.0 * np.sin(a), np.full(100, offset)]

    out = seed_orientations(params, x0, pop, residuals, lambda x: None)
    assert (out is not pop) == moved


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


# ── the screen on real curves, without the sampler ──────────────────────────

def _two_layers(a: float, b: float, start: tuple[float, float] | None = None,
                b2: tuple[float, float] = (-180.0, 180.0), expr: str | None = None,
                msld_min: float | None = None) -> list[dict[str, Any]]:
    at = start or (a, b)
    free = start is not None
    second: dict[str, Any] = {"name": "L2.mangle", "value": at[1], "vary": free,
                              "min": b2[0], "max": b2[1]}
    if expr:
        second = {"name": "L2.mangle", "value": at[1], "expr": expr}
    p: list[dict[str, Any]] = [{"name": "L0.sld", "value": 0.0}]
    for i, (t, sld, m, angle) in enumerate([
        (150.0, 4e-6, 1.5e-6, {"name": "L1.mangle", "value": at[0], "vary": free,
                               "min": -180.0, "max": 180.0}),
        (200.0, 6e-6, 2.5e-6, second),
    ], start=1):
        moment: dict[str, Any] = {"name": f"L{i}.msld", "value": m}
        if msld_min is not None and free:
            moment.update(vary=True, min=msld_min, max=4e-6)
        p += [{"name": f"L{i}.thickness", "value": t}, {"name": f"L{i}.sld", "value": sld},
              {"name": f"L{i}.roughness", "value": 5.0}, moment, angle]
    return p + [{"name": "L3.sld", "value": 2.07e-6}, {"name": "L3.roughness", "value": 3.0}]


def _spin_data(model: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rng = np.random.default_rng(3)
    q = np.geomspace(0.012, 0.12, 25)
    out = []
    for c, r in zip(XS, model_curves(model, q.tolist(), list(XS.values())), strict=True):
        dr = 0.03 * r + 1e-6
        out.append({"q": q.tolist(), "r": (r + rng.normal(0, 1, q.size) * dr).tolist(),
                    "dr": dr.tolist(), "spin": XS[c], "label": c})
    return out


def _seeded_angles(model: list[dict[str, Any]], data: list[dict[str, Any]]) -> np.ndarray:
    """The free angles (degrees) each chain starts at, one row per chain."""
    s = refl_dream._Setup(model, data, None, "dr", 600, 0, 10, 1, 1)
    target = Posterior(s.params, s.chans, s.masks, s.stack)
    pop = start_ball(target, s.x0, s.n_chains, np.random.RandomState(1))
    out = seed_orientations(s.params, s.x0, pop, target.residuals,
                            lambda x: exact_jacobian(s.params, s.chans, s.masks, s.stack, x))
    cols = [k for k, i in enumerate(s.params.free) if s.params.names[i].endswith("mangle")]
    return np.asarray((s.params.lo + out * s.params.span)[:, cols])


@pytest.mark.parametrize(("truth", "start", "kw"), [
    ((10.0, 60.0), (10.0, 60.0), {}),  # mirroring one angle alone is another model
    ((5.0, 90.0), (5.0, 90.0), {}),
    ((-30.0, 50.0), (5.0, 50.0), {"b2": (0.0, 180.0)}),  # one twin is out of bounds
    ((-60.0, 20.0), (90.0, 100.0), {"b2": (0.0, 180.0)}),
    ((35.0, 70.0), (35.0, 70.0), {"expr": "2 * L1.mangle"}),  # a derived angle
    ((180.0, 0.0), (0.0, 0.0), {"msld_min": -1e-6}),  # a moment free to go slightly negative
])
def test_every_chain_starts_at_the_truth_or_its_mirror_image(
    truth: tuple[float, float], start: tuple[float, float], kw: dict[str, Any]
) -> None:
    data = _spin_data(_two_layers(*truth, expr=kw.get("expr")))
    angles = _seeded_angles(_two_layers(*truth, start=start, **kw), data)
    want = np.asarray(truth[: angles.shape[1]])

    def apart(a: np.ndarray, b: np.ndarray) -> np.ndarray:
        return np.abs(180.0 - (180.0 - (a - b)) % 360.0).max(axis=1)

    # all angles together: a row that mirrors only one of them is another model
    assert np.minimum(apart(angles, want), apart(angles, -want)).max() < 10.0, angles


def test_one_bad_channel_is_not_hidden_by_the_good_ones() -> None:
    assert misfit(1400.0, 402, 2) is None
    off = misfit(1400.0, 402, 2, [("a", 400.0, 400), ("b", 1000.0, 2)])
    assert off is not None and off["channel"] == "b" and off["n_points"] == 2
    assert "channel b" in str(off["message"])
    # error bars 1.5 times too small everywhere: a small channel's scatter is no misfit
    assert misfit(2.25 * 430, 430, 4, [("a", 2.25 * 400, 400), ("b", 6.0 * 15, 15),
                                       ("c", 2.25 * 15, 15)]) is None


# ── end to end ───────────────────────────────────────────────────────────────

def _run(model: list[dict[str, Any]], data: list[dict[str, Any]], seed: int,
         **kw: Any) -> dict[str, Any]:
    settings = {"samples": 600, "burn": 40, "pop": 10, "band_draws": 2, **kw}
    return sample_reflectivity(model, data, seed=seed, **settings)


@pytest.mark.parametrize("seed", range(6))
def test_an_antiparallel_layer_started_along_the_field_is_found(seed: int) -> None:
    out = _run(_model(180.0, 0.0), _data(180.0), seed, burn=100)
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


# ── orientations the data cannot tell apart ──────────────────────────────────

def _undetermined(out: dict[str, Any]) -> list[str]:
    return [w for w in out["warnings"] if w.startswith("the orientation is not determined")]


def test_spin_flip_data_alone_name_the_other_orientation_that_fits() -> None:
    """One spin-flip channel depends on the size of sin(angle): 30 and 150 are one prediction.
    The run settles in one of them, so the result has to name the other."""
    chans = [c for c in _data(30.0) if c["spin"] == "+-"]
    out = _run(_model(30.0, 90.0), chans, 3)
    shown = abs(out["parameters"][0]["median"])
    (note,) = _undetermined(out)
    named = float(note.split("L1.mangle = ")[1].split(" ")[0])
    assert min(abs(shown - 30.0), abs(shown - 150.0)) < 3.0
    assert abs(named) == pytest.approx(180.0 - shown, abs=1.0)
    # the four cross sections do tell them apart
    assert _undetermined(_run(_model(30.0, 90.0), _data(30.0), 3)) == []


@pytest.mark.parametrize(("truth", "bounds", "said"), [
    (40.0, (-180.0, 180.0), "L1.mangle = 140 "),  # the same sign first, not -140
    (-40.0, (-180.0, 180.0), "L1.mangle = -140 "),
    (40.0, (0.0, 90.0), None),  # the bounds already choose
    (90.2, (0.0, 180.0), None),  # 89.8 is the same solution for a reader
])
def test_which_equivalent_orientation_is_named(
    truth: float, bounds: tuple[float, float], said: str | None
) -> None:
    params = _params("L1.mangle", bounds=bounds)
    x = np.array([(truth - bounds[0]) / (bounds[1] - bounds[0])])

    def residuals(z: np.ndarray) -> np.ndarray:
        return np.asarray([100.0 * np.sin(np.radians(params.lo[0] + z[0] * params.span[0])) ** 2])

    notes = equivalent_notes(params, x, residuals(x), residuals)
    assert (said is None and notes == []) or (said is not None and said in notes[0])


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
    assert f"Fit warning: {off['message']}" in text
    del out["misfit"]  # a result saved before the field existed
    assert "Fit warning:" not in str(from_refl_fit(result).sections)


def test_draws_the_data_rule_out_are_reported() -> None:
    """Constructed draws: two free parameters, so a draw 28 above the best has no weight."""
    good = np.random.default_rng(0).chisquare(2, 1000) + 170.0
    assert stray(good, 170.0, 160, 2) is None
    assert stray(np.r_[good[:970], np.full(30, 545.0)], 170.0, 160, 2) is None  # 3 %
    off = stray(np.r_[good[:400], np.full(600, 545.0)], 170.0, 160, 2)
    assert off is not None and off["stray"] == 0.6 and off["chi2"] == 545.0
    assert str(off["message"]).startswith("60% of the draws")


def test_a_bad_channel_does_not_raise_its_own_limit() -> None:
    off = misfit(50.0 + 200.0, 55, 2, [("a", 50.0, 5), ("b", 200.0, 50)])
    assert off is not None
    off = misfit(5 * 12.0 + 200.0, 205, 2, [("a", 60.0, 5), ("b", 200.0, 200)])
    assert off is not None and off["channel"] == "a"


def test_a_run_without_one_finite_chi_squared_still_returns() -> None:
    """Error bars so small that chi-squared overflows: nothing to judge, and no exception."""
    chans = [{**c, "dr": [1e-160 * d for d in c["dr"]]} for c in _data(180.0)]
    for model in (_model(180.0, 0.0), _model(180.0)):
        next(x for x in model if x["name"] == "L1.thickness").update(vary=True)
        with np.errstate(over="ignore"):
            out = _run(model, chans, 1, samples=200, burn=2)
        assert out["map_chi2"] is None and out["misfit"] is None
        assert out["convergence"]["converged"] is False


class _Clock:
    """``time.monotonic`` one second later at every reading: time passes per model evaluation."""

    now = 0.0

    def monotonic(self) -> float:
        self.now += 1.0
        return self.now


def test_a_slow_screen_leaves_half_the_time_limit_to_sample(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(refl_dream, "time", _Clock())
    out = _run(_model(180.0, 0.0), _data(180.0), 1, deadline_s=70.0)
    assert out["convergence"]["stopped"] == "deadline"
    assert out["convergence"]["n_generations"] >= 1 and not out["convergence"]["converged"]
    assert any("other orientations" in w for w in out["warnings"])


def test_a_cancel_during_the_screen_is_a_cancel() -> None:
    calls = [0]

    def abort() -> bool:
        calls[0] += 1
        return calls[0] > 20

    with pytest.raises(refl_dream.DreamCancelled):
        _run(_model(180.0, 0.0), _data(180.0), 1, abort_check=abort, deadline_s=1e6)
