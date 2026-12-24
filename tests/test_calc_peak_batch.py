"""Batch peak integration across a spectra series (calc.peak_batch).

Composed from golden-tested primitives (integrate_peaks + cross_correlation),
so the tests target the batch layer's own logic: alignment sign/recovery,
per-spectrum failure isolation, matrix shapes, and validation.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.peak_batch import _shift_samples, batch_integrate_peaks

_X = np.linspace(0.0, 100.0, 501)
_DX = _X[1] - _X[0]


def _gauss(center: float, amp: float = 100.0, width: float = 4.0) -> np.ndarray:
    return amp * np.exp(-0.5 * ((_X - center) / width) ** 2) + 2.0


def test_shift_samples_direction_and_edges() -> None:
    y = np.array([1.0, 2.0, 3.0, 4.0, 5.0])
    np.testing.assert_allclose(_shift_samples(y, 2), [1.0, 1.0, 1.0, 2.0, 3.0])  # right, edge-fill
    np.testing.assert_allclose(_shift_samples(y, -2), [3.0, 4.0, 5.0, 5.0, 5.0])  # left
    np.testing.assert_allclose(_shift_samples(y, 0), y)


def test_alignment_recovers_known_shift() -> None:
    ref = _gauss(50.0)
    shifted = _shift_samples(_gauss(50.0), 8)  # delayed 8 samples
    out = batch_integrate_peaks(_X, [ref, shifted], [(40.0, 60.0)], align=True)
    assert [r["shift_samples"] for r in out["results"]] == [0, 8]
    # after alignment both peaks sit at the reference position
    positions = [r["peaks"][0]["position"] for r in out["results"]]
    assert math.isclose(positions[0], 50.0) and math.isclose(positions[1], 50.0)
    # and the aligned shifted copy integrates to the reference area (interior region)
    a0, a1 = out["area_matrix"][0][0], out["area_matrix"][1][0]
    assert math.isclose(a0, a1, rel_tol=1e-9)


def test_no_alignment_leaves_offset() -> None:
    ref = _gauss(50.0)
    shifted = _shift_samples(_gauss(50.0), 8)
    out = batch_integrate_peaks(_X, [ref, shifted], [(40.0, 60.0)], align=False)
    assert all(r["shift_samples"] == 0 for r in out["results"])
    # the un-aligned copy's peak is offset by 8 samples in x
    assert math.isclose(out["results"][1]["peaks"][0]["position"], 50.0 + 8 * _DX, rel_tol=1e-6)


def test_matrices_and_multiple_regions() -> None:
    spectra = [_gauss(30.0) + _gauss(70.0) for _ in range(4)]
    out = batch_integrate_peaks(_X, spectra, [(20.0, 40.0), (60.0, 80.0)])
    assert out["n_spectra"] == 4 and out["n_regions"] == 2
    assert len(out["area_matrix"]) == 4 and all(len(row) == 2 for row in out["area_matrix"])
    assert len(out["centroid_matrix"]) == 4 and len(out["fwhm_matrix"]) == 4
    # identical spectra -> identical rows
    np.testing.assert_allclose(out["area_matrix"][0], out["area_matrix"][3], rtol=1e-12)


def test_failure_isolation_flags_bad_spectrum() -> None:
    good = _gauss(50.0)
    bad = _gauss(50.0).copy()
    bad[(_X >= 40.0) & (_X <= 60.0)] = np.nan  # region becomes all-NaN -> integrate fails
    out = batch_integrate_peaks(_X, [good, bad, good], [(40.0, 60.0)])
    assert out["n_failed"] == 1
    assert out["results"][1]["ok"] is False and "error" in out["results"][1]
    assert out["results"][0]["ok"] and out["results"][2]["ok"]
    assert math.isnan(out["area_matrix"][1][0])  # flagged row is NaN
    assert not math.isnan(out["area_matrix"][0][0])


def test_alignment_failure_is_isolated_not_fatal() -> None:
    # a spectrum that's all-NaN can't be cross-correlated/integrated; with
    # align=True the failure must be caught per-spectrum, not abort the batch
    good = _gauss(50.0)
    bad = np.full_like(good, np.nan)
    out = batch_integrate_peaks(_X, [good, bad, good], [(40.0, 60.0)], align=True)
    assert out["n_failed"] == 1
    assert out["results"][1]["ok"] is False
    assert out["results"][0]["ok"] and out["results"][2]["ok"]


def test_labels_passthrough() -> None:
    out = batch_integrate_peaks(
        _X, [_gauss(50.0), _gauss(50.0)], [(40.0, 60.0)], labels=["300K", "10K"]
    )
    assert [r["label"] for r in out["results"]] == ["300K", "10K"]


def test_validation_errors() -> None:
    with pytest.raises(ValueError, match="at least one spectrum"):
        batch_integrate_peaks(_X, [], [(40.0, 60.0)])
    with pytest.raises(ValueError, match="at least one region"):
        batch_integrate_peaks(_X, [_gauss(50.0)], [])
    with pytest.raises(ValueError, match="reference index"):
        batch_integrate_peaks(_X, [_gauss(50.0)], [(40.0, 60.0)], reference=5)
    with pytest.raises(ValueError, match="must equal x length"):
        batch_integrate_peaks(_X, [_gauss(50.0)[:-1]], [(40.0, 60.0)])
    with pytest.raises(ValueError, match="labels length"):
        batch_integrate_peaks(_X, [_gauss(50.0)], [(40.0, 60.0)], labels=["a", "b"])


def test_per_spectrum_x_integrates_each_on_its_own_grid() -> None:
    """Datasets measured on different grids integrate on their own x (no
    resampling): a coarse and a fine copy of one peak give the same area."""
    x_fine = np.linspace(0.0, 100.0, 1001)
    x_coarse = np.linspace(10.0, 90.0, 161)
    def g(x: np.ndarray) -> np.ndarray:
        return np.asarray(100.0 * np.exp(-0.5 * ((x - 50.0) / 4.0) ** 2) + 2.0, dtype=float)
    out = batch_integrate_peaks(
        None, [g(x_fine), g(x_coarse)], [(35.0, 65.0)], xs=[x_fine, x_coarse])
    a_fine, a_coarse = (row[0] for row in out["area_matrix"])
    assert out["n_failed"] == 0
    assert math.isclose(a_fine, a_coarse, rel_tol=1e-3)


def test_per_spectrum_x_validation() -> None:
    y = _gauss(50.0)
    with pytest.raises(ValueError, match="exactly one of x or xs"):
        batch_integrate_peaks(_X, [y], [(40.0, 60.0)], xs=[_X])
    with pytest.raises(ValueError, match="exactly one of x or xs"):
        batch_integrate_peaks(None, [y], [(40.0, 60.0)])
    with pytest.raises(ValueError, match="one x array per spectrum"):
        batch_integrate_peaks(None, [y, y], [(40.0, 60.0)], xs=[_X])
    with pytest.raises(ValueError, match="spectrum 0 length"):
        batch_integrate_peaks(None, [y[:-1]], [(40.0, 60.0)], xs=[_X])
    with pytest.raises(ValueError, match="alignment needs one shared x"):
        batch_integrate_peaks(None, [y], [(40.0, 60.0)], xs=[_X], align=True)


def test_region_outside_one_spectrum_is_an_error_row() -> None:
    """A window beyond one dataset's own range fails that row only."""
    x_short = np.linspace(0.0, 30.0, 151)
    out = batch_integrate_peaks(
        None, [_gauss(50.0), 2.0 + 0.0 * x_short], [(40.0, 60.0)], xs=[_X, x_short])
    assert [r["ok"] for r in out["results"]] == [True, False]
    assert out["n_failed"] == 1


