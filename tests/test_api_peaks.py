"""Integration tests for /api/peaks (TestClient). The detector is golden in
test_calc_peaks; here we prove the transport and that two clear Gaussian peaks
are found at the expected positions."""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.registry import import_auto
from quantized.io.xrdml import import_xrdml

client = TestClient(app)


def _two_peaks() -> tuple[list[float], list[float]]:
    x = np.linspace(0, 10, 500)
    y = (
        1.0 * np.exp(-((x - 3.0) ** 2) / 0.05)
        + 0.7 * np.exp(-((x - 6.0) ** 2) / 0.08)
        + 0.02 * np.random.default_rng(0).standard_normal(500)
    )
    return list(x), list(y)


def test_find_two_peaks() -> None:
    x, y = _two_peaks()
    resp = client.post("/api/peaks/find", json={"x": x, "y": y})
    assert resp.status_code == 200
    out = resp.json()
    centers = sorted(p["center"] for p in out["peaks"])
    assert len(centers) == 2
    assert abs(centers[0] - 3.0) < 0.1
    assert abs(centers[1] - 6.0) < 0.1
    assert len(out["background"]) == len(x)


def test_peak_fields_present() -> None:
    x, y = _two_peaks()
    out = client.post("/api/peaks/find", json={"x": x, "y": y}).json()
    p = out["peaks"][0]
    for key in ("center", "height", "fwhm", "prominence", "localSNR"):
        assert key in p
    # NaN area serializes to null at the wire boundary.
    assert p["area"] is None or isinstance(p["area"], (int, float))


def test_high_snr_threshold_finds_fewer() -> None:
    x, y = _two_peaks()
    strict = client.post(
        "/api/peaks/find", json={"x": x, "y": y, "snr_threshold": 1e6}
    ).json()
    assert len(strict["peaks"]) == 0


def test_empty_input_is_graceful() -> None:
    # No data is valid: no peaks, empty background (not a 500).
    resp = client.post("/api/peaks/find", json={"x": [], "y": []})
    assert resp.status_code == 200
    out = resp.json()
    assert out["peaks"] == []
    assert out["background"] == []


def test_xrd_strict_prominence_does_not_label_low_angle_background_ripples() -> None:
    """Regression for the La2NiO4 pattern that exposed 17 false markers <20°."""
    fixture = Path(__file__).parent / "fixtures" / "xrdml_la2nio4.xrdml"
    ds = import_xrdml(fixture)
    resp = client.post(
        "/api/peaks/find",
        json={
            "x": ds.time.tolist(),
            "y": ds.values[:, 0].tolist(),
            "strict_prominence": True,
        },
    )
    assert resp.status_code == 200
    centers = [p["center"] for p in resp.json()["peaks"]]
    assert sum(c < 20 for c in centers) <= 2
    assert any(abs(c - 24.11) < 0.05 for c in centers)
    assert any(abs(c - 31.37) < 0.05 for c in centers)


def test_xrd_strict_prominence_on_real_laboratory_pattern(corpus_dir: Path) -> None:
    """Exercise the import + API path on the file that exposed the GUI defect.

    The sibling test-data corpus is intentionally optional in CI, but this runs
    in local acceptance passes where the laboratory file is available.
    """
    path = corpus_dir / "panalytical" / "xrd" / "La2NiO4_1.xrdml"
    if not path.is_file():
        pytest.skip("La2NiO4_1.xrdml is not present in the test-data corpus")
    ds = import_auto(path)
    assert ds.metadata["technique"] == "xrd.powder"
    payload = {"x": ds.time.tolist(), "y": ds.values[:, 0].tolist()}
    legacy = client.post("/api/peaks/find", json=payload)
    strict = client.post(
        "/api/peaks/find", json={**payload, "strict_prominence": True}
    )
    assert legacy.status_code == 200
    assert strict.status_code == 200
    legacy_centers = [p["center"] for p in legacy.json()["peaks"]]
    strict_centers = [p["center"] for p in strict.json()["peaks"]]
    # The low-angle background ripples that exposed the defect were noise:
    # since the detector measures heights from the noise centre and tests
    # candidates against the smoothed-series noise (calc.peak_noise) the
    # default mode no longer labels them either, so strict can only match or
    # prune it. (Noise-free, the two modes still differ:
    # test_strict_prominence_rejects_locally_prominent_weak_peak.)
    assert len(strict_centers) <= len(legacy_centers)
    assert sum(c < 20 for c in legacy_centers) <= 2
    assert sum(c < 20 for c in strict_centers) <= 2
    assert any(abs(c - 24.11) < 0.05 for c in strict_centers)
    assert any(abs(c - 31.37) < 0.05 for c in strict_centers)


