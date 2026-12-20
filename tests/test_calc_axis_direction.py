"""Reversing the arrays must not change what the peak tools find.

An infrared, Raman or XPS file is often stored high to low in x. Every calc function that
takes a step or a direction from x is run here on the same spectrum stored ascending and
reversed (unequal steps, an absorbance trace and a transmittance trace), and the results
are compared: peaks, dips, widths, areas, baselines and fits agree, and the arrays handed
back (backgrounds, curves) are in the order of the input.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest

from quantized.calc.baseline import (
    baseline_als,
    baseline_modpoly,
    baseline_rolling_ball,
    estimate_background,
)
from quantized.calc.peak_align import align_spectra
from quantized.calc.peak_batch import batch_integrate_peaks
from quantized.calc.peak_derivative import find_peaks_derivative
from quantized.calc.peak_dips import (
    find_directed,
    fit_directed,
    flip_seeds,
    integrate_directed,
)
from quantized.calc.peak_fit import fit_single_peak
from quantized.calc.peak_integrate import integrate_peaks, integrate_windows
from quantized.calc.peak_model_fit import fit_peak_model
from quantized.calc.peak_multifit import fit_multi_peak
from quantized.calc.peak_neighbours import find_peaks_close
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.peaks import find_peaks_robust

BANDS = [(3000.0, 40.0, 0.5), (2100.0, 25.0, 0.3), (1650.0, 15.0, 0.9), (1100.0, 30.0, 0.6)]


def _grid() -> np.ndarray:
    # unequal steps: a fine stretch in the middle, a coarse one at both ends
    return np.unique(np.concatenate([
        np.arange(500.0, 1400.0, 2.0), np.arange(1400.0, 2400.0, 1.0),
        np.arange(2400.0, 4000.0, 3.0),
    ]))


def _absorbance() -> tuple[np.ndarray, np.ndarray]:
    x = _grid()
    y = 0.05 + 2e-5 * (4000.0 - x)
    for c, w, a in BANDS:
        y = y + a / (1.0 + ((x - c) / w) ** 2)
    rng = np.random.default_rng(7)
    return x, y + rng.normal(0.0, 0.002, x.size)


def _transmittance() -> tuple[np.ndarray, np.ndarray]:
    x, a = _absorbance()
    return x, 100.0 * (1.0 - a / 1.5)  # bands stay Lorentzian, pointing down


DATA: dict[str, Callable[[], tuple[np.ndarray, np.ndarray]]] = {
    "absorbance": _absorbance, "transmittance": _transmittance,
}


def _sorted_peaks(peaks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(peaks, key=lambda p: p["center"])


def _same(a: Any, b: Any, path: str = "") -> None:
    """Deep comparison: numbers to 1e-6 relative, NaN equal to NaN."""
    if isinstance(a, dict):
        assert set(a) == set(b), path
        for k in a:
            _same(a[k], b[k], f"{path}.{k}")
    elif isinstance(a, (list, tuple)):
        assert len(a) == len(b), f"{path}: {len(a)} vs {len(b)}"
        for i, (p, q) in enumerate(zip(a, b, strict=True)):
            _same(p, q, f"{path}[{i}]")
    elif isinstance(a, np.ndarray):
        np.testing.assert_allclose(a, b, rtol=1e-6, atol=1e-9, err_msg=path)
    elif isinstance(a, float) and isinstance(b, (float, int)):
        if np.isnan(a):
            assert np.isnan(b), path
        else:
            assert b == pytest.approx(a, rel=1e-6, abs=1e-9), path
    else:
        assert a == b, path


def _both(x: np.ndarray, y: np.ndarray) -> list[tuple[str, np.ndarray, np.ndarray]]:
    return [("asc", x, y), ("desc", x[::-1].copy(), y[::-1].copy())]


@pytest.fixture(params=sorted(DATA))
def trace(request: pytest.FixtureRequest) -> tuple[str, np.ndarray, np.ndarray]:
    x, y = DATA[request.param]()
    return request.param, x, y


AUTO = {"max_width_deg": 0.0}  # the panel's default: automatic maximum width


def _finder_cases() -> dict[str, Callable[..., Any]]:
    return {
        "robust": lambda x, y, d: find_directed(find_peaks_robust, x, y, d, **AUTO),
        "close": lambda x, y, d: find_directed(find_peaks_close, x, y, d, **AUTO),
        "derivative1": lambda x, y, d: find_directed(
            find_peaks_derivative, x, y, d, order=1, **AUTO),
        "derivative2": lambda x, y, d: find_directed(
            find_peaks_derivative, x, y, d, order=2, **AUTO),
    }


@pytest.mark.parametrize("finder", sorted(_finder_cases()))
def test_directed_finders_agree(finder: str, trace: tuple[str, np.ndarray, np.ndarray]) -> None:
    name, x, y = trace
    direction = "down" if name == "transmittance" else "up"
    fn = _finder_cases()[finder]
    (_, xa, ya), (_, xd, yd) = _both(x, y)
    pa, bga = fn(xa, ya, direction)
    pd, bgd = fn(xd, yd, direction)
    assert len(pa) >= 3, "the test spectrum must have bands to find"
    _same(_sorted_peaks(pa), _sorted_peaks(pd))
    # the background comes back in the order of the input
    np.testing.assert_allclose(bgd, bga[::-1], rtol=1e-6, atol=1e-9)


@pytest.mark.parametrize("finder", [find_peaks_robust, find_peaks_close])
def test_bare_finders_agree(finder: Callable[..., Any]) -> None:
    """Callers that reach the finders without the directed wrapper (the Python API)."""
    x, y = _absorbance()
    pa, bga = finder(x, y, **AUTO)
    pd, bgd = finder(x[::-1].copy(), y[::-1].copy(), **AUTO)
    assert len(pa) >= 3
    _same(_sorted_peaks(pa), _sorted_peaks(pd))
    np.testing.assert_allclose(bgd, bga[::-1], rtol=1e-6, atol=1e-9)


def test_xrd_finder_agrees() -> None:
    x, y = _absorbance()
    pa, bga, ra = find_xrd_peaks(x, y, **AUTO)
    pd, bgd, rd = find_xrd_peaks(x[::-1].copy(), y[::-1].copy(), **AUTO)
    assert len(pa) >= 3
    _same(_sorted_peaks(pa), _sorted_peaks(pd))
    np.testing.assert_allclose(bgd, bga[::-1], rtol=1e-6, atol=1e-9)
    assert len(ra) == len(rd)


@pytest.mark.parametrize(
    "kw", [
        {"method": "snip"}, {"method": "polynomial"},
        {"method": "polynomial", "iterative": True}, {"method": "snip", "iterative": True},
    ],
)
def test_estimate_background_agrees(kw: dict[str, Any]) -> None:
    x, y = _absorbance()
    a = estimate_background(x, y, **kw)
    d = estimate_background(x[::-1].copy(), y[::-1].copy(), **kw)
    assert not np.allclose(a, y), "the background must not just be the trace"
    np.testing.assert_allclose(d, a[::-1], rtol=1e-6, atol=1e-9)


@pytest.mark.parametrize("baseline", ["linear", "none", "tangent"])
@pytest.mark.parametrize("fn", [integrate_peaks, integrate_windows])
def test_integration_agrees(
    fn: Callable[..., Any], baseline: str, trace: tuple[str, np.ndarray, np.ndarray]
) -> None:
    name, x, y = trace
    direction = "down" if name == "transmittance" else "up"
    regions = [(2600.0, 3400.0), (1900.0, 2300.0)]
    if baseline == "none" and direction == "down":
        pytest.skip("a dip is measured from a baseline")
    out = []
    for _, xx, yy in _both(x, y):
        if fn is integrate_peaks:
            out.append(integrate_directed(fn, xx, yy, regions, baseline=baseline,
                                          direction=direction))
        else:
            out.append(integrate_directed(fn, xx, yy, regions, baseline=baseline,
                                          direction=direction))
    _same(out[0], out[1])


@pytest.mark.parametrize("direction", ["up", "down"])
@pytest.mark.parametrize("with_find_background", [False, True])
def test_single_fit_agrees(direction: str, with_find_background: bool) -> None:
    """The fit of a found peak, with the background the finder handed back (as the panel does)."""
    x, y = _absorbance() if direction == "up" else _transmittance()
    out = []
    for _, xx, yy in _both(x, y):
        bg = None
        if with_find_background:
            _, bg = find_directed(find_peaks_robust, xx, yy, direction, **AUTO)
        out.append(fit_directed(
            fit_single_peak, xx, yy, 2700.0, 3300.0, direction=direction, snip_bg=bg,
            seed_center=3000.0, seed_fwhm=80.0, bounded=True, sloped=True,
        ))
    assert out[0]["success"] and out[1]["success"]
    assert (out[0]["height"] > 0) is (direction == "up")
    for key in ("center", "fwhm", "height", "bg", "area"):
        assert out[1][key] == pytest.approx(out[0][key], rel=1e-4), key
    assert out[1]["window"] == out[0]["window"]


@pytest.mark.parametrize("direction", ["up", "down"])
def test_multi_fit_agrees(direction: str) -> None:
    x, y = _absorbance() if direction == "up" else _transmittance()
    sign = 1.0 if direction == "up" else -100.0 / 1.5
    seeds = [
        {"center": 3000.0, "fwhm": 80.0, "height": 0.5 * sign},
        {"center": 2100.0, "fwhm": 60.0, "height": 0.3 * sign},
    ]
    out = []
    for _, xx, yy in _both(x, y):
        sel = (xx > 1700) & (xx < 3600)
        out.append(fit_directed(
            fit_multi_peak, xx[sel], yy[sel], flip_seeds(seeds, direction), direction=direction))
    assert out[0]["converged"] == out[1]["converged"]
    for key in ("R2", "rmse"):
        assert out[1][key] == pytest.approx(out[0][key], rel=1e-4), key
    np.testing.assert_allclose(out[1]["bgCoeffs"], out[0]["bgCoeffs"], rtol=1e-4, atol=1e-9)
    for p, q in zip(_sorted_peaks(out[0]["peaks"]), _sorted_peaks(out[1]["peaks"]), strict=True):
        for key in ("center", "fwhm", "height", "area"):
            assert q[key] == pytest.approx(p[key], rel=1e-4, abs=1e-6), key


def test_batch_integration_agrees() -> None:
    x, y = _absorbance()
    spectra = [y, 0.5 * y]
    regions = [(2600.0, 3400.0)]
    a = batch_integrate_peaks(x, spectra, regions)
    d = batch_integrate_peaks(x[::-1].copy(), [s[::-1].copy() for s in spectra], regions)
    _same(a["results"], d["results"])


def test_batch_alignment_shift_has_one_sign() -> None:
    """The x shift of an aligned spectrum is the same number whichever way x is stored."""
    x, y = _absorbance()
    sh = np.interp(x - 4.0, x, y)  # the same spectrum moved 4 cm-1 up
    a = batch_integrate_peaks(x, [y, sh], [(2600.0, 3400.0)], align=True)
    d = batch_integrate_peaks(
        x[::-1].copy(), [y[::-1].copy(), sh[::-1].copy()], [(2600.0, 3400.0)], align=True)
    sa = [r["shift_x"] for r in a["results"]]
    sd = [r["shift_x"] for r in d["results"]]
    assert sd == pytest.approx(sa, abs=1e-9)


@pytest.mark.parametrize("fn", [
    lambda y: baseline_als(y)[0] if isinstance(baseline_als(y), tuple) else baseline_als(y),
    lambda y: baseline_rolling_ball(y)[0],
    lambda y: baseline_modpoly(y)[0],
])
def test_index_baselines_are_reversible(fn: Callable[..., Any]) -> None:
    """Baselines over the sample index have no x: reversing the trace reverses the baseline."""
    _, y = _absorbance()
    np.testing.assert_allclose(fn(y[::-1].copy()), fn(y)[::-1], rtol=1e-4, atol=1e-6)


@pytest.mark.parametrize("direction", ["up", "down"])
def test_model_fit_agrees(direction: str) -> None:
    x, y = _absorbance() if direction == "up" else _transmittance()
    up = direction == "up"
    start = {
        "p0.center": 3000.0, "p0.height": 0.5 if up else -33.0, "p0.fwhm": 80.0,
        "bg.c0": 0.07 if up else 97.0, "bg.c1": 0.0,
    }
    out = []
    for _, xx, yy in _both(x, y):
        params = [{"name": n, "value": v, "vary": True} for n, v in start.items()]
        out.append(fit_peak_model(xx, yy, ["lorentzian"], params, x_min=2500.0, x_max=3500.0,
                                  bg_x_ref=3000.0, direction=direction))
    va = {p["name"]: p["value"] for p in out[0]["parameters"]}
    vd = {p["name"]: p["value"] for p in out[1]["parameters"]}
    assert abs(va["p0.center"] - 3000.0) < 5.0, "the fit must find the band"
    for k, v in va.items():
        assert vd[k] == pytest.approx(v, rel=1e-4, abs=1e-6), k


def test_alignment_positions_and_shifts_agree() -> None:
    x, y = _absorbance()
    shifted = np.interp(x - 4.0, x, y)
    a = align_spectra([x, x], [y, shifted], 2800.0, 3200.0)
    xd = x[::-1].copy()
    d = align_spectra([xd, xd], [y[::-1].copy(), shifted[::-1].copy()], 2800.0, 3200.0)
    assert abs(a["shifts"][1]) > 1.0
    np.testing.assert_allclose(d["shifts"], a["shifts"], atol=1e-9)
    np.testing.assert_allclose(d["positions"], a["positions"], atol=1e-9)