def test_one_empty_window_fails_alone_and_names_itself() -> None:
    """S14 fault 1: window 1 holds no kept points, window 2 still integrates.

    The areas are compared with numpy on the kept rows (trapezoid, no baseline).
    """
    x = np.arange(0.0, 100.0, 0.5)
    y = 100.0 * np.exp(-0.5 * ((x - 70.0) / 1.2) ** 2) + 0.1 * x + 5.0
    keep = x >= 50.0  # a data filter: the whole first window is gone
    xk, yk = x[keep], y[keep]
    out = batch_integrate_peaks(xk, [yk, yk], [(25.0, 35.0), (65.0, 75.0)], baseline="none")
    sel = (xk >= 65.0) & (xk <= 75.0)
    want = float(np.trapezoid(yk[sel], xk[sel]))
    for row in out["results"]:
        assert row["ok"] is False and row["error"].startswith("window 1 [25, 35]")
        assert "window 2" not in row["error"]
        first, second = row["peaks"]
        assert first["ok"] is False and first["n_points"] == 0 and math.isnan(first["area"])
        assert second["ok"] is True and second["n_points"] == int(sel.sum())
        assert second["area"] == pytest.approx(want, rel=1e-12)
        assert second["area_pct"] == pytest.approx(100.0)  # share of the windows that integrated
    assert out["area_matrix"][0][1] == pytest.approx(want, rel=1e-12)
    assert math.isnan(out["area_matrix"][0][0])
    assert out["results"][0]["total_area"] == pytest.approx(want, rel=1e-12)


def test_window_with_two_points_says_how_many() -> None:
    x = np.arange(0.0, 10.0, 1.0)
    out = batch_integrate_peaks(x, [x * 0 + 1.0], [(0.0, 1.0), (2.0, 8.0)], baseline="none")
    first, second = out["results"][0]["peaks"]
    assert first["ok"] is False and "only 2 kept points" in first["error"]
    assert second["ok"] is True and second["area"] == pytest.approx(6.0)