def _one_lorentzian() -> tuple[list[float], list[float]]:
    x = np.linspace(28.0, 32.0, 200)
    y = 100.0 / (1.0 + 4.0 * ((x - 30.0) / 0.4) ** 2) + 5.0
    return list(x), list(y)


def test_fit_single_peak_endpoint() -> None:
    x, y = _one_lorentzian()
    resp = client.post(
        "/api/peaks/fit",
        json={"x": x, "y": y, "x_lo": 29.0, "x_hi": 31.0, "seed_center": 30.0},
    )
    assert resp.status_code == 200
    out = resp.json()
    assert out["success"] is True
    assert abs(out["center"] - 30.0) < 1e-4
    assert out["eta"] is None  # NaN -> null for the non-PV models


def test_fit_unknown_model_rejected() -> None:
    x, y = _one_lorentzian()
    resp = client.post(
        "/api/peaks/fit",
        json={"x": x, "y": y, "x_lo": 29.0, "x_hi": 31.0, "seed_center": 30.0,
              "model": "Bogus"},
    )
    assert resp.status_code == 422


def test_fit_reports_failure_reason_without_500() -> None:
    x, y = _one_lorentzian()
    resp = client.post(
        "/api/peaks/fit",
        json={"x": x, "y": y, "x_lo": 29.99, "x_hi": 30.0, "seed_center": 30.0},
    )
    assert resp.status_code == 200
    out = resp.json()
    assert out["success"] is False
    assert out["reason"] == "window-too-narrow"


def _two_lorentzians_bg() -> tuple[list[float], list[float]]:
    x = np.linspace(10.0, 30.0, 300)
    y = (
        5.0 + 0.2 * x
        + 20.0 / (1.0 + 4.0 * ((x - 16.0) / 1.5) ** 2)
        + 12.0 / (1.0 + 4.0 * ((x - 24.0) / 2.0) ** 2)
    )
    return list(x), list(y)


def test_fit_multi_endpoint() -> None:
    x, y = _two_lorentzians_bg()
    resp = client.post(
        "/api/peaks/fit-multi",
        json={
            "x": x, "y": y, "model": "Lorentzian", "bg_degree": 1,
            "peaks": [
                {"center": 15.6, "fwhm": 1.0, "height": 18.0},
                {"center": 24.4, "fwhm": 1.0, "height": 11.0},
            ],
        },
    )
    assert resp.status_code == 200
    out = resp.json()
    assert out["nPeaks"] == 2
    assert out["R2"] > 0.99
    centers = sorted(p["center"] for p in out["peaks"])
    assert abs(centers[0] - 16.0) < 0.2
    assert abs(centers[1] - 24.0) < 0.2
    assert all(p["status"] == "fitted(global)" for p in out["peaks"])
    # The app path polishes the parity simplex and reports 1-sigma errors.
    assert out["solver"] == "nelder-mead+trf" and out["converged"] is True
    assert all("centerErr" in p and "areaErr" in p for p in out["peaks"])
    assert out["noiseSigma"] is None or out["noiseSigma"] >= 0


