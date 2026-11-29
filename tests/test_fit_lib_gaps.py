"""Item 9 gaps that need no Origin: picker starts, stalled user starts, ExpGrow2, Sine order.

* Hyperbola-family data that runs through a pole (Origin's own fixtures plant one
  inside the data) fits from the picker's automatic start, through the real
  ``POST /api/fitting/fit`` with no ``p0``.
* A fit that stalls on a start the user typed is never reported as converged.
* ExpGrow2 gained Origin's t1, t2 > 0 as the table's pre-filled minimums only: a
  saved fit with no recorded bounds replays unchanged.
* Sine keeps its positional order (persisted by position); Origin's order is a
  by-name mapping.
"""

from __future__ import annotations

import math
import sys
import warnings
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_models import FIT_MODELS, evaluate, with_domain_bounds
from quantized.calc.fit_origin_param_order import (
    ORIGIN_PARAM_ORDER,
    origin_values_from_registry,
    registry_values_from_origin,
)
from quantized.calc.fit_start_fallback import STALL_FACTOR, flag_stalled_user_start
from quantized.calc.fitting import curve_fit

client = TestClient(app)
X = np.linspace(0.2, 6.0, 60)


def _post(model: str, x: np.ndarray, y: np.ndarray, **extra: Any) -> dict[str, Any]:
    body = {"model": model, "x": [float(v) for v in x], "y": [float(v) for v in y], **extra}
    resp = client.post("/api/fitting/fit", json=body)
    assert resp.status_code == 200, resp.text
    out: dict[str, Any] = resp.json()
    return out


def _noisy(
    name: str, truth: list[float], seed: int, x: np.ndarray = X
) -> tuple[np.ndarray, np.ndarray]:
    t = np.asarray(evaluate(name, x, np.asarray(truth, float)), float)
    rng = np.random.default_rng(seed)
    return t, t + rng.normal(0, 0.002 * float(np.ptp(t)), x.shape)


# -- 1. Picker: a pole inside the data ---------------------------------------

POLE_CASES = {
    "Hyperbl": [0.84, -1.72],
    "RectHyperbola": [1.73, -1.35],
    "Dhyperbl": [2.73, -0.54, 0.40, -0.76, -0.60],
    "Rational4": [-1.33, 1.25, 0.51],
}


@pytest.mark.parametrize("name", list(POLE_CASES))
def test_picker_fits_data_through_a_pole(name: str) -> None:
    truth, y = _noisy(name, POLE_CASES[name], seed=3)
    r = _post(name, X, y)  # no p0: the picker's automatic start
    fitted = np.asarray(r["yFit"], float)
    # The fit reaches the noise floor (not the 80x worse cancelling-pair fit it used to).
    floor = float(np.sum((y - truth) ** 2))
    assert float(np.sum((y - fitted) ** 2)) <= 1.5 * floor
    assert r["exitFlag"] == 1
    # The independent evaluator on the fitted parameters agrees with the curve shown.
    again = np.asarray(evaluate(name, X, np.asarray(r["params"], float)), float)
    np.testing.assert_allclose(again, fitted, rtol=1e-9, atol=1e-9 * float(np.ptp(y)))


def test_ordinary_hyperbola_data_still_fits() -> None:
    """The pole candidates are extra grid points: well-posed data is unaffected."""
    x = np.linspace(0, 50, 201)
    truth, y = _noisy("Dhyperbl", [3.0, 1.0, 2.0, 10.0, 0.05], seed=1, x=x)
    r = _post("Dhyperbl", x, y)
    assert float(np.sum((y - np.asarray(r["yFit"])) ** 2)) <= 1.2 * float(np.sum((y - truth) ** 2))


# -- 2. A stalled start the user typed is not "converged" --------------------

FH_TRUTH = [1.836, 1.001, -3.012]
FH_ORIGIN_START = [-3975.0, 3977.0, 5e-6]


def test_stalled_user_start_is_flagged_not_replaced() -> None:
    _, y = _noisy("FarazdaghiHarris", FH_TRUTH, seed=7)
    r = _post("FarazdaghiHarris", X, y, p0=FH_ORIGIN_START)
    assert r["exitFlag"] == 0
    assert any("stalled from the start values given" in w for w in r["warnings"])
    assert "start" not in r  # the caller's own start is still reported as theirs
    # The user's start was not swapped for another one: the parameters are the stalled ridge.
    assert abs(float(r["params"][1])) > 1000
    # The same data from the automatic start, and from a sound typed start, converge.
    for extra in ({}, {"p0": [1.0, 1.0, 1.0]}):
        ok = _post("FarazdaghiHarris", X, y, **extra)
        assert ok["exitFlag"] == 1 and not ok["warnings"]
        assert ok["R2"] > 0.999
        np.testing.assert_allclose(ok["params"], FH_TRUTH, rtol=0.05)


