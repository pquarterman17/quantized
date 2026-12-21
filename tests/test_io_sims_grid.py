"""The depth column of a SIMS sheet: every measured point is kept.

MATLAB resampled elements with their own depths onto ``min:step:max``; that
clipped peaks and lost surface points, so it is deliberately not followed.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.calc.processing import smooth_data
from quantized.calc.sims_process import CalibrationSpec, SmoothingSpec, process_sims
from quantized.datastruct import DataStruct
from quantized.io.sims import import_sims
from quantized.sims_depths import OWN_DEPTHS_KEY, measured_masks

BX, BY = [0.0, 1.0, 2.0, 3.0, 4.0], [1e18, 2e18, 9e18, 2e18, 1e18]
OX, OY = [0.3, 1.3, 2.3, 3.3, 4.3], [5e20, 4e20, 8e20, 1e20, 2e20]


def _paired(tmp_path: Path, bx: list[float] = BX) -> DataStruct:
    rows = [f"{a},{b},{c},{d}" for a, b, c, d in zip(bx, BY, OX, OY, strict=True)]
    p = tmp_path / "paired.csv"
    head = "Depth (nm),B (atoms/cc),Depth (nm),O (atoms/cc)"
    p.write_text("\n".join([head, *rows]) + "\n", encoding="utf-8")
    return import_sims(p)


def _shared(tmp_path: Path, rows: list[str]) -> DataStruct:
    p = tmp_path / "shared.csv"
    head = "Depth (nm),B (atoms/cc),O (atoms/cc),Si (atoms/cc)"
    p.write_text("\n".join([head, *rows]) + "\n", encoding="utf-8")
    return import_sims(p)


def _col(ds: DataStruct, c: int) -> tuple[np.ndarray, np.ndarray]:
    y = np.asarray(ds.values)[:, c]
    ok = np.isfinite(y)
    return np.asarray(ds.time)[ok], y[ok]


def test_every_measured_point_survives_and_the_dose_is_exact(tmp_path: Path) -> None:
    ds = _paired(tmp_path)
    assert ds.metadata["is_paired_layout"] is True
    np.testing.assert_array_equal(ds.time, sorted(BX + OX))
    for c, (x, y) in enumerate(((BX, BY), (OX, OY))):
        xs, ys = _col(ds, c)
        np.testing.assert_array_equal(ys[np.isin(xs, x)], y)
        assert (xs[0], xs[-1]) == (x[0], x[-1])  # blank outside its own range
        assert np.trapezoid(ys, xs) == pytest.approx(np.trapezoid(y, x), rel=1e-12)
    assert len(ds.metadata["notes"]) == 1
    note = ds.metadata["notes"][0]  # says what is drawn and measured
    assert "(10)" in note and "own points only" in note


def test_same_depths_need_no_interpolation_and_no_note(tmp_path: Path) -> None:
    ds = _paired(tmp_path, bx=OX)
    np.testing.assert_array_equal(ds.time, OX)
    assert "notes" not in ds.metadata and OWN_DEPTHS_KEY not in ds.metadata


def test_a_steadily_rising_species_is_not_a_second_depth_column(tmp_path: Path) -> None:
    # Was refused ("the depth column looks corrupt"): O rises in every row.
    ds = _shared(tmp_path, [f"{i},{b},{(i + 5) * 1e20},5e22" for i, b in enumerate(BY)])
    assert ds.metadata["is_paired_layout"] is False
    assert ds.labels == ("B", "O", "Si")
    np.testing.assert_array_equal(np.asarray(ds.values)[:, 0], BY)


def test_a_blank_cell_stays_blank_and_adds_no_rows(tmp_path: Path) -> None:
    # One blank used to resample the whole table every 0.5 nm.
    ds = _shared(tmp_path, ["0,1e18,5e20,5e22", "1,,6e20,5e22", "2.5,4e18,4e20,5e22"])
    np.testing.assert_array_equal(ds.time, [0.0, 1.0, 2.5])
    np.testing.assert_array_equal(np.asarray(ds.values)[:, 0], [1e18, np.nan, 4e18])


def test_smoothing_counts_measured_points_not_interpolated_rows(tmp_path: Path) -> None:
    res = process_sims(_paired(tmp_path), smoothing=SmoothingSpec(method="moving", window=1))
    x, b = np.asarray(res.data.time), np.asarray(res.data.values)[:, 0]
    want = smooth_data(np.array(BY), method="moving", window=1)
    np.testing.assert_allclose(b[np.isin(x, BX)], want, rtol=1e-12)
    inside = x <= BX[-1]
    np.testing.assert_allclose(b[inside], np.interp(x[inside], BX, want), rtol=1e-12)
    assert not any(w["code"] == "non-uniform-grid" for w in res.warnings)  # each is even


def test_own_depths_follow_a_depth_rescale(tmp_path: Path) -> None:
    ds = _paired(tmp_path)
    scaled = process_sims(
        ds, calibration=CalibrationSpec(method="scale", scale_factor=2.0, offset=1.0)
    ).data
    before = measured_masks(ds.metadata, ds.labels, np.asarray(ds.time))
    after = measured_masks(scaled.metadata, scaled.labels, np.asarray(scaled.time))
    assert sorted(after) == [0, 1]
    for c in (0, 1):
        np.testing.assert_array_equal(after[c], before[c])


def test_a_record_that_no_longer_fits_is_ignored() -> None:
    x = np.array([0.0, 1.0, 2.0])
    assert measured_masks({}, ["B"], x) == {}
    assert measured_masks({OWN_DEPTHS_KEY: {"B": [10.0, 20.0]}}, ["B"], x) == {}
    assert measured_masks({OWN_DEPTHS_KEY: {"B": [0.0, 1.0]}}, ["B", "B"], x) == {}
    assert measured_masks({OWN_DEPTHS_KEY: "text"}, ["B"], x) == {}
    # x changed (say nm -> um by hand): two accidental hits are not a match
    many = [i / 10 for i in range(21)]
    assert measured_masks({OWN_DEPTHS_KEY: {"B": many}}, ["B"], x) == {}
    # rows deleted from the sheet: the rest still match
    kept = measured_masks({OWN_DEPTHS_KEY: {"B": [0.0, 1.0, 2.0, 3.0]}}, ["B"], x)
    np.testing.assert_array_equal(kept[0], [True, True, True])
