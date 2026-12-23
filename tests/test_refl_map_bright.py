"""Bright and narrow beams, very wide beams, and dead or hot channels beside a bright ridge."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from _refl_map_sim import LAM, Truth, simulate
from _refl_map_sim_bright import films, make, parratt
from quantized.calc.refl_map_extract import MapOptions, extract_reflectivity
from quantized.calc.refl_map_strips import read_strips
from quantized.datastruct import DataStruct
from quantized.io.xrdml import import_xrdml


def _strong_beam(tmp_path: Path, **kw: Any) -> DataStruct:
    """A bright beam about one channel wide: its ridge stands far above the background even where
    the curve is faintest, on the same channels at every angle."""
    simulate(tmp_path / "s.xrdml", 3, Truth(i0=4e7, sigma_beam=0.012), dark=1.5, **kw)
    return import_xrdml(tmp_path / "s.xrdml")


def test_a_bright_narrow_ridge_is_never_taken_for_hot_channels(tmp_path: Path) -> None:
    st = read_strips(_strong_beam(tmp_path))
    assert st.bad_channels == []
    cur, det = extract_reflectivity(_strong_beam(tmp_path), MapOptions(incident_rate=4e7))
    assert det["n_points"] > 250 and det["checks"]["usable"]


def test_a_hot_channel_is_still_found_beside_a_bright_ridge(tmp_path: Path) -> None:
    st = read_strips(_strong_beam(tmp_path, hot=(60,), hot_rate=300.0))
    assert [(j, k) for j, k in st.bad_channels] == [(60, "hot")]


@pytest.mark.parametrize(
    ("film", "off", "seed", "dead"),
    [
        ("Au15Ni", 0.02, 2, None),
        ("Au15Ni", 0.0, 1, None),
        ("Au15Ni", 0.0, 6, 120),
        ("ML10", -0.015, 3, None),
        ("ML10", 0.0, 4, None),
        ("Au15Ni", -0.01, 5, None),
    ],
)
def test_bright_narrow_beam_maps(
    tmp_path: Path, film: str, off: float, seed: int, dead: int | None
) -> None:
    _, de, w = make(film, off, seed, tmp_path / "m.xrdml", dead=dead)
    ds = import_xrdml(tmp_path / "m.xrdml")
    found = [(j, k) for j, k in read_strips(ds).bad_channels]
    assert found == ([] if dead is None else [(dead, "dead")])
    cur, det = extract_reflectivity(ds, MapOptions(incident_rate=4e7, use_estimated_offset=True))
    v = np.asarray(cur.values)
    q = lambda th: 4 * math.pi / LAM * np.sin(np.radians(np.maximum(th + de, 1e-4)))  # noqa: E731
    true = np.array([float(np.sum(w * parratt(q(th), films[film]))) for th in v[:, 3]])
    rel = v[:, 0] / true - 1.0
    assert det["n_points"] > 280 and det["checks"]["usable"]
    assert abs(float(np.median(rel))) < 0.005 and float(np.max(np.abs(rel[true > 1e-4]))) < 0.05
    assert abs(det["ridge"]["theta_offset_deg"] - off) < 0.001


def test_the_beam_width_is_read_within_a_few_percent(tmp_path: Path) -> None:
    truth = Truth(i0=4e7, sigma_beam=0.0131)
    simulate(tmp_path / "w.xrdml", 1, truth)
    _, det = extract_reflectivity(import_xrdml(tmp_path / "w.xrdml"), MapOptions())
    assert det["resolution"]["sigma_theta_deg"] == pytest.approx(0.0131, rel=0.03)


def test_a_very_wide_beam_fails_and_is_not_taken_for_a_direct_beam(tmp_path: Path) -> None:
    truth = Truth(i0=1e9, sigma_beam=0.131, sample_length=1e6)  # no real direct beam
    simulate(tmp_path / "w.xrdml", 1, truth)
    _, det = extract_reflectivity(import_xrdml(tmp_path / "w.xrdml"), MapOptions())
    assert det["direct_beam"] is None
    assert det["checks"]["verdict"] == "fail"
