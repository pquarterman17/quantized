"""Regression tests for the spectroscopy / signal-processing audit."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.baseline import baseline_modpoly
from quantized.calc.spectral import fft_filter
from quantized.datastruct import DataStruct

client = TestClient(create_app())


def test_fft_filter_refuses_flat_top() -> None:
    x = np.arange(1000) / 1000.0
    y = np.sin(2 * np.pi * 5 * x)
    with pytest.raises(ValueError, match="flat-top"):
        fft_filter(x, y, cutoff=30, window="flattop")


def test_snip_route_refuses_a_trace_with_no_positive_value() -> None:
    x = np.linspace(0, 100, 501)
    y = np.exp(-0.5 * ((x - 50) / 2) ** 2) - 5.0
    body = {"x": x.tolist(), "y": y.tolist(), "method": "snip"}
    res = client.post("/api/baseline/estimate", json=body)
    assert res.status_code == 422
    assert "SNIP" in res.json()["detail"]
    ok = client.post("/api/baseline/estimate", json={**body, "y": (y + 10).tolist()})
    assert ok.status_code == 200


@pytest.mark.parametrize("window", [0.0, -5.0])
def test_snip_route_refuses_a_non_positive_window(window: float) -> None:
    x = np.linspace(0, 100, 501)
    body = {"x": x.tolist(), "y": (x + 1).tolist(), "method": "snip", "max_window_deg": window}
    assert client.post("/api/baseline/estimate", json=body).status_code == 422


def _uneven() -> np.ndarray:
    return np.sort(np.random.default_rng(1).uniform(0.0, 10.0, 200))


@pytest.mark.parametrize("flip", [False, True])
def test_modpoly_fit_against_x_follows_uneven_x_only_when_asked(flip: bool) -> None:
    x = _uneven()[::-1] if flip else _uneven()
    y = 2.0 + 3.0 * x
    body = {"y": y.tolist(), "order": 1}
    off = client.post("/api/baseline/modpoly", json=body).json()["baseline"]
    on = client.post("/api/baseline/modpoly", json={**body, "x": x.tolist()}).json()["baseline"]
    np.testing.assert_allclose(on, y, atol=1e-8)
    assert np.abs(np.asarray(off) - y).max() > 0.5  # default: still the row number
    np.testing.assert_array_equal(off, baseline_modpoly(y, order=1)[0])


def test_modpoly_fit_against_x_on_even_x_changes_nothing() -> None:
    y = np.random.default_rng(2).normal(size=120).cumsum()
    index = baseline_modpoly(y, order=3)[0]
    for x in (np.linspace(5.0, 17.0, 120), np.linspace(17.0, 5.0, 120)):
        np.testing.assert_allclose(baseline_modpoly(y, order=3, x=x)[0], index, atol=1e-9)


@pytest.mark.parametrize(
    ("x", "why"),
    [
        ([0, 1, 2, 3, 2, 1], "one way"),
        ([0, 1, None, 3, 4, 5], "every row"),
        ([1, 1, 1, 2, 2, 2], "distinct"),
    ],
)
def test_modpoly_fit_against_x_refuses_unusable_x(x: list[float | None], why: str) -> None:
    body = {"x": x, "y": [1.0, 2.0, 1.5, 3.0, 2.5, 4.0], "order": 2}
    res = client.post("/api/baseline/modpoly", json=body)
    assert res.status_code == 422 and why in res.json()["detail"], res.text


def test_modpoly_fit_against_x_by_dataset_handle() -> None:
    x = _uneven()
    y = 2.0 + 3.0 * x
    ds = DataStruct.create(x, y[:, None], labels=["y"], units=[""])
    body = {"dataset": ds.to_dict(), "x_channel": -1, "y_channel": 0, "rows": [[0, 200]]}
    res = client.post("/api/baseline/modpoly", json={**body, "order": 1})
    assert res.status_code == 200, res.text
    np.testing.assert_allclose(res.json()["baseline"], y, atol=1e-8)


@pytest.mark.parametrize("offset", [0.0, 5.0])
@pytest.mark.parametrize(
    ("window", "blanked"),
    [("none", 0), ("hanning", 64), ("hamming", 0), ("blackman", 106)],
)
def test_fft_filter_never_returns_wrong_end_rows(
    window: str, blanked: int, offset: float
) -> None:
    """A pass-band cosine comes back unchanged on every row that has a value;
    the rows a window cannot be divided back out of are blank, not near zero."""
    t = np.arange(1000) / 1000.0
    y = offset + np.cos(2 * np.pi * 5 * t)
    out = fft_filter(t, y, cutoff=60, window=window)["yFiltered"]
    kept = np.isfinite(out)
    assert int((~kept).sum()) == blanked
    assert kept[60:940].all()
    np.testing.assert_allclose(out[kept], y[kept], atol=0.01)


def test_workbench_filter_output_with_blank_ends_can_be_processed_again() -> None:
    t = np.arange(1000) / 1000.0
    ds = DataStruct.create(t, np.cos(2 * np.pi * 5 * t)[:, None] + 5.0, labels=["y"], units=[""])
    body = {"dataset": ds.to_dict(), "operation": "filter", "channels": [0], "cutoff": [60.0]}
    res = client.post("/api/spectral/workbench", json={**body, "window": "hanning"})
    assert res.status_code == 200, res.text
    out = res.json()
    values = [row[0] for row in out["values"]]
    assert values[0] is None and values[-1] is None
    assert values[500] == pytest.approx(4.0, abs=0.01)  # cos(5 pi) + 5
    again = client.post("/api/spectral/workbench", json={**body, "dataset": out})
    assert again.status_code == 200, again.text


def test_snip_route_accepts_an_all_zero_trace() -> None:
    body = {"x": list(range(20)), "y": [0.0] * 20, "method": "snip"}
    res = client.post("/api/baseline/estimate", json=body)
    assert res.status_code == 200, res.text
    assert res.json()["baseline"] == [0.0] * 20