def test_flagged_fit_is_the_unflagged_fit_with_a_reason() -> None:
    """Flagging changes nothing but ``exitFlag`` and ``warnings``."""
    _, y = _noisy("FarazdaghiHarris", FH_TRUTH, seed=7)
    m = FIT_MODELS["FarazdaghiHarris"]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        raw = curve_fit(X, y, m["fcn"], FH_ORIGIN_START)
    r = _post("FarazdaghiHarris", X, y, p0=FH_ORIGIN_START)
    np.testing.assert_allclose(r["params"], raw["params"], rtol=1e-9)


def test_a_good_user_fit_is_not_flagged_and_does_not_call_the_auto_guess() -> None:
    _, y = _noisy("FarazdaghiHarris", FH_TRUTH, seed=7)
    m = FIT_MODELS["FarazdaghiHarris"]
    calls: list[int] = []

    def run(start: Any) -> dict[str, Any]:
        return curve_fit(X, y, m["fcn"], np.asarray(start, float))

    def auto() -> list[float]:
        calls.append(1)
        return list(FH_TRUTH)

    res = flag_stalled_user_start(run, run([1.0, 1.0, 1.0]), auto, m["p0"], X, y)
    assert res["exitFlag"] == 1 and calls == []


def test_held_parameters_skip_the_stall_check() -> None:
    """With a parameter held the start is not replaceable, so nothing is compared."""
    _, y = _noisy("FarazdaghiHarris", FH_TRUTH, seed=7)
    r = _post("FarazdaghiHarris", X, y, p0=FH_ORIGIN_START, fixed=[False, False, True])
    assert not any("stalled from the start" in w for w in r["warnings"])


def test_stall_factor_is_a_real_margin() -> None:
    assert STALL_FACTOR >= 2.0


# -- 3. ExpGrow2: Origin's t1, t2 > 0, for new fits only ---------------------


@pytest.mark.parametrize("name", ["ExpGrow2", "ExpGrow"])
def test_expgrow2_lower_bounds_are_origins(name: str) -> None:
    lb = FIT_MODELS[name]["lb"]
    assert lb == [-math.inf, -math.inf, -math.inf, 0.0, -math.inf, 0.0]
    assert FIT_MODELS[name]["ub"] == [math.inf] * 6
    # Pre-filled minimums, not a domain: no request is forced inside them.
    assert FIT_MODELS[name]["hard"] == ()
    assert with_domain_bounds(name, None, None) == (None, None)


def test_a_saved_expgrow2_fit_without_recorded_bounds_replays_unchanged() -> None:
    """A fit saved before the bounds existed (negative t2) is recomputed with no ``lower``."""
    x = np.linspace(1.0, 6.0, 80)
    truth = [0.5, 1.0, 1.0, 2.0, 0.3, -1.5]  # t2 < 0: outside Origin's bound, legal when saved
    _, y = _noisy("ExpGrow2", truth, seed=11, x=x)
    p0 = [0.4, 1.0, 1.1, 2.1, 0.25, -1.4]
    saved = _post("ExpGrow2", x, y, p0=p0, lower=[None] * 6, upper=[None] * 6)
    replay = _post("ExpGrow2", x, y, p0=p0)  # the recipe recorded no bounds
    assert float(saved["params"][5]) < 0
    np.testing.assert_allclose(replay["params"], saved["params"], rtol=1e-12)
    # A NEW fit that sends the table's pre-filled minimums does respect them.
    lower = [None, None, None, 0.0, None, 0.0]
    bounded = _post("ExpGrow2", x, y, p0=[0.4, 1.0, 1.1, 2.1, 0.25, 1.4], lower=lower)
    assert float(bounded["params"][5]) >= 0
    assert float(bounded["params"][3]) >= 0


# -- 4. Sine: positional order kept, Origin's order mapped by name -----------


def test_sine_registry_order_is_the_persisted_one() -> None:
    assert FIT_MODELS["Sine"]["paramNames"] == ["xc", "w", "A", "y0"]
    assert ORIGIN_PARAM_ORDER["Sine"] == ("y0", "xc", "w", "A")


def test_sine_origin_values_map_by_name_and_evaluate_as_origin_does() -> None:
    y0, xc, w, a = 0.7, 0.4, 2.5, 3.0  # Origin's order: y0, xc, w, A
    reg = registry_values_from_origin("Sine", [y0, xc, w, a])
    assert reg == [xc, w, a, y0]
    assert origin_values_from_registry("Sine", reg) == [y0, xc, w, a]
    x = np.linspace(0, 10, 41)
    origin_formula = y0 + a * np.sin(math.pi * (x - xc) / w)  # Origin's Sine help page
    np.testing.assert_allclose(evaluate("Sine", x, np.asarray(reg)), origin_formula, rtol=1e-12)


