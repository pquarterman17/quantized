"""canSAS detector pixels without a position (io/_cansas_pixels.py) and the
gap mask of a regridded detector image (calc/map_gaps.py)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import h5py
import numpy as np
import pytest

from quantized.calc.map import map_from_datastruct
from quantized.io.registry import import_auto, import_auto_sheets


def _write(path: Path, qx: np.ndarray, qy: np.ndarray, shadow: np.ndarray | None = None) -> Path:
    ny, nx = qx.shape
    z = np.arange(ny * nx, dtype=float).reshape(ny, nx) + 1.0
    with h5py.File(path, "w") as f:
        g = f.create_group("sasentry1/sasdata")
        g.attrs["canSAS_class"] = "SASdata"
        g.attrs["signal"] = "I"
        g.attrs["I_axes"] = "Q,Q"
        d = g.create_dataset("I", data=z)
        d.attrs["units"] = "1/cm"
        q = g.create_dataset("Q", data=np.stack([qx, qy]))
        q.attrs["units"] = "1/angstrom"
        g.create_dataset("ShadowFactor", data=np.ones((ny, nx)) if shadow is None else shadow)
    return path


def _grid(ny: int, nx: int) -> tuple[np.ndarray, np.ndarray]:
    return np.meshgrid(np.linspace(0.1, 0.5, nx), np.linspace(0.1, 0.4, ny), indexing="xy")


def test_unpositioned_columns_are_cropped_and_counted(tmp_path: Path) -> None:
    qx, qy = _grid(4, 8)
    qx[:, 5:] = 0.0
    qy[:, 5:] = 0.0
    ds = import_auto(_write(tmp_path / "a.h5", qx, qy, shadow=np.zeros((4, 8))))
    assert ds.metadata["map_shape"] == [4, 5] and ds.values.shape[0] == 20
    assert ds.metadata["q_unpositioned_pixels"] == 12
    assert np.isfinite(ds.values[:, :2]).all() and (ds.values[:, 0] > 0).all()
    note = next(n for n in ds.metadata["notes"] if "no Q in the file" in n)
    assert "12 of 32 pixels have no Q in the file" in note
    assert "12 of them have counts" in note and "columns 5-7" in note and "4 x 5" in note


def test_the_note_counts_pixels_with_counts_separately(tmp_path: Path) -> None:
    """Unpositioned pixels are not all counted pixels: only I > 0 ones are."""
    qx, qy = _grid(4, 8)
    qx[:, 5:] = 0.0
    qy[:, 5:] = 0.0
    p = _write(tmp_path / "cz.h5", qx, qy)
    with h5py.File(p, "a") as f:
        i = f["sasentry1/sasdata/I"]
        data = i[()]
        data[:, 5:] = 0.0
        data[0, 6] = 7.0
        i[...] = data
    ds = import_auto(p)
    assert ds.metadata["q_unpositioned_pixels"] == 12
    assert ds.metadata["q_unpositioned_with_counts"] == 1
    note = next(n for n in ds.metadata["notes"] if "no Q in the file" in n)
    assert "12 of 32 pixels have no Q" in note and "1 of them have counts" in note


def test_one_pixel_at_the_origin_is_a_legal_beam_centre(tmp_path: Path) -> None:
    qx, qy = _grid(4, 5)
    qx[1, 1], qy[1, 1] = 0.0, 0.0
    ds = import_auto(_write(tmp_path / "b.h5", qx, qy))
    assert ds.values.shape[0] == 20 and "q_unpositioned_pixels" not in ds.metadata


def test_shadow_factor_zero_alone_drops_nothing(tmp_path: Path) -> None:
    qx, qy = _grid(4, 5)
    ds = import_auto(_write(tmp_path / "c.h5", qx, qy, shadow=np.zeros((4, 5))))
    assert ds.values.shape[0] == 20


def test_non_finite_q_counts_as_no_position(tmp_path: Path) -> None:
    qx, qy = _grid(4, 5)
    qx[:, 0] = np.nan
    ds = import_auto(_write(tmp_path / "d.h5", qx, qy))
    assert ds.metadata["map_shape"] == [4, 4] and ds.metadata["q_unpositioned_pixels"] == 4


def test_scattered_unpositioned_pixels_are_kept_with_blank_q(tmp_path: Path) -> None:
    qx, qy = _grid(5, 6)
    qx[1, 2] = qy[1, 2] = qx[3, 4] = qy[3, 4] = 0.0  # no full block remains
    ds = import_auto(_write(tmp_path / "e.h5", qx, qy))
    assert ds.values.shape[0] == 30 and ds.metadata["q_unpositioned_pixels"] == 2
    assert int(np.isnan(ds.values[:, 0]).sum()) == 2
    assert ds.values[:, 2].tolist() == list(np.arange(1.0, 31.0))  # counts kept
    assert any("kept with a blank Q" in n for n in ds.metadata["notes"])
    m = map_from_datastruct(ds, "Qx", "Qy", "Intensity")  # the regridder skips blanks
    assert np.isfinite(m.z_grid).any()


def test_nothing_positioned_is_refused_into_the_fallback(tmp_path: Path) -> None:
    z = np.zeros((3, 3))
    ds = import_auto(_write(tmp_path / "f.h5", z, z))
    assert "cansas" not in ds.metadata
    assert any("no pixel has a position" in n for n in ds.metadata["notes"])


def test_regular_note_gives_the_actual_deviation(tmp_path: Path) -> None:
    qx, qy = _grid(6, 8)
    pitch = qx[0, 1] - qx[0, 0]
    qx = qx + 0.3 * pitch * np.linspace(-1, 1, 6)[:, None]
    ds = import_auto(_write(tmp_path / "g.h5", qx, qy))
    dev = ds.metadata["q_grid_max_deviation_pixels"]
    assert any(f"up to {dev:.2f} pixel from the axis shown" in n for n in ds.metadata["notes"])


def test_gap_mask_blanks_the_hole_between_two_clusters(tmp_path: Path) -> None:
    """Two pixel blocks, far apart, on a curved grid: the cells between them are
    NaN, not interpolation streaks; cells over the blocks are filled."""
    n = 8
    a, b = np.meshgrid(np.arange(n, dtype=float), np.arange(n, dtype=float))
    qx = np.concatenate([0.01 * a + 0.002 * b**2, 0.01 * a + 0.002 * b**2 + 2.0], axis=0)
    qy = np.concatenate([0.01 * b, 0.01 * b + 2.0], axis=0)
    ds = import_auto(_write(tmp_path / "h.h5", qx, qy))
    assert ds.metadata["q_grid"] == "per-pixel" and ds.metadata["map_mask_gaps"] is True
    m = map_from_datastruct(ds, "Qx", "Qy", "Intensity")
    assert m.metadata["gap_cells_blanked"] > 0
    mid = (m.y_axis > 0.3) & (m.y_axis < 1.8)
    assert np.isnan(m.z_grid[mid, :]).all()
    low = (m.y_axis < 0.06) & (m.y_axis > 0.01)
    assert np.isfinite(m.z_grid[low, :]).any()


def test_gap_mask_is_off_for_a_dataset_that_does_not_ask(tmp_path: Path) -> None:
    n = 8
    a, b = np.meshgrid(np.arange(n, dtype=float), np.arange(n, dtype=float))
    qx = np.concatenate([0.01 * a + 0.002 * b**2, 0.01 * a + 0.002 * b**2 + 2.0], axis=0)
    qy = np.concatenate([0.01 * b, 0.01 * b + 2.0], axis=0)
    ds = import_auto(_write(tmp_path / "i.h5", qx, qy))
    import dataclasses

    meta: dict[str, Any] = {k: v for k, v in ds.metadata.items() if k != "map_mask_gaps"}
    m = map_from_datastruct(dataclasses.replace(ds, metadata=meta), "Qx", "Qy", "Intensity")
    mid = (m.y_axis > 0.3) & (m.y_axis < 1.8)
    assert np.isfinite(m.z_grid[mid, :]).any()  # the old bridging, for scan-line maps


@pytest.mark.realdata
def test_vsans_panels_drop_their_3840_unpositioned_pixels(corpus_dir: Path) -> None:
    path = corpus_dir / "ncnr" / "sans" / "reductus_vsans_2d.h5"
    if not path.is_file():
        pytest.skip("reductus_vsans_2d.h5 not in the corpus")
    books = import_auto_sheets(path)
    assert [b.metadata["q_unpositioned_pixels"] for b in books] == [3840] * 8
    assert [b.metadata["q_grid"] for b in books] == ["per-pixel"] * 4 + ["regular"] * 4
    assert [b.metadata["q_unpositioned_with_counts"] for b in books] == [
        3617, 3710, 2496, 2501, 2051, 2124, 510, 371,
    ]
    assert all(b.values.shape[0] == 2304 for b in books)
    assert all((b.values[:, :2] != 0).any(axis=1).all() for b in books)
    assert max(b.metadata["q_grid_max_deviation_pixels"] for b in books[4:]) < 0.5