def test_all_windows_empty_has_nan_total() -> None:
    x = np.arange(0.0, 10.0, 1.0)
    out = batch_integrate_peaks(x, [x], [(20.0, 30.0)])
    assert out["results"][0]["ok"] is False and math.isnan(out["results"][0]["total_area"])


def test_dips_with_one_empty_window_keep_the_other_window() -> None:
    """Down + per-window failure together: the good window is the hand trapezoid, negative."""
    x = np.linspace(0.0, 100.0, 1001)
    y = 90.0 - 40.0 * np.exp(-((x - 30.0) ** 2) / 8.0)
    keep = (x < 60.0) | (x > 80.0)
    out = batch_integrate_peaks(
        None, [y[keep]], [(20.0, 40.0), (65.0, 75.0)], xs=[x[keep]], direction="down")
    good, empty = out["results"][0]["peaks"]
    w = (x >= 20.0) & (x <= 40.0)
    base = np.interp(x[w], [x[w][0], x[w][-1]], [y[w][0], y[w][-1]])
    assert good["ok"] and good["area"] == pytest.approx(float(np.trapezoid(y[w] - base, x[w])))
    assert good["area"] < 0 and out["results"][0]["total_area"] == pytest.approx(good["area"])
    assert not empty["ok"] and np.isnan(empty["area"]) and "window 2" in empty["error"]


@pytest.mark.parametrize(("offset", "slope", "gap"), [
    (500.0, 0.0, False), (0.0, 20.0, False), (-200.0, 0.0, False), (0.0, 0.0, True),
])
def test_alignment_finds_the_shift_on_a_baseline_or_with_a_gap(
    offset: float, slope: float, gap: bool
) -> None:
    # a flat or sloped baseline used to read shift 0 ("aligned"), and one NaN
    # cell read a shift of the whole trace
    x = np.linspace(0.0, 10.0, 1001)

    def trace(c: float) -> np.ndarray:
        return 100.0 * np.exp(-4.0 * np.log(2.0) * ((x - c) / 0.5) ** 2) + offset + slope * x

    moved = trace(3.5)
    if gap:
        moved[100] = np.nan
    out = batch_integrate_peaks(x, [trace(3.0), moved], [(1.5, 5.0)], align=True)
    assert out["results"][1]["shift_samples"] == 50
    assert out["results"][1]["peaks"][0]["ok"]
    assert out["area_matrix"][1][0] == pytest.approx(out["area_matrix"][0][0], rel=1e-6)


def _noisy(center: float | None, seed: int, amp: float = 100.0) -> np.ndarray:
    x = np.linspace(0.0, 10.0, 1001)
    y = 50.0 + np.random.default_rng(seed).normal(0.0, 1.0, x.size)
    if center is not None:
        y += amp * np.exp(-4.0 * math.log(2.0) * ((x - center) / 0.5) ** 2)
    return y


@pytest.mark.parametrize("centre,window", [(3.0, (1.5, 5.0)), (8.5, (7.5, 9.5))])
def test_a_spectrum_with_no_peak_is_not_shifted(
    centre: float, window: tuple[float, float]
) -> None:
    """The argmax over all lags of noise gave shifts of hundreds of samples,
    reported as aligned."""
    x = np.linspace(0.0, 10.0, 1001)
    for seed in range(20):
        out = batch_integrate_peaks(
            x, [_noisy(centre, seed + 100), _noisy(None, seed)], [window], align=True)
        row = out["results"][1]
        assert (row["shift_samples"], row["shift_x"], row["aligned"]) == (0, 0.0, False)
        assert "not aligned" in row["align_note"]


@pytest.mark.parametrize("amp", [3.0, 5.0, 100.0])
def test_a_weak_shifted_peak_is_still_aligned(amp: float) -> None:
    x = np.linspace(0.0, 10.0, 1001)
    out = batch_integrate_peaks(
        x, [_noisy(5.0, 100), _noisy(5.2, 1, amp)], [(4.0, 6.0)], align=True)
    row = out["results"][1]
    assert row["aligned"] is True and abs(row["shift_samples"] - 20) <= 4


def test_a_shift_beyond_the_limit_is_reported_not_applied() -> None:
    x = np.linspace(0.0, 10.0, 1001)
    out = batch_integrate_peaks(x, [_noisy(2.0, 1), _noisy(6.0, 2)], [(1.0, 3.0)], align=True)
    assert out["results"][1]["shift_samples"] == 0
    assert out["results"][1]["aligned"] is False


def test_rows_say_nothing_about_alignment_when_none_was_asked_for() -> None:
    out = batch_integrate_peaks(_X, [_gauss(50.0), _gauss(60.0)], [(40.0, 70.0)])
    assert all("aligned" not in r for r in out["results"])
