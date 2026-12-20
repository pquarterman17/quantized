"""A broad band is listed when the automatic width limit leaves nothing (S18 A-1).

A Gaussian 47 nm wide on 400-800 nm was "No peaks listed" because the automatic maximum
width is a tenth of the x range. The search is repeated with a wider limit only when the
automatic one lists nothing, never for a typed limit or a powder-diffraction search, and
what it lists must be a band with both flanks; curved backgrounds stay empty."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.peak_broad import find_peaks_widening
from quantized.calc.peaks import find_peaks_robust

client = TestClient(app)
X = np.linspace(400.0, 800.0, 256)
BAND = 1.5 * np.exp(-0.5 * ((X - 550.0) / 20.0) ** 2)  # FWHM 47.1


def _find(y: np.ndarray, **extra: object) -> dict:
    r = client.post("/api/peaks/find", json={"x": X.tolist(), "y": y.tolist(), **extra})
    assert r.status_code == 200, r.text
    return r.json()


def test_broad_band_listed_and_the_widening_told() -> None:
    body = _find(BAND)
    assert len(body["peaks"]) == 1
    assert body["peaks"][0]["center"] == pytest.approx(550.0, abs=2.0)
    assert body["peaks"][0]["fwhm"] == pytest.approx(47.1, abs=6.0)
    assert body["widenedWidth"] == {"from": 40.0, "to": pytest.approx(120.0)}


def test_dip_band_listed() -> None:
    body = _find(1.6 - BAND, direction="down")
    assert len(body["peaks"]) == 1 and body["peaks"][0]["height"] < 0


def test_typed_limit_and_powder_search_keep_their_limit() -> None:
    assert _find(BAND, max_width_deg=30)["peaks"] == []
    assert "widenedWidth" not in _find(BAND, max_width_deg=30)
    assert _find(BAND, strict_prominence=True)["peaks"] == []
    assert _find(BAND, max_width_deg=100)["peaks"][0]["center"] == pytest.approx(550.0, abs=2.0)


def test_an_ordinary_peak_does_not_widen() -> None:
    y = 1.0 * np.exp(-0.5 * ((X - 600.0) / 3.0) ** 2) + BAND
    body = _find(y)
    assert [p["center"] for p in body["peaks"]] == [pytest.approx(600.0, abs=2.0)]
    assert "widenedWidth" not in body


def _controls() -> dict[str, np.ndarray]:
    rng = np.random.default_rng(1)
    return {
        "line": 0.002 * (X - 400) + 0.1,
        "line+noise": 0.002 * (X - 400) + 0.1 + rng.normal(0, 0.01, X.size),
        "step+noise": np.where(X > 600, 1.0, 0.1) + rng.normal(0, 0.01, X.size),
        "noise": 1 + rng.normal(0, 0.01, X.size),
        "exponential": np.exp(-(X - 400) / 120),
        "quadratic hump": 1 - ((X - 600) / 220) ** 2,
        "one cosine": 0.5 + 0.5 * np.cos(2 * np.pi * (X - 400) / 400),
        "sigmoid": 1 / (1 + np.exp(-(X - 600) / 30)) + rng.normal(0, 0.005, X.size),
        "cubic": ((X - 600) / 200) ** 3 - (X - 600) / 200 + 0.2,
        "band half the range wide": 1.5 * np.exp(-0.5 * ((X - 600) / 85.0) ** 2),
    }


@pytest.mark.parametrize("name", list(_controls()))
def test_no_new_false_peaks_on_smooth_data(name: str) -> None:
    y = _controls()[name]
    plain, _ = find_peaks_robust(X, y, max_width_deg=0.0, waive_count_snr=10.0)
    wide, _ = find_peaks_widening(
        find_peaks_robust, X, y, None, max_width_deg=0.0, waive_count_snr=10.0
    )
    assert len(wide) == len(plain)


def test_reason_names_only_what_failed() -> None:
    dropped: list[dict] = []
    find_peaks_robust(X, BAND, max_width_deg=0.0, waive_count_snr=10.0, dropped=dropped)
    reason = dropped[0]["reason"]
    assert "is wider than the 40 allowed" in reason
    assert "samples needed" not in reason and "of the 1" not in reason
