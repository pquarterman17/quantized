"""Dips through the batch integration and the alignment routes."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app

client = TestClient(create_app())

X = np.arange(600.0, 1800.0, 1.0)


def _band(centre: float, width: float = 18.0, depth: float = 0.6) -> np.ndarray:
    y = 0.95 - depth * np.exp(-4 * np.log(2) * ((X - centre) / width) ** 2)
    return np.asarray(y + np.random.default_rng(int(centre)).normal(0, 0.002, X.size))


def _post(path: str, body: dict[str, Any]) -> Any:
    return client.post(f"/api/peaks/{path}", json=body)


def test_batch_integration_of_dips_is_negative_and_keeps_the_depth() -> None:
    spectra = [_band(1000.0), _band(1010.0, depth=0.4)]
    body = {"x": X.tolist(), "spectra": [s.tolist() for s in spectra], "regions": [[940, 1070]],
            "baseline": "linear", "direction": "down"}
    r = _post("integrate-batch", body)
    assert r.status_code == 200, r.text
    rows = r.json()["results"]
    first, second = (row["peaks"][0] for row in rows)
    assert first["area"] < 0 and second["area"] < 0
    assert first["height"] == pytest.approx(-0.6, rel=0.05)
    assert second["height"] == pytest.approx(-0.4, rel=0.05)
    assert second["position"] == pytest.approx(1010.0, abs=1.5)
    up = _post("integrate-batch", {**body, "direction": "up"}).json()["results"][0]["peaks"][0]
    assert first["area"] == pytest.approx(up["area"], rel=1e-9)  # same dip, same signed sum


def test_a_batch_of_dips_without_a_baseline_flags_each_row() -> None:
    body = {"x": X.tolist(), "spectra": [_band(1000.0).tolist()], "regions": [[940, 1070]],
            "baseline": "none", "direction": "down"}
    r = _post("integrate-batch", body)
    assert r.status_code == 200
    assert r.json()["n_failed"] == 1
    assert "baseline" in r.json()["results"][0]["error"]


def test_alignment_finds_the_lowest_point_of_a_dip() -> None:
    centres = [1000.0, 1012.0, 988.0]
    body = {"xs": [X.tolist()] * 3, "ys": [_band(c).tolist() for c in centres],
            "lo": 940, "hi": 1070, "direction": "down"}
    r = _post("align", body)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["ok"] == [True, True, True]
    assert out["positions"] == pytest.approx(centres, abs=1.0)
    assert out["shifts"] == pytest.approx([0.0, -12.0, 12.0], abs=1.0)


def test_alignment_of_dips_asked_as_peaks_sits_on_the_window_edge() -> None:
    body = {"xs": [X.tolist()], "ys": [_band(1000.0).tolist()], "lo": 940, "hi": 1070}
    assert _post("align", body).status_code == 422  # the highest point of a dip is its shoulder


def _model_body(direction: str, height: float) -> dict[str, Any]:
    y = _band(1000.0, depth=0.6)
    names = {"p0.center": 1000.0, "p0.height": height, "p0.fwhm": 20.0, "bg.c0": 0.95, "bg.c1": 0.0}
    return {"x": X.tolist(), "y": y.tolist(), "shapes": ["gaussian"], "background": "linear",
            "direction": direction,
            "parameters": [{"name": n, "value": v, "vary": True,
                            **({"max": 0.0} if n == "p0.height" and direction == "down" else {})}
                           for n, v in names.items()]}


def test_the_model_fit_reaches_a_dip_with_a_negative_height() -> None:
    r = _post("model-fit", _model_body("down", -0.4))
    assert r.status_code == 200, r.text
    out = r.json()
    peak = out["peaks"][0]
    assert peak["height"] == pytest.approx(-0.6, rel=0.02)
    assert peak["area"] < 0
    assert not any("dip" in w for w in out["warnings"])


def test_the_dip_warning_follows_the_direction_asked_for() -> None:
    assert any("dip" in w for w in _post("model-fit", _model_body("up", -0.4)).json()["warnings"])
    bump = _model_body("down", 0.5)
    bump["y"] = (1.0 - np.asarray(bump["y"])).tolist()  # the same band turned into a peak
    for p in bump["parameters"]:
        p.pop("max", None)
    warned = _post("model-fit", bump).json()["warnings"]
    assert any("positive height" in w for w in warned)
