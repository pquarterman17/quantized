"""A peak standing on rows left out of the scan is a ghost of an excluded line.

Excluding the core of a strong line leaves its two shoulders; the search listed one of them
as a peak (40 of 40 trials). ``peak_ghosts.drop_gap_ghosts`` removes it after the unchanged
search and says so in ``dropped`` (and so in the Find peaks "Not listed" notice). It can only
remove peaks, and a scan with no left-out rows must come out exactly as before.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _per_test_rng import per_test_rng
from quantized.app import app
from quantized.calc import peaks as peaks_mod
from quantized.calc.peak_ghosts import drop_gap_ghosts
from quantized.calc.peaks import find_peaks_robust

client = TestClient(app)
RNG = per_test_rng(57)
X = np.linspace(10.0, 90.0, 4001)
LINES = [(25.0, 300.0), (47.0, 60.0), (66.0, 900.0)]


def _scan(noise: float = 8.0) -> np.ndarray:
    s = sum(h / (1 + 4 * ((X - c) / 0.25) ** 2) for c, h in LINES)
    base = 200 + 100 * np.exp(-(X - 10) / 15)
    return np.asarray(base + s + RNG.normal(0, noise, X.size), dtype=float)


def _centers(peaks: list[dict[str, Any]]) -> list[float]:
    return sorted(round(float(p["center"]), 2) for p in peaks)


def test_the_ghost_of_an_excluded_strong_line_is_removed_and_reported() -> None:
    y = _scan()
    keep = np.abs(X - 66.0) >= 0.2  # the core of the strong line is excluded
    dropped: list[dict[str, Any]] = []
    peaks, bg = find_peaks_robust(X[keep], y[keep], resolve_neighbours=True, dropped=dropped)
    assert all(abs(c - 66.0) > 0.4 for c in _centers(peaks)), _centers(peaks)  # no shoulder at 66
    ghosts = [d for d in dropped if "left out" in d["reason"]]
    assert ghosts and abs(ghosts[0]["center"] - 66.0) < 0.5
    assert "excluded or filtered" in ghosts[0]["reason"]
    assert bg.shape == (int(keep.sum()),)
    # the lines that are there are still found
    assert any(abs(c - 25.0) < 0.15 for c in _centers(peaks))


def test_the_same_scan_without_the_exclusion_is_unchanged() -> None:
    y = _scan()
    peaks, _ = find_peaks_robust(X, y, resolve_neighbours=True)
    assert any(abs(c - 66.0) < 0.15 for c in _centers(peaks))


def _same(a: tuple[Any, ...], b: tuple[Any, ...]) -> bool:
    """Byte for byte: reprs (a NaN field equals itself there) and the background's raw bytes."""
    same = repr(a[0]) == repr(b[0]) and repr(a[2]) == repr(b[2])
    return same and a[1].tobytes() == b[1].tobytes()


def test_a_scan_without_a_gap_is_byte_identical_to_the_search_alone(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    y = _scan()
    d_with: list[dict[str, Any]] = []
    with_rule = (*find_peaks_robust(X, y, resolve_neighbours=True, dropped=d_with), d_with)
    monkeypatch.setattr(peaks_mod, "drop_gap_ghosts", lambda x, p, d: p)
    d_off: list[dict[str, Any]] = []
    without = (*find_peaks_robust(X, y, resolve_neighbours=True, dropped=d_off), d_off)
    assert _same(with_rule, without)


def test_a_scan_whose_spacing_changes_loses_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    coarse = np.arange(10.0, 30.0, 0.1)  # a coarse region, then a fine one
    fine = np.arange(30.0, 90.0, 0.02)
    x = np.concatenate([coarse, fine])
    lines = [(20.0, 500.0), (47.0, 300.0), (66.0, 900.0)]
    y = 200 + sum(h / (1 + 4 * ((x - c) / 0.4) ** 2) for c, h in lines)
    y = y + RNG.normal(0, 5.0, x.size)
    assert drop_gap_ghosts(x, [{"center": 20.0, "fwhm": 0.4, "height": 500.0}], []) == [
        {"center": 20.0, "fwhm": 0.4, "height": 500.0}
    ]
    d1: list[dict[str, Any]] = []
    p1, b1 = find_peaks_robust(x, y, dropped=d1)
    monkeypatch.setattr(peaks_mod, "drop_gap_ghosts", lambda x, p, d: p)
    d2: list[dict[str, Any]] = []
    p2, b2 = find_peaks_robust(x, y, dropped=d2)
    assert _same((p1, b1, d1), (p2, b2, d2))
    assert not [d for d in d1 if "left out" in d["reason"]]  # the rule removed nothing


def test_scattered_excluded_rows_and_a_wide_block_cost_no_real_peak() -> None:
    y = _scan()
    scattered = np.ones(X.size, dtype=bool)
    scattered[RNG.choice(X.size, 600, replace=False)] = False
    block = ~((X > 30) & (X < 38))
    for keep in (scattered, block):
        peaks, _ = find_peaks_robust(X[keep], y[keep], resolve_neighbours=True)
        base, _ = find_peaks_robust(X, y, resolve_neighbours=True)
        found = {round(c) for c in _centers(peaks)}
        assert {25, 66} <= found and {25, 66} <= {round(c) for c in _centers(base)}


def test_the_reason_reaches_the_find_xrd_notice() -> None:
    y = _scan()
    keep = np.abs(X - 66.0) >= 0.2
    r = client.post("/api/peaks/find-xrd", json={"x": X[keep].tolist(), "y": y[keep].tolist()})
    assert r.status_code == 200, r.text
    body = r.json()
    assert all(abs(p["center"] - 66.0) > 0.4 for p in body["peaks"])
    ghost = [q for q in body["rejected"] if "left out of the scan" in q["reason"]]
    assert ghost, [q["reason"] for q in body["rejected"]]
    assert ghost[0]["kind"] == "dropped" and abs(ghost[0]["center"] - 66.0) < 0.5
