"""The angle offset of a detector map: unbiased on a steep curve, with an error that covers it,
and the footprint a reflected strip saw. Synthetic maps (tests/_refl_map_sim.py)."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from _refl_map_sim import Truth, simulate
from quantized.calc.footprint_beam import beam_fraction, reflected_footprint
from quantized.calc.refl_map_band import MapOptions
from quantized.calc.refl_map_extract import extract_reflectivity
from quantized.calc.refl_map_prepare import prepare_map
from quantized.calc.refl_map_resolution import band_beam
from quantized.calc.reflectivity import parratt_refl
from quantized.io.xrdml import import_xrdml

SIGMA = 0.03 / math.sqrt(12)


def _ridge(
    tmp_path: Path, seed: int, offset: float, sigma: float = SIGMA, step: float = 0.025, **kw: Any
) -> tuple[float, float]:
    """(error of the found theta offset, its stated error), deg."""
    truth = Truth(theta_offset=offset, sigma_beam=sigma)
    path = tmp_path / f"{seed}.xrdml"
    simulate(path, seed, truth, omega=np.arange(0.1, 1.6, step), **kw)
    ridge = prepare_map(import_xrdml(path), MapOptions()).ridge
    return ridge.theta_offset - offset, ridge.theta_offset_err


@pytest.mark.parametrize(
    ("offset", "sigma", "step"),
    [
        (0.015, SIGMA, 0.025),
        (-0.02, SIGMA, 0.025),
        (0.0, SIGMA, 0.025),
        (0.015, 0.006, 0.025),
        (0.015, 0.02, 0.025),
        (0.015, SIGMA, 0.01),
    ],
)
def test_the_offset_is_not_pulled_down_by_the_falling_curve(
    tmp_path: Path, offset: float, sigma: float, step: float
) -> None:
    got = [_ridge(tmp_path, seed, offset, sigma, step) for seed in (3, 4, 5)]
    miss = float(np.mean([m for m, _ in got]))
    stated = float(np.mean([e for _, e in got]))
    assert abs(miss) < 0.00025
    assert abs(miss) < stated / 2.0 + 0.00004
    assert stated < 0.0015


@pytest.mark.parametrize(
    "kw", [dict(beam="tophat"), dict(beam="asym"), dict(step=0.05), dict(layout="mesh")]
)
def test_the_stated_error_covers_what_cannot_be_removed(
    tmp_path: Path, kw: dict[str, Any]
) -> None:
    miss, stated = _ridge(tmp_path, 3, 0.015, **kw)
    assert abs(miss) <= 2.0 * stated
    assert stated < 0.002


def test_a_saved_curve_carries_the_offset_error(tmp_path: Path) -> None:
    path = tmp_path / "m.xrdml"
    simulate(path, 3, Truth(), omega=np.arange(0.1, 1.6, 0.025))
    ds = import_xrdml(path)
    applied, _ = extract_reflectivity(ds, MapOptions(use_estimated_offset=True), checks=False)
    err = applied.metadata["theta_offset_uncertainty_deg"]
    assert 0 < err < 0.001
    for opt in (MapOptions(), MapOptions(theta_offset=0.015)):
        out, _ = extract_reflectivity(ds, opt, checks=False)
        assert "theta_offset_uncertainty_deg" not in out.metadata


def test_reflected_footprint_weighs_the_beam_by_the_curve() -> None:
    """For R = exp(-k theta) and a footprint linear in theta the answer is known exactly."""
    k, sigma = 12.0, 0.01
    theta = np.arange(0.15, 0.4, 0.02)
    size: dict[str, Any] = {"beam_width": 0.1, "sample_length": 10.0}
    eps = np.linspace(-6, 6, 4001) * sigma
    g = np.exp(-0.5 * (eps / sigma) ** 2)
    at = theta[:, None] - eps[None, :]
    r = np.exp(-k * at)
    f = beam_fraction(at.ravel(), **size).reshape(at.shape)
    net = (r * f) @ g / g.sum()
    want = net / (r @ g / g.sum())
    got, unc = reflected_footprint(theta, net, sigma, **size)
    np.testing.assert_allclose(got, want, rtol=2e-4)
    np.testing.assert_allclose(unc, 0.0, atol=2e-4)
    assert np.all(got < beam_fraction(theta, **size))


def test_a_kink_in_the_curve_widens_dr_there_only() -> None:
    theta = np.arange(0.15, 0.45, 0.02)
    net = np.where(theta < 0.3, theta, theta * np.exp(-40.0 * (theta - 0.3)))
    _, unc = reflected_footprint(theta, net, 0.01, beam_width=0.1, sample_length=10.0)
    assert unc[np.abs(theta - 0.3) < 0.02].max() > 0.0012
    assert unc[theta < 0.25].max() < 0.001 and unc[theta > 0.35].max() < 0.001


def test_the_curve_fits_the_film_it_was_made_from(tmp_path: Path) -> None:
    """Noise aside, every point is the beam average of the true curve at its own angle."""
    truth = Truth()
    path = tmp_path / "m.xrdml"
    simulate(path, 3, truth, omega=np.arange(0.1, 1.6, 0.025), time=50.0)
    out, _ = extract_reflectivity(
        import_xrdml(path),
        MapOptions(
            incident_rate=truth.i0,
            footprint=True,
            beam_width=truth.beam_width,
            sample_length=truth.sample_length,
            theta_offset=truth.theta_offset,
        ),
        checks=False,
    )
    theta = np.asarray(out.values)[:, 3]
    eps = np.linspace(-5, 5, 101) * truth.sigma_beam
    g = np.exp(-0.5 * (eps / truth.sigma_beam) ** 2)
    at = np.maximum(theta[:, None] - eps[None, :], 1e-4)
    layers = np.array([[0, 0, 0, 0], [350, 38e-6, -1e-6, 6], [0, 20.1e-6, -0.45e-6, 3]], float)
    q = 4 * math.pi * np.sin(np.radians(at)) / 1.5406
    exact = parratt_refl(q.ravel(), layers).reshape(at.shape) @ g / g.sum()
    ratio = np.asarray(out.values)[:, 0] / exact
    smooth = (theta < 0.25) | (theta > 0.5)
    assert abs(float(np.median(ratio[theta < 0.6])) - 1.0) < 0.002
    assert float(np.median(np.abs(ratio[smooth & (theta < 1.0)] - 1.0))) < 0.004


def _channels(sigma: float, pixel: float, phase: float) -> tuple[np.ndarray, np.ndarray]:
    """A Gaussian beam as a detector counts it: the share per channel, ``phase`` channels off."""
    x = (np.arange(-20, 21) + phase) * pixel
    edges = np.r_[x - 0.5 * pixel, x[-1] + 0.5 * pixel]
    return x, np.diff([0.5 * math.erf(e / sigma / math.sqrt(2)) for e in edges])


@pytest.mark.parametrize("sigma", [0.00866, 0.013, 0.02, 0.03])
@pytest.mark.parametrize("phase", [0.0, 0.31])
def test_band_beam_gives_the_rays_a_band_holds(sigma: float, phase: float) -> None:
    pixel = 0.0131
    x, m = _channels(sigma, pixel, phase)
    spread, mean, share = band_beam(x, m, 6 * sigma + pixel, pixel)
    assert spread == pytest.approx(sigma, rel=0.01)
    assert abs(mean) < 2e-4 and share == pytest.approx(1.0, abs=2e-3)
    # a narrow band: whole channels, so what it holds is the Gaussian between two channel edges
    half = 1.7 * sigma
    held = x[np.abs(x) <= half]
    fine = np.linspace(held[0] - pixel / 2, held[-1] + pixel / 2, 20001)
    w = np.exp(-0.5 * (fine / sigma) ** 2)
    centre = float(np.sum(w * fine) / np.sum(w))
    true = math.sqrt(float(np.sum(w * (fine - centre) ** 2) / np.sum(w)))
    spread, mean, share = band_beam(x, m, half, pixel)
    assert spread == pytest.approx(true, rel=0.06)  # two channels at the least
    assert mean == pytest.approx(centre, abs=0.04 * pixel)
    assert share == pytest.approx(float(np.sum(m[np.abs(x) <= half])), abs=2e-3)


def test_band_beam_takes_off_what_the_background_windows_hold() -> None:
    x, m = _channels(0.02, 0.0131, 0.0)
    plain = band_beam(x, m, 0.027, 0.0131)[2]
    taken = band_beam(x, m, 0.027, 0.0131, 0.013, 0.05)[2]
    assert 0.0005 < plain - taken < 0.05


@pytest.mark.parametrize(("sigma", "step"), [(SIGMA, 0.025), (0.013, 0.017), (0.02, 0.025)])
@pytest.mark.parametrize("narrow", [False, True])
def test_dq_r_and_theta_are_those_of_the_band(
    tmp_path: Path, sigma: float, step: float, narrow: bool
) -> None:
    truth = Truth(theta_offset=-0.02, sigma_beam=sigma)
    path = tmp_path / "m.xrdml"
    simulate(path, 3, truth, omega=np.arange(0.12, 1.8, step))
    out, det = extract_reflectivity(
        import_xrdml(path),
        MapOptions(
            incident_rate=truth.i0,
            footprint=True,
            beam_width=truth.beam_width,
            sample_length=truth.sample_length,
            theta_offset=truth.theta_offset,
            band_half_width=2.0 * sigma if narrow else None,
        ),
        checks=False,
    )
    got = det["resolution"]["sigma_theta_deg"]
    # whole channels within +-2 sigma cut a Gaussian somewhere between 1.5 and 2.5 sigma
    assert (0.8 * sigma < got < 0.96 * sigma) if narrow else got == pytest.approx(sigma, rel=0.012)
    v = np.asarray(out.values)
    theta = v[:, 3]
    eps = np.linspace(-5, 5, 101) * got
    g = np.exp(-0.5 * (eps / got) ** 2)
    at = np.maximum(theta[:, None] - eps[None, :], 1e-4)
    layers = np.array([[0, 0, 0, 0], [350, 38e-6, -1e-6, 6], [0, 20.1e-6, -0.45e-6, 3]], float)
    q = 4 * math.pi * np.sin(np.radians(at)) / 1.5406
    exact = parratt_refl(q.ravel(), layers).reshape(at.shape) @ g / g.sum()
    ratio = v[:, 0] / exact
    assert abs(float(np.median(ratio[theta < 0.9])) - 1.0) < 0.01


@pytest.mark.parametrize(
    ("kw", "warns"),
    [
        (dict(), False),
        (dict(beam="asym"), True),
        (dict(bend=0.003, widen=0.3), True),
    ],
)
def test_the_offset_warning_names_what_its_error_cannot_cover(
    tmp_path: Path, kw: dict[str, Any], warns: bool
) -> None:
    for seed in (3, 100):
        path = tmp_path / f"{seed}.xrdml"
        simulate(path, seed, Truth(), omega=np.arange(0.1, 1.6, 0.025), **kw)
        _, det = extract_reflectivity(import_xrdml(path), MapOptions())
        got = [c for c in det["checks"]["checks"] if c["id"] == "angle_offset"]
        assert bool(got) == warns
        if warns:
            assert "may be off by more than its stated error" in got[0]["detail"]
