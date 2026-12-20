"""A peak fit whose peak is not in the data gets a NOTE; the fit itself is not touched."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_peak_range import attach_peak_range_notes, peak_note

client = TestClient(app)


def _fit(model: str, x: list[float], y: list[float]) -> dict:
    r = client.post("/api/fitting/fit", json={"model": model, "x": x, "y": y})
    assert r.status_code == 200, r.text
    return r.json()


def test_gaussian_on_a_straight_line_gets_a_note_and_stays_converged() -> None:
    rng = np.random.default_rng(3)
    x = np.linspace(0, 10, 101)
    y = 3 + 2 * x + rng.normal(0, 0.1, x.size)
    out = _fit("Gaussian", x.tolist(), y.tolist())
    notes = out["peakRangeNotes"]
    assert {n["code"] for n in notes} <= {"peak-centre-outside-range", "peak-wider-than-range"}
    assert any("is outside the fitted range (0 to 10)" in n["text"] for n in notes)
    assert out["exitFlag"] == 1  # the optimiser converged: the note is not a failure
    assert not any("converge" in w for w in out["warnings"])
    assert len(out["params"]) == 3  # the numbers are kept


def test_a_real_peak_has_no_note() -> None:
    rng = np.random.default_rng(1)
    x = np.linspace(0, 10, 101)
    y = 40 * np.exp(-0.5 * ((x - 5) / 0.8) ** 2) + rng.normal(0, 0.5, x.size)
    out = _fit("Gaussian", x.tolist(), y.tolist())
    assert "peakRangeNotes" not in out and out["exitFlag"] != 0


def test_unknown_or_multi_centre_models_are_left_alone() -> None:
    res = {"params": [1.0, 2.0], "exitFlag": 1, "warnings": []}
    assert attach_peak_range_notes("no such model", res, [0.0, 1.0]) is res
    assert "peakRangeNotes" not in res


def test_peak_note_judges_centre_and_width() -> None:
    assert peak_note(5, 2, 0, 10) == []
    notes = peak_note(343, 120, 0, 10, peak="2")
    assert [n["code"] for n in notes] == ["peak-centre-outside-range", "peak-wider-than-range"]
    assert notes[0]["text"].startswith("The fitted peak centre (343) of peak 2 is outside")
