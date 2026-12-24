"""Audit 2 regressions: NetCDF / HDF5 packing, variable selection, damage."""

from pathlib import Path

import h5py
import numpy as np
import pytest
from scipy.io import netcdf_file

from quantized.io.hdf5_read import import_hdf5
from quantized.io.netcdf import import_netcdf


def _nc3(path: Path, variables: dict, attrs: dict | None = None) -> Path:
    with netcdf_file(path, "w") as f:
        for key, value in (attrs or {}).items():
            setattr(f, key, value)
        for name, (data, dtype, extra) in variables.items():
            dim = f"d{len(data)}"
            if dim not in f.dimensions:
                f.createDimension(dim, len(data))
            var = f.createVariable(name, dtype, (dim,))
            var[:] = data
            for key, value in extra.items():
                setattr(var, key, value)
    return path


def test_cf_packing_is_applied(tmp_path: Path) -> None:
    packed = {"scale_factor": 0.1, "add_offset": 273.0, "_FillValue": np.int16(-999)}
    ds = import_netcdf(_nc3(tmp_path / "a.nc", {
        "t": ([0, 1, 2], "d", {}),
        "temp": ([100, 200, -999], "h", packed),
        "raw": ([1.0, 9.969209968386869e36, 3.0], "d", {}),
    }))
    np.testing.assert_allclose(ds.values[:, 0], [283.0, 293.0, np.nan])
    np.testing.assert_allclose(ds.values[:, 1], [1.0, np.nan, 3.0])


def test_hdf5_cf_packing_is_applied(tmp_path: Path) -> None:
    with h5py.File(tmp_path / "a.h5", "w") as h:
        d = h.create_dataset("v", data=np.array([100, 200, -999], "i2"))
        d.attrs["scale_factor"] = 0.1
        d.attrs["_FillValue"] = -999
    np.testing.assert_allclose(import_hdf5(tmp_path / "a.h5").values[:, 0], [10.0, 20.0, np.nan])


def test_short_first_variable_does_not_drop_the_data(tmp_path: Path) -> None:
    ds = import_netcdf(_nc3(tmp_path / "a.nc", {
        "levels": ([1, 2], "d", {}),
        "time": ([0, 1, 2], "d", {}),
        "signal": ([5, 4, 9], "d", {}),
    }))
    np.testing.assert_array_equal(ds.time, [0, 1, 2])
    np.testing.assert_array_equal(ds.values[:, 0], [5, 4, 9])
    assert "levels" in ds.metadata["notes"][0]


def test_netcdf4_same_names_and_bare_dimensions(tmp_path: Path) -> None:
    with h5py.File(tmp_path / "a.nc", "w") as h:
        for group, k in (("a", 1), ("b", 10)):
            h[f"{group}/time"] = np.arange(3.0) * k
            h[f"{group}/signal"] = np.arange(3.0) + k
        dim = h.create_dataset("pix", data=np.zeros(3, ">f4"))
        dim.make_scale("This is a netCDF dimension but not a netCDF variable.         3")
    ds = import_netcdf(tmp_path / "a.nc")
    assert ds.values.shape[1] == 3  # a/time is x; a/signal, b/signal, b/time kept
    assert "Pix" not in ds.labels


def test_netcdf4_prefers_the_coordinate_variable(tmp_path: Path) -> None:
    with h5py.File(tmp_path / "a.nc", "w") as h:
        h["absorbance"] = [0.1, 0.2, 0.3]
        h.create_dataset("wavelength", data=[500.0, 501.0, 502.0]).make_scale("wavelength")
    ds = import_netcdf(tmp_path / "a.nc")
    np.testing.assert_array_equal(ds.time, [500, 501, 502])


