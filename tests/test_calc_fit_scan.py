"""Unit tests for calc.fit_scan (GOTO #6 AICc model quick-scan).

Covers: AICc arithmetic against hand values (+ the n-k-1 <= 0 guard), the
default candidate cut (nParams < n/3), model ranking on synthetic Gaussian
data (Gaussian beats Linear by delta-AICc >> 2), per-candidate failure
containment (an error entry, never an abort), Akaike-weight normalization,
and dy/input validation.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pytest

from quantized.calc import fit_scan
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_models_origin_dsl import NEW_ORIGIN_MODELS
from quantized.calc.fit_scan import (
    DEFAULT_SCAN_ORIGIN_MODELS,
    ORIGIN_MODELS_NOT_IN_DEFAULT_SCAN,
    ORIGIN_SCAN_MAX_ITER_PER_PARAM,
    aicc_from_aic,
    default_candidates,
    scan_models,
)


def _gaussian_data() -> tuple[np.ndarray, np.ndarray]:
    """A clean Gaussian bump + tiny deterministic ripple (no RNG)."""
    x = np.linspace(-5.0, 5.0, 81)
    y = 2.0 * np.exp(-((x - 0.5) ** 2) / (2 * 0.8**2)) + 0.01 * np.sin(7.0 * x)
    return x, y


# ── aicc_from_aic ────────────────────────────────────────────────────────────


def test_aicc_hand_value() -> None:
    # AICc = AIC + 2k(k+1)/(n-k-1) = 10 + 2*3*4/(20-3-1) = 10 + 24/16 = 11.5
    assert aicc_from_aic(10.0, 3, 20) == pytest.approx(11.5)


def test_aicc_two_param_hand_value() -> None:
    # -4 + 2*2*3/(10-2-1) = -4 + 12/7
    assert aicc_from_aic(-4.0, 2, 10) == pytest.approx(-4.0 + 12.0 / 7.0)


def test_aicc_guard_dof_zero_and_negative() -> None:
    assert aicc_from_aic(10.0, 3, 4) == math.inf  # n-k-1 == 0
    assert aicc_from_aic(10.0, 5, 4) == math.inf  # n-k-1 < 0


def test_aicc_perfect_fit_stays_minus_inf() -> None:
    # curve_fit reports AIC -inf for a zero-residual fit; the finite
    # correction must not disturb it.
    assert aicc_from_aic(-math.inf, 2, 10) == -math.inf


# ── default_candidates ───────────────────────────────────────────────────────


def test_default_candidates_applies_n_over_3_cut() -> None:
    names = default_candidates(9)  # nParams < 3 -> 2-parameter models only
    assert names
    assert all(FIT_MODELS[m]["nParams"] <= 2 for m in names)
    assert "Linear" in names
    assert "Gaussian" not in names  # 3 params, 3 < 3 is false


def test_default_candidates_large_n_includes_everything_but_the_excluded_origin_set() -> None:
    max_k = max(spec["nParams"] for spec in FIT_MODELS.values())
    names = default_candidates(3 * max_k + 3)
    not_scanned = {n for n, spec in FIT_MODELS.items() if not spec.get("scan", True)}  # the SANS models
    assert set(names) == set(FIT_MODELS) - set(ORIGIN_MODELS_NOT_IN_DEFAULT_SCAN) - not_scanned


# The MATLAB-parity registry: the default scan before the Origin library landed.
_PARITY_MODELS = [
    "Linear", "Quadratic", "Cubic", "Poly 4", "Exponential Decay", "Stretched Exponential",
    "Bi-exponential Decay", "Exponential Growth", "Saturation Growth", "Gaussian", "Lorentzian",
    "Pseudo-Voigt", "Power Law", "Allometric", "Logistic", "Tanh", "Curie-Weiss", "Bloch T^3/2",
    "Arrhenius", "VFT", "Langmuir", "Logarithmic", "Square Root", "Tanh Hysteresis",
    "Two-Component (F+P)", "Linear Background", "Approach to Saturation",
    "Langevin + Background", "Langevin", "Brillouin", "Stoner-Wohlfarth", "Debye", "Einstein",
    "Debye+Einstein",
]
_ORIGIN_CATEGORIES = {"Peak Functions", "Exponential", "Growth/Sigmoidal", "Polynomial", "Waveform"}


def test_default_candidate_list_is_the_parity_set_plus_nine_origin_models() -> None:
    """Regression: the default scan fitted all 71 models (~10x slower)."""
    assert DEFAULT_SCAN_ORIGIN_MODELS == (
        "Gauss", "Lorentz", "Voigt", "ExpDec1", "Boltzmann", "Hill", "SGompertz", "Sine",
        "Proportional",
    )
    names = default_candidates(10_000)
    assert sorted(names) == sorted(_PARITY_MODELS + list(DEFAULT_SCAN_ORIGIN_MODELS))
    assert len(names) == 43
    # No high-order polynomial and no multi-exponential from the Origin library.
    assert not {"Poly5", "Poly 6", "Poly 7", "Poly 8", "Poly", "ExpDec2", "ExpDec3",
                "ExpDecay2", "ExpDecay3", "ExpGro2", "ExpGrow2"} & set(names)


def test_every_origin_model_has_an_explicit_default_scan_decision() -> None:
    origin = {n for n, s in FIT_MODELS.items() if s["category"] in _ORIGIN_CATEGORIES}
    origin.add("Allometric1")  # shares the parity "Power" category
    origin |= set(NEW_ORIGIN_MODELS)  # incl. categories the set above does not name
    included, excluded = set(DEFAULT_SCAN_ORIGIN_MODELS), set(ORIGIN_MODELS_NOT_IN_DEFAULT_SCAN)
    assert not included & excluded
    assert included | excluded == origin


def test_default_scan_iteration_budget(monkeypatch: pytest.MonkeyPatch) -> None:
    """Load-invariant scan budget: which fits run, and under what iteration cap.

    Origin models in a default scan get ORIGIN_SCAN_MAX_ITER_PER_PARAM per
    parameter; parity models keep curve_fit's own default (max_iter=None), so
    their results are unchanged. The Origin share of the worst case is bounded.
    """
    seen: dict[str, int | None] = {}
    real = fit_scan.curve_fit

    def spy(*args: Any, **kwargs: Any) -> dict[str, Any]:
        seen[current[0]] = kwargs.get("max_iter")
        return real(*args, **{**kwargs, "max_iter": 5})  # keep the test itself cheap

    current = [""]
    monkeypatch.setattr(fit_scan, "curve_fit", spy)
    x, y = _gaussian_data()
    scan_models(x, y, progress_callback=lambda _f, msg: current.__setitem__(0, msg.split(": ")[1]))

    assert set(seen) == set(default_candidates(len(x)))
    origin_caps = {n: seen[n] for n in DEFAULT_SCAN_ORIGIN_MODELS if n in seen}
    assert origin_caps == {
        n: ORIGIN_SCAN_MAX_ITER_PER_PARAM * FIT_MODELS[n]["nParams"] for n in origin_caps
    }
    assert all(seen[n] is None for n in seen if n not in DEFAULT_SCAN_ORIGIN_MODELS)
    # 9 models, 31 parameters in total: at most 12,400 capped iterations.
    worst = sum(ORIGIN_SCAN_MAX_ITER_PER_PARAM * FIT_MODELS[n]["nParams"]
                for n in DEFAULT_SCAN_ORIGIN_MODELS)
    assert worst == 12_400


def test_capped_origin_model_reports_skipped_too_slow(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(fit_scan, "ORIGIN_SCAN_MAX_ITER_PER_PARAM", 1)
    x, y = _gaussian_data()
    out = scan_models(x, y)
    by_name = {e["name"]: e for e in out["results"]}
    for name in DEFAULT_SCAN_ORIGIN_MODELS:
        if name in by_name:
            assert by_name[name]["error"].startswith("skipped: too slow"), name
            assert by_name[name]["AICc"] is None
    # Parity models are not capped, and the skipped entries sort after them.
    assert by_name["Gaussian"]["error"] is None
    assert out["results"][0]["error"] is None


def test_explicitly_requested_origin_model_is_never_capped(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(fit_scan, "ORIGIN_SCAN_MAX_ITER_PER_PARAM", 1)
    x, y = _gaussian_data()
    out = scan_models(x, y, models=["Gauss", "Poly", "ExpDec3"])
    assert [e["error"] for e in out["results"]] == [None, None, None]
    assert out["results"][0]["name"] == "Gauss"


def test_default_scan_origin_models_converge_within_budget_on_matching_data() -> None:
    x, y = _gaussian_data()
    out = scan_models(x, y)
    by_name = {e["name"]: e for e in out["results"]}
    assert by_name["Gauss"]["error"] is None
    assert by_name["Gauss"]["R2"] > 0.99


# ── scan_models ranking ──────────────────────────────────────────────────────


def test_gaussian_ranks_far_above_linear() -> None:
    x, y = _gaussian_data()
    out = scan_models(x, y, models=["Linear", "Gaussian"])
    results = out["results"]
    assert [e["error"] for e in results] == [None, None]
    assert results[0]["name"] == "Gaussian"
    assert results[0]["deltaAICc"] == pytest.approx(0.0)
    # "Substantial support" ends at delta ~ 2 (Burnham & Anderson); a straight
    # line through a Gaussian bump must lose by far more than that.
    assert results[1]["name"] == "Linear"
    assert results[1]["deltaAICc"] > 100
    assert results[0]["weight"] == pytest.approx(1.0, abs=1e-9)


def test_entry_aicc_matches_aic_plus_correction() -> None:
    x, y = _gaussian_data()
    out = scan_models(x, y, models=["Gaussian"])
    e = out["results"][0]
    n, k = out["n"], e["k"]
    assert e["AICc"] == pytest.approx(e["AIC"] + 2 * k * (k + 1) / (n - k - 1))


def test_weights_sum_to_one_over_successes() -> None:
    x, y = _gaussian_data()
    out = scan_models(x, y, models=["Linear", "Quadratic", "Gaussian", "Lorentzian"])
    ok = [e for e in out["results"] if e["error"] is None]
    assert sum(e["weight"] for e in ok) == pytest.approx(1.0)
    # Ascending AICc order.
    aiccs = [e["AICc"] for e in ok]
    assert aiccs == sorted(aiccs)


def test_default_set_is_used_when_models_omitted() -> None:
    x, y = _gaussian_data()
    out = scan_models(x, y)
    expected = set(default_candidates(len(x)))
    assert {e["name"] for e in out["results"]} == expected
    assert out["nCandidates"] == len(expected)


def test_equation_candidates_join_the_ranking() -> None:
    x, y = _gaussian_data()
    out = scan_models(
        x,
        y,
        models=["Linear"],
        equations=[{"name": "MyGauss", "equation": "a*exp(-(x-m)^2/(2*s^2))",
                    "guesses": [1.5, 0.0, 1.0]}],
    )
    results = out["results"]
    assert results[0]["name"] == "MyGauss"
    assert results[0]["kind"] == "equation"
    assert results[0]["paramNames"] == ["a", "m", "s"]
    assert results[1]["name"] == "Linear"
    assert results[1]["deltaAICc"] > 100


# ── failure containment ──────────────────────────────────────────────────────


def test_failing_candidate_is_an_error_entry_not_an_abort() -> None:
    x, y = _gaussian_data()
    out = scan_models(
        x,
        y,
        models=["Gaussian", "No Such Model"],
        equations=[{"name": "bad", "equation": "a*(x"}],  # mismatched paren
    )
    results = out["results"]
    ok = [e for e in results if e["error"] is None]
    failed = [e for e in results if e["error"] is not None]
    assert [e["name"] for e in ok] == ["Gaussian"]
    assert {e["name"] for e in failed} == {"No Such Model", "bad"}
    # Failures sort after all successes and carry null metrics.
    assert results[: len(ok)] == ok
    for e in failed:
        assert e["AICc"] is None and e["weight"] is None and e["k"] is None
        assert isinstance(e["error"], str) and e["error"]


def test_all_candidates_failing_still_returns() -> None:
    x, y = _gaussian_data()
    out = scan_models(x, y, models=["Nope"], equations=[{"name": "b", "equation": "+"}])
    assert all(e["error"] for e in out["results"])
    assert out["nCandidates"] == 2


# ── input validation ─────────────────────────────────────────────────────────


def test_length_mismatch_raises() -> None:
    with pytest.raises(ValueError, match="same length"):
        scan_models([1, 2, 3], [1, 2])


def test_too_few_points_raises() -> None:
    with pytest.raises(ValueError, match="at least 3"):
        scan_models([1, 2], [1, 2])


def test_bad_dy_raises() -> None:
    x, y = _gaussian_data()
    with pytest.raises(ValueError, match="finite and > 0"):
        scan_models(x, y, dy=np.zeros_like(x), models=["Linear"])
    with pytest.raises(ValueError, match="same length"):
        scan_models(x, y, dy=[1.0, 2.0], models=["Linear"])


def test_dy_weights_change_the_fit_inputs_but_not_the_winner() -> None:
    x, y = _gaussian_data()
    dy = np.full_like(x, 0.05)
    out = scan_models(x, y, dy=dy, models=["Linear", "Gaussian"])
    assert out["results"][0]["name"] == "Gaussian"
    assert out["results"][0]["error"] is None


# ── progress / cancel (job-queue integration, P0.4 feedback/cancel tail) ─────


def test_progress_callback_fires_once_per_candidate_before_it_runs() -> None:
    x, y = _gaussian_data()
    calls: list[tuple[float, str]] = []
    scan_models(
        x, y, models=["Linear", "Gaussian"],
        progress_callback=lambda f, m: calls.append((f, m)),
    )
    assert len(calls) == 2
    assert calls[0] == (0.0, "Scanning 1/2: Linear")
    assert calls[1] == (0.5, "Scanning 2/2: Gaussian")


def test_progress_callback_covers_equation_candidates_too() -> None:
    x, y = _gaussian_data()
    calls: list[tuple[float, str]] = []
    scan_models(
        x, y, models=["Linear"],
        equations=[{"name": "MyGauss", "equation": "a*exp(-(x-m)^2/(2*s^2))",
                    "guesses": [1.5, 0.0, 1.0]}],
        progress_callback=lambda f, m: calls.append((f, m)),
    )
    assert calls == [(0.0, "Scanning 1/2: Linear"), (0.5, "Scanning 2/2: MyGauss")]


def test_abort_check_stops_before_the_next_candidate_runs() -> None:
    """A True abort_check drops the run entirely — no partial result, mirroring
    the DREAM job's cancel contract (JobStore marks the whole job cancelled
    once its abort flag is set, regardless of what the body returned)."""
    x, y = _gaussian_data()
    seen: list[str] = []

    def abort() -> bool:
        return len(seen) >= 1  # stop once the first candidate has been announced

    out = scan_models(
        x, y, models=["Linear", "Gaussian", "Lorentzian"],
        progress_callback=lambda f, m: seen.append(m),
        abort_check=abort,
    )
    assert seen == ["Scanning 1/3: Linear"]  # Gaussian/Lorentzian never announced
    assert out["nCandidates"] == 1
    assert out["results"][0]["name"] == "Linear"


def test_abort_check_before_any_candidate_returns_empty() -> None:
    x, y = _gaussian_data()
    out = scan_models(x, y, models=["Linear", "Gaussian"], abort_check=lambda: True)
    assert out["nCandidates"] == 0
    assert out["results"] == []


def test_progress_callback_exception_propagates_uncaught() -> None:
    """The job runner's cancel path (Job.report raising JobCancelled once its
    abort flag is set) must reach the caller unchanged — scan_models must not
    swallow or wrap it, the same contract fit_bumps relies on."""

    class _Stop(Exception):
        pass

    def raiser(fraction: float, message: str) -> None:
        raise _Stop("cancelled")

    x, y = _gaussian_data()
    with pytest.raises(_Stop):
        scan_models(x, y, models=["Linear", "Gaussian"], progress_callback=raiser)
