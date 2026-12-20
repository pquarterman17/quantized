"""Dips (transmittance bands): found, fitted and integrated like peaks, signs kept."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app

client = TestClient(create_app())

X = np.arange(400.0, 4000.0, 2.0)
BANDS = [(700.0, 20.0, 0.8), (1450.0, 25.0, 0.5), (2920.0, 60.0, 0.6)]


def _shape(c: float, w: float) -> np.ndarray:
    return np.exp(-4 * np.log(2) * ((X - c) / w) ** 2)


def _transmittance(offset: float = 0.95) -> np.ndarray:
    y = np.full(X.size, offset) + 1e-5 * (X - 400)
    for c, w, h in BANDS:
        y = y - h * _shape(c, w)
    return np.asarray(y + np.random.default_rng(11).normal(0, 0.002, X.size))


def _post(path: str, y: np.ndarray, **body: Any) -> dict[str, Any]:
    r = client.post(f"/api/peaks/{path}", json={"x": X.tolist(), "y": y.tolist(), **body})
    assert r.status_code == 200, r.text
    return dict(r.json())


# percent transmittance, and a curve that is negative everywhere
@pytest.mark.parametrize(("offset", "scale"), [(0.95, 1.0), (0.95, 100.0), (-3.0, 1.0)])
def test_dips_are_found_with_their_lowest_point_at_bg_plus_height(
    offset: float, scale: float
) -> None:
    y = scale * _transmittance(offset)
    found = _post("find", y, direction="down")
    assert [p["center"] for p in found["peaks"]] == pytest.approx([c for c, _, _ in BANDS], abs=4)
    for p, (_, _, h) in zip(found["peaks"], BANDS, strict=True):
        i = int(np.searchsorted(X, p["center"]))
        assert p["bg"] + p["height"] == pytest.approx(y[i], abs=1e-9 * scale)
        assert p["height"] == pytest.approx(-h * scale, rel=0.06)
        assert p["prominence"] > 0
        assert p["bg"] == pytest.approx(found["background"][i], abs=1e-9 * scale)


def test_each_dip_fits_to_its_own_depth_width_and_area() -> None:
    y = _transmittance()
    for c, w, h in BANDS:
        r = _post("fit", y, x_lo=c - 2.5 * w, x_hi=c + 2.5 * w, seed_center=c, seed_fwhm=w,
                  model="Gaussian", bounded=True, sloped=True, direction="down")
        assert r["success"], r
        assert (r["center"], r["fwhm"], r["height"]) == pytest.approx((c, w, -h), rel=0.01)
        assert r["area"] == pytest.approx(-h * w * np.sqrt(np.pi / np.log(2)) / 2, rel=0.02)
        assert r["bg"] == pytest.approx(0.95 + 1e-5 * (c - 400), abs=0.004)


def test_the_simultaneous_fit_draws_the_data_back() -> None:
    y = _transmittance()
    seeds = [{"center": c + 2, "fwhm": w * 1.2, "height": -h * 0.8} for c, w, h in BANDS]
    r = _post("fit-multi", y, peaks=seeds, model="Gaussian", bg_degree=1, direction="down")
    curve = r["bgCoeffs"][0] + r["bgCoeffs"][1] * X
    for p, (c, w, h) in zip(r["peaks"], BANDS, strict=True):
        assert (p["center"], p["fwhm"], p["height"]) == pytest.approx((c, w, -h), rel=0.01)
        curve = curve + p["height"] * _shape(p["center"], p["fwhm"])
    assert float(np.std(y - curve)) == pytest.approx(0.002, rel=0.1)
    assert r["rmse"] == pytest.approx(0.002, rel=0.1)


def test_a_seed_the_wrong_way_up_is_refused() -> None:
    body = {"x": X.tolist(), "y": _transmittance().tolist(), "direction": "down",
            "peaks": [{"center": 700, "fwhm": 20, "height": 0.8}]}
    r = client.post("/api/peaks/fit-multi", json=body)
    assert r.status_code == 422
    assert "negative" in r.json()["detail"]


def test_integration_reports_a_dip_as_negative_area() -> None:
    y = _transmittance()
    c, w, h = BANDS[0]
    r = _post("integrate", y, regions=[[c - 50, c + 50]], direction="down")
    p = r["peaks"][0]
    assert p["area"] == pytest.approx(-h * w * np.sqrt(np.pi / np.log(2)) / 2, rel=0.03)
    up = _post("integrate", y, regions=[[c - 50, c + 50]])["peaks"][0]
    assert p["area"] == pytest.approx(up["area"])
    assert (p["position"], p["fwhm"], p["height"]) == pytest.approx((c, w, -h), rel=0.04)
    assert r["total_area"] == pytest.approx(p["area"])
    assert p["area_pct"] == pytest.approx(100)


def test_a_dip_without_a_baseline_is_refused() -> None:
    body = {"x": X.tolist(), "y": _transmittance().tolist(), "regions": [[650, 750]],
            "baseline": "none", "direction": "down"}
    assert client.post("/api/peaks/integrate", json=body).status_code == 422


@pytest.mark.parametrize("direction", ["up", "down"])
def test_a_descending_axis_is_searched_like_an_ascending_one(direction: str) -> None:
    """Infrared and XPS axes run high to low; the search used to return nothing for them."""
    y = _transmittance() if direction == "down" else 1.0 - _transmittance()
    asc = _post("find", y, direction=direction)
    body = {"x": X[::-1].tolist(), "y": y[::-1].tolist(), "direction": direction}
    r = client.post("/api/peaks/find", json=body)
    assert r.status_code == 200, r.text
    desc = r.json()
    for key in ("center", "height"):
        assert [p[key] for p in desc["peaks"]] == pytest.approx([p[key] for p in asc["peaks"]])
    # the background comes back in the order the trace was sent
    assert desc["background"] == pytest.approx(asc["background"][::-1])


def test_a_band_beside_a_stronger_one_is_kept_when_asked() -> None:
    """Raman 2924 beside 2938: closer than the default 0.5 % of the axis, yet two separate bands."""
    x = np.arange(0.0, 4000.0, 1.0)
    rng = np.random.default_rng(3)
    y = 5 + 100 * np.exp(-4 * np.log(2) * ((x - 2938) / 9) ** 2)
    y = y + 70 * np.exp(-4 * np.log(2) * ((x - 2922) / 7) ** 2)
    y = y + 40 * np.exp(-4 * np.log(2) * ((x - 1400) / 12) ** 2)
    y = y + rng.normal(0, 0.2, x.size)
    plain = _centres(_post_xy("find", x, y))
    close = _centres(_post_xy("find", x, y, close_neighbours=True))
    assert not any(abs(c - 2922) < 4 for c in plain)
    assert any(abs(c - 2922) < 4 for c in close)
    assert all(any(abs(c - p) < 2 for c in close) for p in plain)  # nothing found before is lost
    typed = _post_xy("find", x, y, close_neighbours=True, min_separation=60)
    assert _centres(typed) == _centres(_post_xy("find", x, y, min_separation=60))  # typed: stands


def _post_xy(path: str, x: np.ndarray, y: np.ndarray, **body: Any) -> dict[str, Any]:
    r = client.post(f"/api/peaks/{path}", json={"x": x.tolist(), "y": y.tolist(), **body})
    assert r.status_code == 200, r.text
    return dict(r.json())


def _centres(found: dict[str, Any]) -> list[float]:
    return [float(p["center"]) for p in found["peaks"]]