def test_andi_units_and_explicit_times(tmp_path: Path) -> None:
    ds = import_netcdf(_nc3(
        tmp_path / "a.cdf",
        {"ordinate_values": ([1, 2, 3], "d", {}), "raw_data_retention": ([0, 1, 5], "d", {})},
        {"retention_unit": "minutes", "detector_unit": "Volts", "actual_sampling_interval": 1.0},
    ))
    np.testing.assert_array_equal(ds.time, [0, 1, 5])
    assert ds.metadata["x_column_unit"] == "minutes"
    assert ds.units == ("Volts",)


def test_andi_without_a_time_base_is_an_index(tmp_path: Path) -> None:
    ds = import_netcdf(_nc3(tmp_path / "a.cdf", {"ordinate_values": ([1, 2, 3], "d", {})}))
    assert (ds.metadata["x_column_name"], ds.metadata["x_column_unit"]) == ("Index", "")


@pytest.mark.parametrize("keep", [10, 40, -8])
def test_truncated_netcdf_is_a_value_error(tmp_path: Path, keep: int) -> None:
    good = _nc3(tmp_path / "a.nc", {"t": ([0, 1, 2], "d", {}), "v": ([1, 2, 3], "d", {})})
    bad = tmp_path / "bad.nc"
    bad.write_bytes(good.read_bytes()[:keep])
    with pytest.raises(ValueError):
        import_netcdf(bad)


@pytest.mark.parametrize("size", [2, 3])
def test_short_auxiliary_arrays_do_not_outvote_the_data(tmp_path: Path, size: int) -> None:
    aux = {f"cal_{k}": (list(range(1, size + 1)), "d", {}) for k in "abc"}
    ds = import_netcdf(_nc3(tmp_path / "a.nc", {
        "time": (np.arange(100.0), "d", {"units": "s"}),
        "signal": (np.sin(np.arange(100.0)), "d", {}),
        **aux,
    }))
    assert (ds.metadata["x_column_name"], ds.metadata["x_column_unit"]) == ("Time", "s")
    assert (ds.labels, ds.time.size) == (("Signal",), 100)
    assert all(name in ds.metadata["notes"][0] for name in aux)


def test_non_monotonic_data_beats_monotonic_auxiliaries(tmp_path: Path) -> None:
    loop = np.cos(np.arange(100.0) / 10)
    ds = import_netcdf(_nc3(tmp_path / "a.nc", {
        "field": (loop, "d", {}), "moment": (loop * 2, "d", {}),
        "cal_a": ([1, 2, 3], "d", {}), "cal_b": ([1, 2, 3], "d", {}),
        "cal_c": ([1, 2, 3], "d", {}),
    }))
    assert (ds.metadata["x_column_name"], ds.labels, ds.time.size) == ("Field", ("Moment",), 100)


@pytest.mark.parametrize("fill", [9.969209968386869e36, 0.0])
def test_andi_unwritten_retention_is_not_the_time_axis(tmp_path: Path, fill: float) -> None:
    ds = import_netcdf(_nc3(
        tmp_path / "a.cdf",
        {"ordinate_values": ([1, 2, 3], "d", {}),
         "raw_data_retention": ([fill] * 3, "d", {})},
        {"actual_sampling_interval": 0.5, "actual_delay_time": 1.0},
    ))
    np.testing.assert_allclose(ds.time, [1.0, 1.5, 2.0])
    assert "raw_data_retention" in ds.metadata["notes"][0]


def test_andi_scalar_variables(tmp_path: Path) -> None:
    path = tmp_path / "a.cdf"
    with netcdf_file(path, "w") as f:
        f.createDimension("point_number", 3)
        f.createVariable("ordinate_values", "d", ("point_number",))[:] = [1, 2, 3]
        for name, value in (("actual_sampling_interval", 0.5), ("actual_delay_time", 1.0)):
            f.createVariable(name, "f", ())[...] = value
    ds = import_netcdf(path)
    np.testing.assert_allclose(ds.time, [1.0, 1.5, 2.0])
    assert ds.metadata["x_column_name"] == "Retention Time"
