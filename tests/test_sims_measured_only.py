"""SIMS measures read each element's own measured points, never the merge's filler rows.

B and O have their own depths, so the sheet holds every measured depth and fills an
element's other rows on the line between its own neighbours. A dose, a mean, a point
count and a background level taken over those rows differ from the same numbers taken
over the points the instrument measured; these tests pin the latter against numpy
on the raw pairs."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from quantized.calc.sims_compare import compare_profiles
from quantized.calc.sims_process import BackgroundSpec, process_sims
from quantized.calc.sims_region import region_measures
from quantized.datastruct import DataStruct
from quantized.io._sims_grid import paired_grid
from quantized.io.sims import import_sims
from quantized.sims_depths import measured_values

BX = np.array([0.0, 1.0, 2.0, 3.0, 4.0, 5.0])
BY = np.array([1e18, 2e18, 9e18, 2e18, 1e18, 5e17])
OX = np.array([0.4, 1.7, 2.9, 4.2, 5.1, 5.9])
OY = np.array([5e20, 4e20, 8e20, 1e20, 2e20, 3e20])


def _import(tmp_path: Path):
    rows = [f"{a},{b},{c},{d}" for a, b, c, d in zip(BX, BY, OX, OY, strict=True)]
    p = tmp_path / "paired.csv"
    p.write_text("\n".join(["Depth (nm),B (atoms/cc),Depth (nm),O (atoms/cc)", *rows]) + "\n")
    return import_sims(p)


def _own(x: np.ndarray, y: np.ndarray, lo: float, hi: float) -> tuple[np.ndarray, np.ndarray]:
    m = (x >= lo) & (x <= hi)
    return x[m], y[m]


def test_region_dose_mean_and_points_are_the_measured_ones(tmp_path: Path) -> None:
    ds = _import(tmp_path)
    res = region_measures(ds, lo=0.5, hi=4.5)
    for s, (x, y) in zip(res["species"], ((BX, BY), (OX, OY)), strict=True):
        xs, ys = _own(x, y, 0.5, 4.5)
        want = np.sum((xs[1:] - xs[:-1]) * (ys[1:] + ys[:-1]) / 2) * 1e-7  # nm -> cm
        assert s["points"] == xs.size
        assert s["blank"] == 0
        assert s["integral"] == pytest.approx(want, rel=1e-12)
        assert s["mean"] == pytest.approx(ys.mean(), rel=1e-12)
        assert (s["integrated_from"], s["integrated_to"]) == (xs[0], xs[-1])


def test_background_level_is_the_mean_of_measured_points(tmp_path: Path) -> None:
    ds = _import(tmp_path)
    res = process_sims(ds, background=BackgroundSpec(lo=3.5, hi=6.0))
    levels = res.stages[0]["levels"]
    for name, (x, y) in (("B", (BX, BY)), ("O", (OX, OY))):
        assert levels[name] == pytest.approx(_own(x, y, 3.5, 6.0)[1].mean(), rel=1e-12)


def test_a_sheet_without_a_record_counts_every_row(tmp_path: Path) -> None:
    ds = _import(tmp_path)
    meta = {k: v for k, v in ds.metadata.items() if k != "sims_own_depths"}
    values = np.asarray(ds.values)
    out, masks = measured_values(meta, list(ds.labels), np.asarray(ds.time), values)
    assert masks == {} and out is values


def test_comparison_traces_keep_their_measured_depths(tmp_path: Path) -> None:
    ds = _import(tmp_path)
    res = compare_profiles([("a.csv", ds), ("b.csv", ds)], ["B"])
    own = res.data.metadata["sims_own_depths"]
    assert set(own) == {t["label"] for t in res.traces}
    for depths in own.values():
        np.testing.assert_array_equal(depths, BX)
    for t in res.traces:
        m = region_measures(res.data, lo=0.5, hi=4.5, columns=[res.data.labels.index(t["label"])])
        assert m["species"][0]["points"] == _own(BX, BY, 0.5, 4.5)[0].size


def test_region_dose_pinned_for_the_general_tools_parity_table() -> None:
    """The SIMS window's dose of N over 1-8 nm on a merged sheet with filled and
    blank rows. The frontend's general tools (lib/simsGeneralTools.test.ts)
    must give the same number for the same table."""
    nx = np.array([0.5, 1.0, 2.5, 4.0, 6.0, 8.0, 9.0])
    ny = np.array([2e17, 1e18, 6e18, 9e18, 4e18, 1e18, 5e17])
    ox = np.array([0.0, 1.7, 3.1, 5.2, 7.4, 8.6, 10.0])
    oy = np.array([5e20, 4e20, 8e20, 1e20, 2e20, 3e20, 2e20])
    grid, cols, interpolated, _ = paired_grid([nx, ox], [ny, oy])
    # N is filled between its own depths and blank outside them.
    assert interpolated and np.isnan(cols[0, 0])
    ds = DataStruct.create(
        grid, cols, labels=["N", "O"], units=["atoms/cc", "atoms/cc"],
        metadata={"x_column_unit": "nm", "sims_own_depths": {"N": nx.tolist(), "O": ox.tolist()}},
    )
    n = region_measures(ds, lo=1.0, hi=8.0, columns=[0])["species"][0]
    assert n["points"] == 5
    assert n["integral"] == pytest.approx(3.45e19 * 1e-7, rel=1e-12)  # atoms/cc x nm -> atoms/cm^2