def test_fit_multi_polish_off_is_the_matlab_parity_fit() -> None:
    x, y = _two_lorentzians_bg()
    resp = client.post("/api/peaks/fit-multi", json={
        "x": x, "y": y, "polish": False,
        "peaks": [{"center": 15.6, "fwhm": 1.0, "height": 18.0}],
    })
    assert resp.status_code == 200
    out = resp.json()
    assert out["solver"] == "nelder-mead"
    assert "centerErr" not in out["peaks"][0]


def test_fit_multi_unknown_model_rejected() -> None:
    x, y = _two_lorentzians_bg()
    resp = client.post(
        "/api/peaks/fit-multi",
        json={"x": x, "y": y, "model": "Bogus",
              "peaks": [{"center": 16.0, "fwhm": 1.0, "height": 18.0}]},
    )
    assert resp.status_code == 422


def test_fit_multi_unknown_link_mode_rejected() -> None:
    x, y = _two_lorentzians_bg()
    resp = client.post(
        "/api/peaks/fit-multi",
        json={"x": x, "y": y, "link_mode": "Telepathy",
              "peaks": [{"center": 16.0, "fwhm": 1.0, "height": 18.0}]},
    )
    assert resp.status_code == 422


def test_fit_multi_no_peaks_rejected() -> None:
    x, y = _two_lorentzians_bg()
    resp = client.post("/api/peaks/fit-multi", json={"x": x, "y": y, "peaks": []})
    assert resp.status_code == 422


def test_integrate_roundtrip() -> None:
    import numpy as np

    x = list(np.linspace(0, 10, 500))
    y = [10.0 * float(np.exp(-0.5 * ((v - 5.0) / 0.3) ** 2)) for v in x]
    resp = client.post(
        "/api/peaks/integrate",
        json={"x": x, "y": y, "regions": [[4.0, 6.0]], "baseline": "none"},
    )
    assert resp.status_code == 200
    pk = resp.json()["peaks"][0]
    assert abs(pk["centroid"] - 5.0) < 0.01
    assert pk["area_pct"] == 100.0


