"""The one X-spacing rule of the spectral routes, against tones of known frequency and amplitude.

The axes marked "gadget" are the ones the plot's FFT gadget is tested with
(``spectroscopyAudit.test.ts``): the routes must accept and refuse the same."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app

client = TestClient(create_app())
N = np.arange(1000)

UNEVEN = {
    "random sampling": np.sort(np.random.default_rng(1).uniform(0.0, 10.0, 400)),
    "a gap": np.r_[np.arange(0.0, 4.0, 0.01), np.arange(8.0, 12.0, 0.01)],
    "one missing row (gadget)": np.where(N < 500, N, N + 1) * 0.1,
    "a missing row near the start (gadget)": np.where(N < 1, N, N + 1) * 0.1,
    "a change of step (gadget)": np.array([0, 0.1, 0.2, 1.2, 2.2]),
    "a loop, sorted": np.sort(np.r_[np.linspace(0, 5, 301), np.linspace(0.003, 5.003, 301)]),
    "a row just over a fifth of a step off": N * 0.1 + 0.021 * (N == 400),
    "a clock that wanders": np.cumsum(0.01 * (1 + 0.098 * np.sin(2 * np.pi * N / 60))),
}
NEARLY_EVEN = {
    "timing jitter (gadget)": N * 0.1 + 0.002 * np.sin(N * 12.9898),
    "1/30 rounded to 3 decimals (gadget)": np.round(N / 30.0, 3),
    "0.0125 rounded to 3 decimals (gadget)": np.round(N * 12.5) / 1000.0,
    "a row just under a fifth of a step off": N * 0.1 + 0.019 * (N == 400),
    "random jitter of 0.09 step": (N + np.random.default_rng(4).uniform(-0.09, 0.09, 1000)) * 0.01,
}


def _dataset(x: np.ndarray, y: np.ndarray) -> dict[str, Any]:
    return {"time": x.tolist(), "values": [[v] for v in y.tolist()], "labels": ["A"],
            "units": ["V"], "metadata": {}}


def _run(route: str, x: np.ndarray, y: np.ndarray, **extra: Any) -> Any:
    if route == "fft":
        return client.post("/api/spectral/fft", json={"x": x.tolist(), "y": y.tolist(), **extra})
    body = {"dataset": _dataset(x, y), "operation": "fft", "channels": [0], **extra}
    return client.post("/api/spectral/workbench", json=body)


@pytest.mark.parametrize("route", ["fft", "workbench"])
@pytest.mark.parametrize("name", UNEVEN)
def test_uneven_x_is_refused_by_both_routes(name: str, route: str) -> None:
    x = UNEVEN[name]
    r = _run(route, x, np.sin(x))
    assert r.status_code == 422, name
    assert "X spacing is not uniform" in r.json()["detail"]


@pytest.mark.parametrize("flip", [False, True])
@pytest.mark.parametrize("name", NEARLY_EVEN)
def test_jittered_and_rounded_x_is_read_at_the_mean_step(name: str, flip: bool) -> None:
    x = NEARLY_EVEN[name][::-1] if flip else NEARLY_EVEN[name]
    fs = (x.size - 1) / abs(x[-1] - x[0])
    f0 = 64 * fs / 1024  # on a bin of the 1024-point transform
    y = np.sin(2 * np.pi * f0 * x)
    single = _run("fft", x, y, window="hanning")
    bench = _run("workbench", x, y, window="hanning")
    assert single.status_code == bench.status_code == 200, (single.text, bench.text)
    out, table = single.json(), bench.json()
    mag = np.asarray(out["magnitude"])
    k = int(np.argmax(mag))
    assert k == 64
    assert out["freq"][k] == pytest.approx(f0, rel=1e-9)
    assert mag[k] == pytest.approx(1.0, abs=0.02)
    # the two routes give one spectrum
    np.testing.assert_allclose(table["time"], out["freq"], rtol=1e-9)
    np.testing.assert_allclose([row[0] for row in table["values"]], mag, atol=1e-9)


@pytest.mark.parametrize("flip", [False, True])
def test_an_even_axis_is_used_as_it_is(flip: bool) -> None:
    x = np.arange(512) * 0.01
    f0 = 16 / 5.12  # on a bin
    x = x[::-1] if flip else x
    out = _run("fft", x, np.sin(2 * np.pi * f0 * x), window="none").json()
    assert out["freq"][int(np.argmax(out["magnitude"]))] == pytest.approx(f0, rel=1e-9)


def test_a_filter_on_jittered_x_keeps_the_measured_x() -> None:
    x = NEARLY_EVEN["timing jitter (gadget)"]
    y = np.sin(2 * np.pi * 0.05 * x)
    body = {"dataset": _dataset(x, y), "operation": "filter", "channels": [0],
            "filter_type": "lowpass", "cutoff": [2.0], "window": "none"}
    r = client.post("/api/spectral/workbench", json=body)
    assert r.status_code == 200, r.text
    np.testing.assert_array_equal(r.json()["time"], x)
    got = np.array([row[0] for row in r.json()["values"]])
    np.testing.assert_allclose(got[100:-100], y[100:-100], atol=0.01)


def test_resampling_still_interpolates_jittered_x() -> None:
    x = NEARLY_EVEN["random jitter of 0.09 step"]
    y = np.sin(2 * np.pi * 3.0 * x)
    ticked = _run("workbench", x, y, resample=True).json()
    even = np.linspace(x[0], x[-1], x.size)
    want = _run("workbench", even, np.interp(even, x, y)).json()
    np.testing.assert_allclose([r[0] for r in ticked["values"]], [r[0] for r in want["values"]],
                               atol=1e-12)


def test_correlation_of_two_columns_accepts_the_same_x() -> None:
    x = NEARLY_EVEN["timing jitter (gadget)"]
    left = np.exp(-((x - 40.0) ** 2) / 4.0)
    right = np.exp(-((x - 42.0) ** 2) / 4.0)
    ds, other = _dataset(x, left), _dataset(x, right)
    r = client.post("/api/spectral/workbench", json={
        "dataset": ds, "operation": "correlation", "channels": [0],
        "secondary_dataset": other, "secondary_channel": 0})
    assert r.status_code == 200, r.text
    assert abs(r.json()["metadata"]["peakLag"]) == pytest.approx(2.0, abs=0.11)
