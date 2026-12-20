"""canSAS / NXcanSAS ``SASdata`` import (io/_cansas.py): Q axis, errors and
resolution from the canSAS attributes, 2-D detector images as Qx/Qy maps.
Synthetic h5py files run in CI; the NCNR reductus files are ``realdata``."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import h5py
import numpy as np
import pytest

from quantized.io._cansas_meta import normalise_unit
from quantized.io.registry import import_auto, import_auto_sheets

N = 6
Q = np.linspace(0.01, 0.3, N)
I_ = 100.0 / (1.0 + (Q / 0.05) ** 2)
IDEV = 0.05 * I_


def _dset(g: h5py.Group, name: str, data: Any, **attrs: Any) -> h5py.Dataset:
    d = g.create_dataset(name, data=data)
    for k, v in attrs.items():
        d.attrs[k] = v
    return d


def _sasdata(
    f: h5py.File, path: str = "sasentry1/sasdata", *, shape_attrs: dict[str, Any] | None = None
) -> h5py.Group:
    g = f.create_group(path)
    g.attrs["canSAS_class"] = "SASdata"
    g.attrs["NX_class"] = "NXdata"
    g.attrs["signal"] = "I"
    for k, v in (shape_attrs or {"I_axes": "Q", "Q_indices": "0"}).items():
        g.attrs[k] = v
    return g


def _entry(f: h5py.File, name: str = "sasentry1") -> h5py.Group:
    e = f.require_group(name)
    e.attrs["canSAS_class"] = "SASentry"
    _dset(e, "title", np.array([b"My sample    "], dtype=object))
    _dset(e, "run", np.array([b"R42"], dtype=object))
    s = e.create_group("sassample")
    s.attrs["canSAS_class"] = "SASsample"
    _dset(s, "name", np.array([b"Sample A"], dtype=object))
    src = e.create_group("sasinstrument/sassource")
    src.attrs["canSAS_class"] = "SASsource"
    _dset(src, "incident_wavelength", np.array([4.75], dtype=np.float32), units="A")
    _dset(src, "radiation", np.array([b"Reactor Neutron Source"], dtype=object))
    return e


def _oned(path: Path, *, q_unit: bytes | str = b"1/angstrom", res: Any = "Qdev") -> Path:
    with h5py.File(path, "w") as f:
        _entry(f)
        g = _sasdata(f)
        _dset(g, "I", I_, uncertainties=b"Idev", units=b"1/cm")
        _dset(g, "Idev", IDEV, units=b"1/cm")
        names = [res] if isinstance(res, str) else list(res)
        _dset(g, "Q", Q, resolutions=",".join(names), units=q_unit)
        for k, name in enumerate(names):
            _dset(g, name, Q * (0.1 + k), units=q_unit)
        _dset(g, "Qmean", Q * 1.01, units=q_unit)
    return path


# --- 1-D ---------------------------------------------------------------------


def test_one_d_has_q_axis_errors_resolution_and_roles(tmp_path: Path) -> None:
    ds = import_auto(_oned(tmp_path / "a.h5"))
    assert np.allclose(ds.time, Q)
    assert ds.metadata["x_column_name"] == "Q"
    assert ds.metadata["x_column_unit"] == "Å⁻¹"
    assert ds.labels == ("I", "Idev", "Qdev", "Qmean")
    assert ds.units == ("1/cm", "1/cm", "Å⁻¹", "Å⁻¹")
    assert np.allclose(ds.values[:, 0], I_) and np.allclose(ds.values[:, 1], IDEV)
    roles = ds.metadata["error_roles"]
    assert {"channel": 1, "target": 0, "axis": "y", "side": "both"} in roles
    assert {"channel": 2, "target": -1, "axis": "x", "side": "both"} in roles
    assert ds.metadata["error_channels"] == {0: 1}
    assert ds.metadata["default_value_channels"] == [0]  # Qmean stays in the sheet only
    assert ds.metadata["technique"] == "sans"


def test_one_d_entry_metadata(tmp_path: Path) -> None:
    md = import_auto(_oned(tmp_path / "a.h5")).metadata
    assert md["title"] == "My sample" and md["sample_name"] == "Sample A" and md["run"] == "R42"
    assert md["wavelength"] == 4.75 and md["wavelength_unit"] == "Å"
    assert md["probe"] == "Reactor Neutron Source"


def test_slit_smearing_widths_are_two_plain_columns_not_an_error(tmp_path: Path) -> None:
    ds = import_auto(_oned(tmp_path / "u.h5", res=("dQl", "dQw")))
    assert ds.labels == ("I", "Idev", "dQl", "dQw", "Qmean")
    assert ds.metadata["error_roles"] == [{"channel": 1, "target": 0, "axis": "y", "side": "both"}]


def test_inverse_nm_stays_inverse_nm(tmp_path: Path) -> None:
    ds = import_auto(_oned(tmp_path / "nm.h5", q_unit="1/nm"))
    assert ds.metadata["x_column_unit"] == "nm⁻¹"
    assert ds.units[2] == "nm⁻¹"
    assert np.allclose(ds.time, Q)  # never converted


@pytest.mark.parametrize(
    ("raw", "want"),
    [
        ("1/angstrom", "Å⁻¹"), ("1/A", "Å⁻¹"), ("A-1", "Å⁻¹"), ("1/Å", "Å⁻¹"),
        ("1/nm", "nm⁻¹"), ("nm^-1", "nm⁻¹"), ("1/cm", "1/cm"), ("A", "Å"), ("mm", "mm"),
    ],
)
def test_unit_spelling(raw: str, want: str) -> None:
    assert normalise_unit(raw) == want


def test_attribute_variants_and_a_group_that_is_not_called_sasdata(tmp_path: Path) -> None:
    """Names as an array of bytes, plain ``axes`` instead of ``I_axes``, no
    sasentry naming, no canSAS_class (only the canSAS Q_indices marks it)."""
    p = tmp_path / "v.h5"
    with h5py.File(p, "w") as f:
        g = f.create_group("scan7/reduced")
        g.attrs["NX_class"] = "NXdata"
        g.attrs["signal"] = np.bytes_(b"I")
        g.attrs["axes"] = np.array([b"Q"])
        g.attrs["Q_indices"] = np.array([0])
        _dset(g, "I", I_, uncertainties=np.array([b"Idev"]), units="1/cm")
        _dset(g, "Idev", IDEV, units="1/cm")
        _dset(g, "Q", Q, units="1/A")
    ds = import_auto(p)
    assert np.allclose(ds.time, Q) and ds.metadata["x_column_unit"] == "Å⁻¹"
    assert ds.labels == ("I", "Idev")
    assert ds.metadata["technique"] == "sans"
    assert ds.metadata["sheet_name"] == "1-D, 6 points (reduced)"


def test_missing_uncertainties_attribute_uses_the_conventional_name(tmp_path: Path) -> None:
    p = tmp_path / "m.h5"
    with h5py.File(p, "w") as f:
        g = _sasdata(f)
        _dset(g, "I", I_, units="1/cm")
        _dset(g, "Idev", IDEV, units="1/cm")
        _dset(g, "Q", Q, units="1/nm")
    ds = import_auto(p)
    assert ds.labels == ("I", "Idev")
    assert ds.metadata["error_channels"] == {0: 1}


def test_no_uncertainties_at_all_is_just_q_and_i(tmp_path: Path) -> None:
    p = tmp_path / "n.h5"
    with h5py.File(p, "w") as f:
        g = _sasdata(f)
        _dset(g, "I", I_, units="arbitrary")
        _dset(g, "Q", Q, units="1/angstrom")
    ds = import_auto(p)
    assert ds.labels == ("I",) and "error_roles" not in ds.metadata


def test_error_in_another_unit_is_kept_but_not_bound(tmp_path: Path) -> None:
    p = tmp_path / "u.h5"
    with h5py.File(p, "w") as f:
        g = _sasdata(f)
        _dset(g, "I", I_, uncertainties="Idev", units="1/cm")
        _dset(g, "Idev", IDEV, units="1/m")
        _dset(g, "Q", Q, units="1/angstrom")
    ds = import_auto(p)
    assert "error_roles" not in ds.metadata
    assert any("not the signal's" in n for n in ds.metadata["notes"])


def test_unreadable_canSAS_falls_back_with_a_reason(tmp_path: Path) -> None:
    """No Q dataset: the old NXdata path still imports I, and the note says why."""
    p = tmp_path / "x.h5"
    with h5py.File(p, "w") as f:
        g = _sasdata(f)
        _dset(g, "I", I_)
    ds = import_auto(p)
    assert ds.labels == ("I",)
    assert any("SASdata" in n and "read as a plain NXdata" in n for n in ds.metadata["notes"])
    assert "cansas" not in ds.metadata and ds.metadata["technique"] == "generic"


def test_unimported_datasets_are_named(tmp_path: Path) -> None:
    p = _oned(tmp_path / "o.h5")
    with h5py.File(p, "a") as f:
        _dset(f["sasentry1/sasdata"], "Other", np.arange(3.0))
    notes = import_auto(p).metadata["notes"]
    assert any("'Other'" in n and "not imported" in n for n in notes)


def test_plain_nexus_axes_is_not_taken_over(tmp_path: Path) -> None:
    """An NXdata with signal I and axes Q but no canSAS marker is plain NeXus."""
    p = tmp_path / "plain.h5"
    with h5py.File(p, "w") as f:
        g = f.create_group("entry/data")
        g.attrs["NX_class"] = "NXdata"
        g.attrs["signal"] = "I"
        g.attrs["axes"] = "Q"
        _dset(g, "I", I_)
        _dset(g, "Q", Q)
    ds = import_auto(p)
    assert "cansas" not in ds.metadata and ds.metadata["technique"] == "generic"
    assert np.allclose(ds.time, Q)


# --- 2-D ---------------------------------------------------------------------


def _twod(path: Path, qx: Any, qy: Any, *, layout: str = "first", extra: bool = True) -> Path:
    ny, nx = np.asarray(qx).shape
    z = np.arange(ny * nx, dtype=float).reshape(ny, nx) + 1.0
    with h5py.File(path, "w") as f:
        _entry(f)
        g = _sasdata(f, shape_attrs={"I_axes": "Q,Q", "Q_indices": "0,1"})
        _dset(g, "I", z, uncertainties="Idev", units="1/cm")
        _dset(g, "Idev", np.sqrt(z), units="1/cm")
        if layout == "first":
            _dset(g, "Q", np.stack([qx, qy]), units="1/angstrom", resolutions="Qdev")
            _dset(g, "Qdev", np.stack([qx * 0.1, qy * 0.1]), units="1/A")
        elif layout == "last":
            _dset(g, "Q", np.stack([qx, qy], axis=-1), units="1/angstrom")
        else:
            _dset(g, "Qx", qx, units="1/angstrom")
            _dset(g, "Qy", qy, units="1/angstrom")
        if extra:
            _dset(g, "ShadowFactor", np.ones((ny, nx)))
    return path


def _grid(ny: int = 4, nx: int = 5) -> tuple[np.ndarray, np.ndarray]:
    xs = np.linspace(-0.2, 0.2, nx)
    ys = np.linspace(-0.1, 0.1, ny)
    return np.meshgrid(xs, ys, indexing="xy")


@pytest.mark.parametrize("layout", ["first", "last", "separate"])
def test_separable_grid_gets_real_qx_qy_axes(tmp_path: Path, layout: str) -> None:
    qx, qy = _grid()
    ds = import_auto(_twod(tmp_path / "m.h5", qx, qy, layout=layout))
    md = ds.metadata
    assert md["is2D"] is True and md["map_shape"] == [4, 5] and md["map_grid"] == "native"
    assert md["q_grid"] == "regular"
    assert ds.labels[:3] == ("Qx", "Qy", "Intensity")
    assert ds.units[:3] == ("Å⁻¹", "Å⁻¹", "1/cm")
    assert np.allclose(ds.values[:5, 0], qx[0]) and np.allclose(ds.values[::5, 1], qy[:, 0])
    assert ds.values[:, 2].tolist() == list(np.arange(1.0, 21.0))
    assert "Idev" in ds.labels and "ShadowFactor" in ds.labels
    assert md["technique"] == "generic"  # a detector image is not an I(Q) curve


def test_slightly_tilted_grid_is_regular_within_half_a_pixel(tmp_path: Path) -> None:
    qx, qy = _grid(6, 8)
    pitch = qx[0, 1] - qx[0, 0]
    qx = qx + 0.2 * pitch * np.linspace(-1, 1, 6)[:, None]  # +-0.2 pixel
    ds = import_auto(_twod(tmp_path / "t.h5", qx, qy))
    assert ds.metadata["q_grid"] == "regular"
    assert 0 < ds.metadata["q_grid_max_deviation_pixels"] <= 0.5


def test_qx_along_the_rows_is_transposed_into_the_contract(tmp_path: Path) -> None:
    qx, qy = _grid(4, 5)
    ds = import_auto(_twod(tmp_path / "r.h5", qx.T, qy.T))
    # Q[0] now varies down the rows: the grid is transposed so X is still Qx.
    assert ds.metadata["q_grid"] == "regular" and ds.metadata["q_grid_transposed"] is True
    assert ds.metadata["map_shape"] == [4, 5]


def test_curved_grid_keeps_every_pixels_own_q(tmp_path: Path) -> None:
    qx, qy = _grid(4, 5)
    qx = qx + 0.5 * qy  # tilted by far more than a pixel
    ds = import_auto(_twod(tmp_path / "c.h5", qx, qy))
    md = ds.metadata
    assert md["q_grid"] == "per-pixel" and md["is2D"] is True and "map_grid" not in md
    assert np.allclose(ds.values[:, 0], qx.ravel()) and np.allclose(ds.values[:, 1], qy.ravel())
    assert any("curved or tilted" in n for n in md["notes"])


def test_each_panel_is_its_own_sheet_with_its_own_name(tmp_path: Path) -> None:
    p = tmp_path / "panels.h5"
    qx, qy = _grid(3, 4)
    z = np.ones((3, 4))
    with h5py.File(p, "w") as f:
        _entry(f)
        for k in range(3):
            attrs = {"I_axes": "Q,Q", "Q_indices": "0,1"}
            g = _sasdata(f, f"sasentry1/sasdata{k}", shape_attrs=attrs)
            _dset(g, "I", z * (k + 1), units="1/cm")
            _dset(g, "Q", np.stack([qx, qy]), units="1/angstrom")
    books = import_auto_sheets(p)
    names = [b.metadata["sheet_name"] for b in books]
    assert len(books) == 3 and len(set(names)) == 3
    assert [b.values[0, 2] for b in books] == [1.0, 2.0, 3.0]


def test_a_2d_grid_with_no_q_is_not_silently_dropped(tmp_path: Path) -> None:
    p = tmp_path / "noq.h5"
    with h5py.File(p, "w") as f:
        g = _sasdata(f, shape_attrs={"I_axes": "Q,Q"})
        _dset(g, "I", np.ones((3, 4)))
    ds = import_auto(p)
    assert ds.labels[2] == "Intensity"
    assert any("no Q" in n for n in ds.metadata["notes"])


# --- the NCNR reductus corpus (local only) ----------------------------------

SANS = ("reductus_sans_ng6_1d", "reductus_usans_1d", "reductus_vsans_1d")


@pytest.mark.realdata
@pytest.mark.parametrize("stem", SANS)
def test_reductus_1d_matches_h5py_element_by_element(corpus_dir: Path, stem: str) -> None:
    path = corpus_dir / "ncnr" / "sans" / f"{stem}.h5"
    if not path.is_file():
        pytest.skip(f"{path.name} not in the corpus")
    ds = import_auto(path)
    with h5py.File(path) as h:
        g = h["sasentry1/sasdata"]
        assert np.array_equal(ds.time, g["Q"][()].astype(float))
        for label in ds.labels:
            col = ds.values[:, ds.labels.index(label)]
            assert np.array_equal(col, g[label][()].astype(float))
    assert ds.metadata["x_column_unit"] == "Å⁻¹" and ds.units[:2] == ("1/cm", "1/cm")
    assert ds.metadata["technique"] == "sans"
    assert {"channel": 1, "target": 0, "axis": "y", "side": "both"} in ds.metadata["error_roles"]


@pytest.mark.realdata
@pytest.mark.parametrize("stem", ["reductus_sans_ng6_2d", "reductus_vsans_2d"])
def test_reductus_2d_matches_h5py_element_by_element(corpus_dir: Path, stem: str) -> None:
    path = corpus_dir / "ncnr" / "sans" / f"{stem}.h5"
    if not path.is_file():
        pytest.skip(f"{path.name} not in the corpus")
    books = import_auto_sheets(path)
    with h5py.File(path) as h:
        groups = [h["sasentry1"][k] for k in sorted(h["sasentry1"]) if k.startswith("sasdata")]
        assert len(books) == len(groups)
        for b, g in zip(books, groups, strict=True):
            q = g["Q"][()].astype(float)
            assert np.array_equal(b.values[:, b.labels.index("Intensity")], g["I"][()].ravel())
            assert np.array_equal(b.values[:, b.labels.index("Idev")], g["Idev"][()].ravel())
            if b.metadata["q_grid"] == "per-pixel":
                assert np.array_equal(b.values[:, 0], q[0].ravel())
                assert np.array_equal(b.values[:, 1], q[1].ravel())
            else:  # a real axis: every pixel within half a pitch of it
                ny, nx = b.metadata["map_shape"]
                pitch = abs(q[0][0, 1] - q[0][0, 0])
                assert np.abs(b.values[:, 0].reshape(ny, nx) - q[0]).max() < 0.5 * pitch


def test_two_entries_with_the_same_group_name_stay_distinguishable(tmp_path: Path) -> None:
    p = tmp_path / "two.h5"
    with h5py.File(p, "w") as f:
        for e in ("sasentry1", "sasentry2"):
            _entry(f, e)
            g = _sasdata(f, f"{e}/sasdata")
            _dset(g, "I", I_, units="1/cm")
            _dset(g, "Q", Q, units="1/angstrom")
    names = [b.metadata["sheet_name"] for b in import_auto_sheets(p)]
    assert names == [
        "1-D, 6 points (sasdata, sasentry1)",
        "1-D, 6 points (sasdata, sasentry2)",
    ]