def test_integrate_batch_roundtrip() -> None:
    import numpy as np

    x = np.linspace(0, 100, 401)
    def g(c: float) -> list[float]:
        return list(100.0 * np.exp(-0.5 * ((x - c) / 4.0) ** 2) + 2.0)
    resp = client.post(
        "/api/peaks/integrate-batch",
        json={"x": list(x), "spectra": [g(50.0), g(50.5), g(49.5)],
              "regions": [[40.0, 60.0]], "align": True, "labels": ["a", "b", "c"]},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["n_spectra"] == 3 and body["n_regions"] == 1
    assert len(body["area_matrix"]) == 3
    assert [r["label"] for r in body["results"]] == ["a", "b", "c"]


def test_integrate_batch_bad_reference_is_422() -> None:
    resp = client.post(
        "/api/peaks/integrate-batch",
        json={"x": [0, 1, 2, 3, 4], "spectra": [[1, 2, 3, 4, 5]],
              "regions": [[0.0, 4.0]], "reference": 9},
    )
    assert resp.status_code == 422


def test_integrate_batch_per_dataset_x_and_gaps() -> None:
    """Each dataset may carry its own x (``xs``); a null (gap) cell is dropped
    by the integrator rather than 422-ing the batch."""
    x1 = np.linspace(0, 100, 401)
    x2 = np.linspace(20, 80, 121)
    def g(x: np.ndarray) -> list[float | None]:
        return list(100.0 * np.exp(-0.5 * ((x - 50.0) / 4.0) ** 2) + 2.0)
    y2 = g(x2)
    y2[3] = None
    resp = client.post(
        "/api/peaks/integrate-batch",
        json={"xs": [list(x1), list(x2)], "spectra": [g(x1), y2],
              "regions": [[40.0, 60.0]], "labels": ["fine", "coarse"]},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["n_failed"] == 0
    a1, a2 = (row[0] for row in body["area_matrix"])
    assert abs(a1 - a2) / a1 < 5e-3


def test_integrate_batch_needs_exactly_one_x_source() -> None:
    both = client.post(
        "/api/peaks/integrate-batch",
        json={"x": [0, 1, 2, 3], "xs": [[0, 1, 2, 3]], "spectra": [[1, 2, 3, 4]],
              "regions": [[0.0, 3.0]]},
    )
    assert both.status_code == 422
    neither = client.post(
        "/api/peaks/integrate-batch",
        json={"spectra": [[1, 2, 3, 4]], "regions": [[0.0, 3.0]]},
    )
    assert neither.status_code == 422


def test_find_background_method_is_selectable() -> None:
    """The find's internal background can be the robust polynomial instead of
    the default SNIP (calc.baseline.estimate_background's two methods)."""
    x, y = _two_peaks()
    base = client.post("/api/peaks/find", json={"x": x, "y": y}).json()
    snip = client.post("/api/peaks/find", json={"x": x, "y": y, "bg_method": "snip"}).json()
    poly = client.post(
        "/api/peaks/find",
        json={"x": x, "y": y, "bg_method": "polynomial", "bg_poly_degree": 2, "bg_iterative": True},
    )
    assert poly.status_code == 200, poly.text
    assert snip == base  # the default is unchanged
    assert poly.json()["background"] != base["background"]
    centers = sorted(p["center"] for p in poly.json()["peaks"])
    assert [round(c) for c in centers] == [3, 6]


def test_find_unknown_background_method_is_422() -> None:
    x, y = _two_peaks()
    resp = client.post("/api/peaks/find", json={"x": x, "y": y, "bg_method": "als"})
    assert resp.status_code == 422


def test_fit_multi_nan_in_y_is_dropped_not_a_500() -> None:
    x, y = _two_lorentzians_bg()
    y[3] = float("nan")
    resp = client.post("/api/peaks/fit-multi", json={
        "x": x, "y": [None if v != v else v for v in y],
        "peaks": [{"center": 15.6, "fwhm": 1.0, "height": 18.0}],
    })
    assert resp.status_code in (200, 422)
    assert resp.status_code != 500


def test_integrate_batch_empty_window_fails_alone_over_the_wire() -> None:
    """S14 fault 1: window 1 is outside the kept rows, window 2 integrates; the
    error names window 1 and the integrated area equals numpy's trapezoid."""
    x = np.arange(50.0, 100.0, 0.5)
    y = 100.0 * np.exp(-0.5 * ((x - 70.0) / 1.2) ** 2) + 5.0
    resp = client.post(
        "/api/peaks/integrate-batch",
        json={"x": list(x), "spectra": [list(y)], "regions": [[25.0, 35.0], [65.0, 75.0]],
              "baseline": "none"},
    )
    assert resp.status_code == 200, resp.text
    row = resp.json()["results"][0]
    sel = (x >= 65.0) & (x <= 75.0)
    assert row["ok"] is False and row["error"].startswith("window 1 [25, 35]")
    first, second = row["peaks"]
    assert first["ok"] is False and first["n_points"] == 0 and first["area"] is None
    assert second["ok"] is True
    assert second["area"] == pytest.approx(float(np.trapezoid(y[sel], x[sel])), rel=1e-12)


def test_split_pearson_heavy_tail_area_is_a_finite_flagged_number_on_the_wire() -> None:
    x = [i * 0.025 for i in range(4001)]
    y = [100.0 * math.exp(-4.0 * math.log(2.0) * (v - 50.0) ** 2) + 3.0 * v for v in x]
    body = client.post("/api/peaks/fit", json={
        "x": x, "y": y, "x_lo": 44, "x_hi": 56, "seed_center": 50,
        "model": "Split Pearson VII", "bounded": True,
    }).json()
    assert body["area_windowed"] is True
    assert body["area"] == pytest.approx(172.15, rel=1e-3)
