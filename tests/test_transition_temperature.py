"""Transition temperature from M(T): known answers, fail-closed cases, branches, route."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

import quantized.calc.transition_temperature as tt
from quantized.app import create_app
from quantized.calc.transition_methods import Analyzer
from quantized.calc.transition_series import prepare_series
from quantized.calc.transition_temperature import transition_temperature

TC = 120.0


def _fm(
    rng: np.random.Generator,
    *,
    noise: float = 0.005,
    step: float = 1.0,
    tail: float = 0.0,
    lo: float = 5.0,
    hi: float = 250.0,
    tc: float = TC,
) -> tuple[np.ndarray, np.ndarray]:
    t = np.arange(lo, hi + 1e-9, step)
    m = np.clip(1 - t / tc, 0, None) ** 0.5 + 0.02 + tail / t
    return t, m + rng.normal(0, noise, t.size)


def _sc(
    rng: np.random.Generator, *, tc: float = 30.0, width: float = 1.5, noise: float = 0.005
) -> tuple[np.ndarray, np.ndarray]:
    t = np.arange(2.0, 60.0, 0.4)
    s = width / 2.197  # logistic scale of a 10-90 % width
    m = -0.5 * (1 - np.tanh((t - tc) / s)) + 0.02 * (1 + 5 / t) * 0.1
    return t, m + rng.normal(0, noise, t.size)


def _row(res: dict, branch: int = 0, k: int = 0) -> dict:
    return res["branches"][branch]["results"][k]


def test_ferromagnet_steepest_slope_recovers_tc() -> None:
    t, m = _fm(np.random.default_rng(3))
    row = _row(transition_temperature(t, m, ["steepest"]))
    assert row["ok"], row["reason"]
    assert abs(row["t"] - TC) < max(3 * row["err"], 3.0)
    assert 0 < row["err"] < 10


def test_curie_tail_does_not_win() -> None:
    t, m = _fm(np.random.default_rng(4), tail=6.0)  # the 1/T tail is larger than the step at 5 K
    row = _row(transition_temperature(t, m, ["steepest"]))
    assert row["ok"], row["reason"]
    assert abs(row["t"] - TC) < 6.0


def test_antiferromagnet_peak_of_susceptibility() -> None:
    rng = np.random.default_rng(5)
    t = np.arange(3.0, 200.0, 0.5)
    tn = 60.0
    chi = np.where(
        t >= tn, (tn + 25) / (t + 25), 1 - 0.6 * np.abs(1 - t / tn) ** 1.5
    ) + 0.2 * np.exp(-t / 6)
    chi += rng.normal(0, 0.005, t.size)
    res = transition_temperature(t, chi, ["auto"])
    assert res["suggested_method"] == "chi_peak"
    row = _row(res)
    assert row["method"] == "chi_peak" and row["chosen_automatically"]
    assert abs(row["t"] - tn) < max(2 * row["err"], 2.5)


def test_superconducting_step_midpoint_and_width() -> None:
    t, m = _sc(np.random.default_rng(6))
    res = transition_temperature(t, m, ["auto"])
    assert res["suggested_method"] == "sc_step"
    row = _row(res)
    assert row["ok"], row["reason"]
    assert abs(row["t"] - 30.0) < 0.3
    assert abs(row["width"] - 1.5) < 0.3
    assert row["t90"] < row["t"] < row["t10"] <= row["onset"] + 1e-9


@pytest.mark.parametrize("method", ["steepest", "chi_peak", "fisher", "two_tangent", "sc_step"])
def test_smooth_paramagnet_gives_no_number(method: str) -> None:
    rng = np.random.default_rng(7)
    t = np.arange(2.0, 300.0, 1.0)
    m = 1.0 / (t + 5) + 0.1 + rng.normal(0, 0.002, t.size)
    row = _row(transition_temperature(t, m, [method]))
    assert not row["ok"] and row["t"] is None and row["code"] in {"edge", "none"}


def test_pure_noise_gives_no_number() -> None:
    rng = np.random.default_rng(8)
    t = np.arange(2.0, 300.0, 1.0)
    for method in ("steepest", "chi_peak"):
        assert not _row(transition_temperature(t, rng.normal(0, 1, t.size), [method]))["ok"]


def test_transition_at_the_edge_is_refused() -> None:
    t, m = _fm(np.random.default_rng(9), lo=100.0, hi=250.0, tc=104.0)
    row = _row(transition_temperature(t, m, ["steepest"]))
    assert not row["ok"] and row["code"] == "edge"


def test_two_similar_transitions_are_refused() -> None:
    rng = np.random.default_rng(10)
    t = np.arange(5.0, 300.0, 1.0)
    m = (
        0.5 * (1 - np.tanh((t - 80) / 6))
        + 0.5 * (1 - np.tanh((t - 200) / 6))
        + rng.normal(0, 0.004, t.size)
    )
    row = _row(transition_temperature(t, m, ["steepest"]))
    assert not row["ok"] and row["code"] == "two"
    assert len(row["candidates"]) == 1


def test_feature_within_the_noise_is_refused() -> None:
    rng = np.random.default_rng(11)
    t = np.arange(2.0, 300.0, 1.0)
    m = 0.02 * (1 - np.tanh((t - 150) / 5)) + rng.normal(0, 0.05, t.size)
    assert not _row(transition_temperature(t, m, ["steepest"]))["ok"]


def test_warming_and_cooling_sweeps_are_separate_rows_with_hysteresis() -> None:
    rng = np.random.default_rng(12)
    t_up, m_up = _fm(rng, tc=125.0)
    t_dn, m_dn = _fm(rng, tc=118.0)
    t = np.r_[t_up, t_dn[::-1]]
    m = np.r_[m_up, m_dn[::-1]]
    res = transition_temperature(t, m, ["steepest"])
    assert [b["direction"] for b in res["branches"]] == ["warming", "cooling"]
    up, dn = _row(res, 0), _row(res, 1)
    assert up["ok"] and dn["ok"] and up["t"] > dn["t"]
    h = res["hysteresis"][0]
    assert h["branches"] == ["warming", "cooling"]
    assert abs(h["delta"] - (up["t"] - dn["t"])) < 1e-9 and h["delta"] > 0


def test_repeated_temperatures_and_jitter_do_not_break_the_derivative() -> None:
    rng = np.random.default_rng(13)
    t, m = _fm(rng, step=1.0)
    t2 = np.repeat(t, 2) + rng.normal(0, 0.05, 2 * t.size)
    m2 = np.repeat(m, 2) + rng.normal(0, 0.003, 2 * m.size)
    res = transition_temperature(t2, m2, ["steepest"])
    assert len(res["branches"]) == 1  # jitter did not cut the sweep
    assert _row(res)["ok"] and abs(_row(res)["t"] - TC) < 6.0


def test_uneven_spacing() -> None:
    rng = np.random.default_rng(14)
    t = np.sort(rng.uniform(5, 250, 300))
    m = np.clip(1 - t / TC, 0, None) ** 0.5 + 0.02 + rng.normal(0, 0.004, t.size)
    row = _row(transition_temperature(t, m, ["steepest"]))
    assert row["ok"] and abs(row["t"] - TC) < 8.0


def test_window_never_moves_tc_by_more_than_the_stated_error() -> None:
    t, m = _fm(np.random.default_rng(15))
    base = _row(transition_temperature(t, m, ["steepest"]))
    for factor in (0.7, 1.4):
        other = _row(transition_temperature(t, m, ["steepest"], window=base["window_k"] * factor))
        assert other["ok"]
        assert abs(other["t"] - base["t"]) <= max(base["err"], other["err"]) * 1.5


def test_user_window_is_reported() -> None:
    t, m = _fm(np.random.default_rng(16))
    res = transition_temperature(t, m, ["steepest"], window=12.0)
    assert res["branches"][0]["window_auto"] is False
    assert res["branches"][0]["window_k"] == pytest.approx(12.0)


def test_input_is_not_modified_and_bad_input_is_explained() -> None:
    t, m = _fm(np.random.default_rng(17))
    t0, m0 = t.copy(), m.copy()
    transition_temperature(t, m, ["steepest"])
    assert np.array_equal(t, t0) and np.array_equal(m, m0)
    assert transition_temperature([1.0, 2.0], [1.0, 2.0])["branches"] == []
    with pytest.raises(ValueError, match="Unknown method"):
        transition_temperature(t, m, ["nonsense"])


def test_prepare_series_splits_at_the_turn_and_drops_nonfinite() -> None:
    t = np.r_[np.arange(2.0, 100.0), np.arange(100.0, 2.0, -1.0)]
    m = np.sin(t / 20)
    m[5] = np.nan
    prep = prepare_series(t, m)
    assert [b.direction for b in prep.branches] == ["warming", "cooling"]
    assert prep.n_dropped == 1
    assert all(np.all(np.diff(b.t) > 0) for b in prep.branches)


def test_route_returns_typed_rows_and_rejects_bad_input() -> None:
    t, m = _fm(np.random.default_rng(18))
    client = TestClient(create_app())
    r = client.post(
        "/api/magnetic/transition-temperature",
        json={
            "temperature": t.tolist(),
            "value": m.tolist(),
            "methods": ["steepest", "two_tangent"],
        },
    )
    assert r.status_code == 200
    body = r.json()
    rows = body["branches"][0]["results"]
    assert [x["method"] for x in rows] == ["steepest", "two_tangent"]
    assert rows[0]["ok"] and rows[0]["err"] > 0 and body["branches"][0]["curve"]["dmdt"]
    assert (
        client.post(
            "/api/magnetic/transition-temperature", json={"temperature": [1], "value": [1, 2]}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/magnetic/transition-temperature",
            json={"temperature": t.tolist(), "value": m.tolist(), "methods": ["bogus"]},
        ).status_code
        == 422
    )


def test_repeats_at_a_stop_count_once_and_too_few_stops_are_refused() -> None:
    # 14 stops, three readings at each: a paramagnet measured the way an MPMS steps in temperature
    stops = np.arange(2.0, 16.0)
    t = np.repeat(stops, 3) + np.tile([0.0, 0.004, -0.003], stops.size)
    m = 1.0 / t + 0.002 * np.random.default_rng(19).standard_normal(t.size) * 0.01
    res = transition_temperature(t, m, ["steepest", "fisher"])
    assert res["branches"][0]["n_points"] == 14 and res["branches"][0]["n_rows"] == 42
    for row in res["branches"][0]["results"]:
        assert (
            not row["ok"] and row["code"] == "few" and "14 distinct temperatures" in row["reason"]
        )


def test_real_mpms_file_peak_matches_an_independent_spline(fixtures_dir: Path) -> None:
    """mpms_mvst.dat (MPMS3 M(T) at 1 kOe) has one clear maximum near 11.5 K."""
    from scipy.interpolate import UnivariateSpline

    from quantized.io.qd import import_mpms

    ds = import_mpms(fixtures_dir / "mpms_mvst.dat")
    t, m = np.asarray(ds.time, dtype=float), np.asarray(ds.values[:, 0], dtype=float)
    res = transition_temperature(t, m, ["auto"])
    row = _row(res)
    assert res["suggested_method"] == "chi_peak" and row["ok"], row["reason"]
    d2 = m[:-2] - 2 * m[1:-1] + m[2:]
    sigma = 1.4826 * np.median(np.abs(d2 - np.median(d2))) / np.sqrt(6)
    spline = UnivariateSpline(t, m, k=4, s=t.size * sigma**2)
    grid = np.linspace(t[0] + 3, t[-1] - 3, 20000)
    independent = float(grid[np.argmax(spline(grid))])
    assert abs(row["t"] - independent) < max(2 * row["err"], 0.5)
    assert 0 < row["err"] < 1.5


def test_real_six_row_zfc_file_is_too_short_to_analyse(fixtures_dir: Path) -> None:
    from quantized.io.registry import import_auto

    ds = import_auto(fixtures_dir / "mpms_zfc_classic.dat")
    res = transition_temperature(
        np.asarray(ds.time, dtype=float), np.asarray(ds.values[:, 0], dtype=float)
    )
    assert res["branches"] == [] and any("usable rows" in n for n in res["notes"])


def test_chi_peak_error_covers_its_smoothing_bias_on_a_cusp() -> None:
    """Smoothing pulls a cusp's maximum 1-3 K toward its gentle side at 2-5 K spacing; the error
    must carry that: the true T_N lies within it for about two runs in three, not for ~none."""
    tn, hits, runs = 60.0, 0, 0
    for step in (2.0, 5.0):
        for seed in range(8):
            rng = np.random.default_rng(100 + seed)
            t = np.arange(3.0, 200.0, step)
            chi = np.where(t >= tn, (tn + 25) / (t + 25), 1 - 0.6 * np.abs(1 - t / tn) ** 1.5)
            chi = chi + 0.2 * np.exp(-t / 6) + rng.normal(0, 0.01 * np.ptp(chi), t.size)
            row = _row(transition_temperature(t, chi, ["chi_peak"]))
            if row["ok"]:
                runs += 1
                hits += abs(row["t"] - tn) <= row["err"]
    assert runs >= 12
    assert hits / runs >= 0.6, (hits, runs)


def test_window_and_bias_probes_follow_the_same_feature(monkeypatch: pytest.MonkeyPatch) -> None:
    """Re-running a method with a wider or narrower window must look for the SAME feature.

    On a curve with a peak and a dip a few kelvin apart (mpms_mvst below 20 K) the 1.4x window made
    the steepest-slope search land on another feature, and the "window sensitivity" became the
    distance between the two features: 9.8 +- 8.8 K for a rise that measures 10 +- 1 K.
    """
    calls: list[bool] = []
    inside = [False]
    real = Analyzer.locate
    real_unc = tt.uncertainty

    def spy(self: Analyzer, method: str, y: np.ndarray, h: float, near: object = None) -> object:
        if inside[0]:
            calls.append(near is not None)
        return real(self, method, y, h, near)  # type: ignore[arg-type]

    def unc(*args: object, **kwargs: object) -> object:
        inside[0] = True
        try:
            return real_unc(*args, **kwargs)  # type: ignore[arg-type]
        finally:
            inside[0] = False

    monkeypatch.setattr(Analyzer, "locate", spy)
    monkeypatch.setattr(tt, "uncertainty", unc)
    t, m = _fm(np.random.default_rng(3))
    row = transition_temperature(t, m, ["steepest"])["branches"][0]["results"][0]
    assert row["ok"] and abs(row["t"] - TC) < 5
    assert len(calls) > 80  # the bootstrap draws and the window and bias probes
    loose = calls.count(False)
    assert all(calls), f"{loose} searches in the error budget were not tied to the feature"
