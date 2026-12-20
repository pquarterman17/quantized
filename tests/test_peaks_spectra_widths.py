"""The plain peak search on axes that are not degrees, and on coarsely sampled peaks.

A fixed 10 x-unit width limit dropped almost every infrared and Raman band, and the
"four samples above half height" rule dropped tall peaks on a coarse step.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.peaks import resolve_max_width

client = TestClient(create_app())


def _gauss(x: np.ndarray, c: float, fwhm: float, h: float) -> np.ndarray:
    return h * np.exp(-4 * np.log(2) * ((x - c) / fwhm) ** 2)


def _find(x: np.ndarray, y: np.ndarray, path: str = "find", **extra: Any) -> list[float]:
    r = client.post(f"/api/peaks/{path}", json={"x": x.tolist(), "y": y.tolist(), **extra})
    assert r.status_code == 200, r.text
    return sorted(p["center"] for p in r.json()["peaks"])


def _spectrum() -> tuple[np.ndarray, np.ndarray]:
    x = np.arange(400.0, 4000.0, 2.0)
    y = _gauss(x, 700, 9, 1.0) + _gauss(x, 1450, 25, 0.6) + _gauss(x, 2920, 60, 0.8)
    return x, y + np.random.default_rng(3).normal(0, 0.004, x.size) + 0.1


@pytest.mark.parametrize("finder", ["residual", "derivative1"])
def test_bands_wider_than_ten_units_are_found_by_default(finder: str) -> None:
    x, y = _spectrum()
    assert _find(x, y, finder=finder) == pytest.approx([700, 1450, 2920], abs=4)


def test_an_explicit_limit_is_still_obeyed() -> None:
    x, y = _spectrum()
    assert _find(x, y, max_width_deg=10) == pytest.approx([700], abs=4)


def test_the_automatic_limit_never_goes_under_ten() -> None:
    assert resolve_max_width(0, 80) == 10  # a two-theta scan keeps its limit
    assert resolve_max_width(0, 3600) == 360
    assert resolve_max_width(4, 3600) == 4


def test_tall_peaks_with_three_samples_above_half_are_kept_but_a_spike_is_not() -> None:
    x = np.arange(0.0, 5.0, 0.01)
    centres = [1.0, 2.5, 4.0]
    y = 3e4 + np.random.default_rng(5).normal(0, 3e3, x.size)
    for c in centres:
        y += _gauss(x, c, 0.028, 6e5)
    y[np.searchsorted(x, 3.2)] += 6e5  # one hot sample (a cosmic ray)
    assert _find(x, y) == pytest.approx(centres, abs=0.02)


def test_the_xrd_search_reads_automatic_as_its_own_ten_degrees() -> None:
    x = np.arange(10.0, 150.0, 0.02)
    y = 200 + _gauss(x, 60, 0.2, 5000) + _gauss(x, 25, 12.5, 4000)
    y = np.random.default_rng(7).poisson(y).astype(float)
    assert _find(x, y, "find-xrd", max_width_deg=0) == _find(x, y, "find-xrd")
