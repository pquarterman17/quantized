"""Background subtraction fitted on chosen rows and applied to every row."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.calc.magnetometry import subtract_hysteresis_background, subtract_mag_background
from quantized.calc.magnetometry_background import (
    subtract_hysteresis_background_rows,
    subtract_mag_background_rows,
)


def _mt() -> tuple[np.ndarray, np.ndarray]:
    t = np.linspace(2.0, 300.0, 100)
    m = 2e-3 * np.exp(-t / 80.0) + 1e-6 * t + 1e-4
    m[95] += 0.02  # a spike inside the high-T tail
    return t, m


def test_mt_fit_rows_equal_the_data_with_those_rows_deleted() -> None:
    t, m = _mt()
    keep = np.ones(t.size, dtype=bool)
    keep[95] = False
    _, slope_d, icpt_d = subtract_mag_background(t[keep], m[keep])
    corrected, slope, icpt, warning = subtract_mag_background_rows(t, m, fit_rows=keep)
    assert slope == pytest.approx(slope_d, rel=1e-12)
    assert icpt == pytest.approx(icpt_d, rel=1e-12)
    assert warning == ""
    # every row is subtracted with that one line, so the output keeps all rows
    assert corrected.size == t.size
    np.testing.assert_allclose(corrected, m - (slope * t + icpt))
    assert corrected[95] == pytest.approx(0.02, abs=1e-4)  # the spike stays visible, not fitted
    # and the all-rows fit is the ~134x different one the spike used to cause
    _, slope_all, _ = subtract_mag_background(t, m)
    assert abs(slope_all) > 50 * abs(slope)


def test_no_mask_is_the_plain_function() -> None:
    t, m = _mt()
    plain, s0, i0 = subtract_mag_background(t, m)
    got, s1, i1, warning = subtract_mag_background_rows(t, m)
    np.testing.assert_array_equal(plain, got)
    assert (s0, i0) == (s1, i1)
    assert warning == ""


def test_mt_fewer_than_two_rows_in_window_is_said() -> None:
    t = np.array([1.0, 2.0, 3.0, 4.0, 100.0])
    m = 0.5 * t
    _, slope, _, warning = subtract_mag_background_rows(t, m, fit_range=(50.0, 60.0))
    assert slope == pytest.approx(0.5)  # unchanged behaviour: the whole range was fitted
    assert "fewer than 2 rows" in warning and "5 fit rows" in warning


def test_mt_mask_length_is_checked() -> None:
    with pytest.raises(ValueError, match="one entry per row"):
        subtract_mag_background_rows([1.0, 2.0, 3.0], [1.0, 2.0, 3.0], fit_rows=[True, False])


def _loop() -> tuple[np.ndarray, np.ndarray]:
    h = np.concatenate([np.linspace(-1000, 1000, 80), np.linspace(1000, -1000, 80)])
    m = np.tanh(h / 100.0) + 1e-4 * h + 0.03
    return h, m


def test_mh_fit_rows_equal_the_data_with_those_rows_deleted() -> None:
    h, m = _loop()
    m = m.copy()
    m[np.argmax(h)] += 5.0  # a glitch on a tail row
    keep = np.ones(h.size, dtype=bool)
    keep[np.argmax(h)] = False
    _, chi_d, off_d = subtract_hysteresis_background(h[keep], m[keep])
    corrected, chi, off, warning = subtract_hysteresis_background_rows(h, m, fit_rows=keep)
    assert chi == pytest.approx(chi_d, rel=1e-12)
    assert off == pytest.approx(off_d, rel=1e-12)
    assert warning == ""
    np.testing.assert_allclose(corrected, m - chi * h - off)
    assert chi == pytest.approx(1e-4, rel=0.05)


def test_mh_noop_is_said() -> None:
    h = np.array([-10.0, -5.0, 0.0, 5.0, 10.0])
    got, chi, off, warning = subtract_hysteresis_background_rows(
        h, h * 0.1, hi_fraction=0.95, min_points=4
    )
    assert (chi, off) == (0.0, 0.0)
    np.testing.assert_allclose(got, h * 0.1)
    assert "unchanged" in warning


def test_routes_carry_fit_rows_and_warning(client: TestClient) -> None:
    t, m = _mt()
    keep = [i != 95 for i in range(t.size)]
    body = {"temperature": list(t), "moment": list(m)}
    url = "/api/magnetometry/subtract-background"
    full = client.post(url, json=body).json()
    cut = client.post(url, json={**body, "fit_rows": keep}).json()
    assert len(cut["corrected"]) == t.size
    assert cut["slope"] == pytest.approx(3.0187e-7, rel=1e-3)  # numpy on the 99 kept rows
    assert full["slope"] == pytest.approx(4.0570e-5, rel=1e-3)  # numpy on all 100
    assert cut["warning"] == "" == full["warning"]
    h, mm = _loop()
    loop = {"h": list(h), "m": list(mm), "fit_rows": [True] * h.size}
    r = client.post("/api/magnetometry/subtract-hysteresis-background", json=loop)
    assert r.status_code == 200 and r.json()["warning"] == ""
    bad = client.post(url, json={**body, "fit_rows": [True]})
    assert bad.status_code == 422 or bad.status_code == 400