def test_order_mapping_is_identity_elsewhere_and_fails_closed() -> None:
    assert registry_values_from_origin("Gauss", [1, 2, 3, 4]) == [1.0, 2.0, 3.0, 4.0]
    with pytest.raises(ValueError, match="expected 4"):
        registry_values_from_origin("Sine", [1, 2, 3])
    with pytest.raises(ValueError, match="unknown model"):
        origin_values_from_registry("NoSuchModel", [1.0])


def test_every_mapped_order_names_exactly_the_registry_parameters() -> None:
    for name, order in ORIGIN_PARAM_ORDER.items():
        assert sorted(order) == sorted(FIT_MODELS[name]["paramNames"]), name


def test_a_saved_sine_fit_reloads_unchanged() -> None:
    x = np.linspace(0, 20, 200)
    _, y = _noisy("Sine", [1.0, 3.0, 2.0, 0.5], seed=5, x=x)
    saved = _post("Sine", x, y)
    again = _post("Sine", x, y, p0=saved["params"])
    np.testing.assert_allclose(again["params"], saved["params"], rtol=1e-6)


# -- Origin's own fixtures (the corpus; skipped without it) ------------------

TOOLS = Path(__file__).resolve().parents[1] / "tools" / "origin_oracle"
sys.path.insert(0, str(TOOLS))

# Fixture id -> why the picker's automatic start is still far from Origin's optimum on the
# planted data (strict xfail: the day one is fixed this test says so). None of these is one
# of the pole fits above.
PICKER_GAPS: dict[str, str] = {
    "fit_beta": "outside its support the model is y0 and Origin drops the points (FORMULA_DIFFERS)",
    "fit_betmod": "pole of x/(a + b x - (a + b) x^2) inside the data; custom guess misses it",
    "fit_bidoseresp": "seven parameters, two steps: the grid start lands in a one-step minimum",
    "fit_ecs": "asymmetric peak with signed shape terms: the grid start lands on the wrong lobe",
    "fit_expassoc2": "Origin's own fit is a 4e3-sized cancelling pair, not a well-posed optimum",
    "fit_expassocdelay2": "two delayed associations: the grid start misses the second delay",
    "fit_invspoly": "seven-parameter inverse polynomial, shallow valley",
    "fit_pow2p3": "planted a and b are negative: outside the kp/ep candidate grid",
}
EXCLUDED = {"fit_doubleexpoffset"}  # Origin's own rss is 0 on its noiseless fixture: no ratio


def _fixture_ids() -> list[str]:
    try:
        import oracle_cases  # noqa: PLC0415
    except ImportError:  # pragma: no cover
        return []
    return sorted(c.id for c in oracle_cases.FIT_CASES if not c.not_exercised)


def _picker_ratio(fx_id: str) -> float | None:
    from _origin_oracle_fit import read_fit  # noqa: PLC0415
    from _origin_oracle_fixture import load_fixture  # noqa: PLC0415

    f = read_fit(load_fixture(fx_id))
    if f.function not in FIT_MODELS or not np.all(np.isfinite(f.params)):
        return None
    try:
        origin_rss = float(f.stats["rss"])
    except (TypeError, ValueError):
        return None
    if not origin_rss > 0:
        return None
    r = _post(f.function, f.x, f.y)
    d = f.y - np.asarray(r["yFit"], float)
    return float(d @ d) / origin_rss


@pytest.mark.realdata
@pytest.mark.parametrize(
    "fx_id",
    [
        pytest.param(i, marks=pytest.mark.xfail(strict=True, reason=PICKER_GAPS[i]))
        if i in PICKER_GAPS
        else i
        for i in _fixture_ids()
        if i not in EXCLUDED
    ],
)
def test_picker_reaches_origins_residual_on_its_own_fixture(fx_id: str) -> None:
    ratio = _picker_ratio(fx_id)
    if ratio is None:
        pytest.skip("Origin produced no usable fit for this function")
    assert ratio <= 1.05, f"the picker's fit is {ratio:.3g}x Origin's residual sum of squares"


@pytest.mark.realdata
def test_farazdaghiharris_from_origins_start_is_refused_not_wrong() -> None:
    from _origin_oracle_fit import read_fit  # noqa: PLC0415
    from _origin_oracle_fixture import load_fixture  # noqa: PLC0415

    f = read_fit(load_fixture("fit_farazdaghiharris"))
    r = _post("FarazdaghiHarris", f.x, f.y, p0=[float(v) for v in f.start])
    assert r["exitFlag"] == 0
    assert any("stalled" in w for w in r["warnings"])
    # ... while the automatic start reaches Origin's optimum (to the oracle's tolerance).
    ok = _post("FarazdaghiHarris", f.x, f.y)
    assert ok["exitFlag"] == 1
    np.testing.assert_allclose(ok["params"], f.params, rtol=1e-4)
