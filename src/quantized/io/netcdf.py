"""NetCDF import (``.nc`` / ``.cdf``) — chromatography (ANDI/AIA) + generic.

NetCDF is a self-describing container, so this parser has two layers:

* a **reader** that normalizes both on-disk formats to a common view —
  NetCDF-3 "classic"/64-bit (magic ``CDF\\x01``/``\\x02``/``\\x05``) via
  ``scipy.io.netcdf_file``, and NetCDF-4 (HDF5-backed, magic ``\\x89HDF``) via
  ``h5py``. Both are existing quantized deps (no new dependency);
* an **interpreter** that recognizes the ANDI/AIA Chromatography convention
  (``total_intensity`` vs ``scan_acquisition_time`` = a TIC; or
  ``ordinate_values`` + sampling interval = a single-channel trace) and
  otherwise falls back to a generic "pick the monotonic coordinate as x, the
  rest as channels" heuristic.

Pure layer: ndarray/DataStruct in -> out. No fastapi/pydantic imports.
"""

from __future__ import annotations

import dataclasses
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, BinaryIO

import numpy as np

from quantized.datastruct import DataStruct
from quantized.heavy_import import heavy_imports
from quantized.io._cf_decode import cf_decode

__all__ = ["import_netcdf", "is_netcdf"]

_CDF_MAGICS = (b"CDF\x01", b"CDF\x02", b"CDF\x05")
_HDF5_MAGIC = b"\x89HDF"

# Hostile-input bound (security audit 2026-10-01): an HDF5 dataset that was
# never written reads back as its fill value, so a ~1 KB file can declare
# billions of elements and make ``obj[()]`` allocate them all. 2**26 float64
# elements is 512 MiB -- the upload cap's scale, far above any real 1-D trace.
MAX_DATASET_ELEMENTS = 1 << 26
# A compressed chunk is decompressed whole to read any element of it, and HDF5
# allows a chunk larger than its dataset (unlimited maxshape): a 2-element
# dataset can declare a multi-GiB chunk that a ~500 KB file inflates.
MAX_CHUNK_BYTES = 64 << 20
# The per-dataset caps do not add up across datasets: one NetCDF-4 file shares
# the HDF5 reader's whole-file element budget, over a bounded number of them.
MAX_DATASETS = 4096

_PURE_DIMENSION = "This is a netCDF dimension but not a netCDF variable"


@dataclass
class _Var:
    data: np.ndarray
    units: str = ""
    coordinate: bool = False  # the file declares it as a dimension's coordinate


@dataclass
class _NcData:
    variables: dict[str, _Var]
    attrs: dict[str, Any] = field(default_factory=dict)


def is_netcdf(path: Path) -> bool:
    """Sniff a file as NetCDF-3 (``CDF``) or NetCDF-4/HDF5 (``\\x89HDF``)."""
    with Path(path).open("rb") as fh:
        head = fh.read(4)
    return head in _CDF_MAGICS or head == _HDF5_MAGIC


def _as_str(value: Any) -> str:
    if isinstance(value, bytes):
        return value.decode("latin-1", "replace").strip()
    return str(value).strip()


class _ClampedReader:
    """A read-only file whose ``read(n)`` never asks for more than is left.

    scipy reads each header-declared size in one ``read(n)``, and a buffered
    read allocates ``n`` bytes up front: a 200-byte classic file declaring a
    200M-point variable allocated 1.6 GB before failing. A read past EOF
    returns only what is left anyway, so clamping changes no result."""

    def __init__(self, fh: BinaryIO, size: int) -> None:
        self._fh, self._size = fh, size

    def read(self, n: int = -1) -> bytes:
        if n >= 0:
            n = min(n, max(self._size - self._fh.tell(), 0))
        return self._fh.read(n)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._fh, name)


def _budgeted_netcdf3(netcdf_file: Any, file_size: int) -> Any:
    """``netcdf_file`` that checks each variable when its header entry is read,
    before its data is (scipy reads every variable on open, and many may name
    the same bytes of the file). A negative size is refused. Variables whose
    bytes add up to no more than the file holds are always read; past that
    they share the file's read budget."""
    with heavy_imports("h5py", "quantized.io._hdf5_walk"):
        from quantized.io._hdf5_walk import Budget  # noqa: PLC0415 (it imports this module)

    class Budgeted(netcdf_file):  # type: ignore[misc]
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            # __dict__: scipy records any other attribute as a file attribute
            self.__dict__.update(_qz_elements=0, _qz_bytes=0, _qz_count=0)
            super().__init__(*args, **kwargs)

        def _read_var(self) -> Any:
            out = super()._read_var()
            name, _dims, shape, _attrs, _typecode, itemsize = out[:6]
            self.__dict__["_qz_count"] += 1
            if self._qz_count > MAX_DATASETS:
                raise ValueError(
                    f"more than {MAX_DATASETS} variables; not read. Export fewer variables."
                )
            if shape and shape[0] is None:  # a record variable
                shape = (self._recs, *shape[1:])
            if any(n is None or n < 0 for n in shape):
                raise ValueError(f"variable {name!r} declares a negative or unset size; not read")
            size = math.prod(shape)
            # __dict__ again, for the same reason as in __init__
            self.__dict__["_qz_elements"] += max(size, (size * itemsize + 7) // 8)
            self.__dict__["_qz_bytes"] += size * itemsize
            if self._qz_bytes > file_size:
                Budget().take(name, self._qz_elements)
            return out

    return Budgeted


def _read_netcdf3(path: Path) -> _NcData:
    with heavy_imports("scipy.io"):
        from scipy.io import netcdf_file  # noqa: PLC0415

    with path.open("rb") as fh:
        size = path.stat().st_size
        f = _budgeted_netcdf3(netcdf_file, size)(_ClampedReader(fh, size), "r", mmap=False)
        try:
            variables = {}
            for name, var in f.variables.items():
                data = np.asarray(var[...])  # [:] fails on a scalar variable
                if data.dtype.kind in "fiu":
                    data = cf_decode(data, var._attributes, netcdf=True)  # noqa: SLF001
                variables[name] = _Var(
                    data, _as_str(getattr(var, "units", b"")), var.dimensions == (name,)
                )
            attrs = {k: _as_str(v) if isinstance(v, bytes) else v
                     for k, v in f._attributes.items()}  # noqa: SLF001 (scipy's public-in-practice map)
        finally:
            f.close()
    return _NcData(variables, attrs)


def _read_netcdf4(path: Path) -> _NcData:
    with heavy_imports("h5py", "quantized.io._hdf5_walk"):
        import h5py  # noqa: PLC0415

        from quantized.io._hdf5_walk import Budget  # noqa: PLC0415 (it imports this module)

    budget = Budget()
    datasets = 0
    variables: dict[str, _Var] = {}
    with h5py.File(path, "r") as h:
        def _collect(name: str, obj: Any) -> None:
            nonlocal datasets
            if not isinstance(obj, h5py.Dataset):
                return
            datasets += 1
            if datasets > MAX_DATASETS:
                raise ValueError(
                    f"more than {MAX_DATASETS} datasets; not read. Export fewer variables."
                )
            if obj.ndim <= 1:
                if _as_str(obj.attrs.get("NAME", "")).startswith(_PURE_DIMENSION):
                    return  # a bare netCDF-4 dimension: HDF5 bookkeeping, not data
                # Variable-length values (strings, sequences, also inside a compound)
                # have no size the header bounds: one fill value repeats for every
                # element. Only numbers are imported, so more than one is not read.
                if obj.dtype.hasobject and obj.size > 1:
                    return
                _check_dataset(name, obj)
                # a wide element counts as the float64 values it occupies
                budget.take(name, max(int(obj.size), (obj.size * obj.dtype.itemsize + 7) // 8))
                data = np.asarray(obj[()])
                if data.dtype.kind in "fiu":
                    data = cf_decode(data, obj.attrs, netcdf=True)
                key = name.rsplit("/", 1)[-1]
                if key in variables:  # the same name in another group: keep both
                    key = name
                units = _as_str(obj.attrs.get("units", ""))
                variables[key] = _Var(data, units, bool(obj.is_scale))

        h.visititems(_collect)
        attrs = {k: _as_str(v) if isinstance(v, bytes) else v for k, v in h.attrs.items()}
    return _NcData(variables, attrs)


def _check_dataset(name: str, obj: Any) -> None:
    """Refuse a dataset before reading it (security audit 2026-10-01).

    External raw storage and virtual datasets pull their bytes from OTHER
    files named inside this one -- any file the user can read, outside the
    import route's allowed roots. A declared size past the cap is a memory
    bomb (see ``MAX_DATASET_ELEMENTS``). Both fail closed."""
    if obj.external or obj.is_virtual:
        raise ValueError(f"variable {name!r} stores its data in another file; not read")
    if obj.size > MAX_DATASET_ELEMENTS:
        raise ValueError(
            f"variable {name!r} declares {obj.size} elements "
            f"(limit {MAX_DATASET_ELEMENTS}); not read"
        )
    if obj.chunks is not None:
        chunk_bytes = int(np.prod(obj.chunks, dtype=np.int64)) * obj.dtype.itemsize
        if chunk_bytes > MAX_CHUNK_BYTES:
            raise ValueError(
                f"variable {name!r} declares {chunk_bytes} bytes per storage chunk "
                f"(limit {MAX_CHUNK_BYTES}); not read"
            )
    # One element can be a whole sub-array or a long fixed string, so the
    # element count alone does not bound the read.
    nbytes = obj.size * obj.dtype.itemsize
    if nbytes > 8 * MAX_DATASET_ELEMENTS:
        raise ValueError(
            f"variable {name!r} declares {nbytes} bytes "
            f"(limit {8 * MAX_DATASET_ELEMENTS}); not read"
        )


def _numeric_1d(nc: _NcData) -> dict[str, _Var]:
    return {
        n: v for n, v in nc.variables.items()
        if v.data.ndim == 1 and v.data.size > 1 and v.data.dtype.kind in "fiu"
    }


def _is_monotonic(a: np.ndarray) -> bool:
    d = np.diff(a)
    return bool(np.all(d > 0) or np.all(d < 0))


def _is_time_axis(t: np.ndarray, shape: tuple[int, ...]) -> bool:
    """One finite, never-decreasing, advancing time per point: a variable that
    was declared but never written (fill values, zeros) is none."""
    if t.shape != shape or not np.all(np.isfinite(t)):
        return False
    return t.size < 2 or bool(np.all(np.diff(t) >= 0) and t[-1] > t[0])


def _andi_axes(
    nc: _NcData,
) -> tuple[np.ndarray, np.ndarray, str, str, str, str] | None:
    """Return (x, y, x_name, x_unit, y_label, y_unit) for ANDI/AIA, else None."""
    v = nc.variables
    # ANDI's global unit for every time in the file (seconds unless it says else).
    time_unit = _as_str(nc.attrs.get("retention_unit", "")) or "seconds"
    if "total_intensity" in v and "scan_acquisition_time" in v:
        t, tic = v["scan_acquisition_time"], v["total_intensity"]
        return (np.asarray(t.data, float), np.asarray(tic.data, float),
                "Retention Time", t.units or time_unit, "Total Intensity",
                tic.units or "counts")
    if "ordinate_values" in v:
        y = np.asarray(v["ordinate_values"].data, float)
        y_unit = v["ordinate_values"].units or _as_str(nc.attrs.get("detector_unit", ""))
        times = v.get("raw_data_retention")  # explicit times (non-uniform sampling)
        if times is not None and _is_time_axis(times.data, y.shape):
            x = np.asarray(times.data, float)
            return x, y, "Retention Time", time_unit, "Signal", y_unit
        interval = _attr_float(nc, "actual_sampling_interval")
        if interval is None:  # no time base: a point index, not "seconds"
            return np.arange(y.size, dtype=float), y, "Index", "", "Signal", y_unit
        delay = _attr_float(nc, "actual_delay_time", 0.0) or 0.0
        x = delay + np.arange(y.size) * interval
        return x, y, "Retention Time", time_unit, "Signal", y_unit
    return None


def _attr_float(nc: _NcData, key: str, default: float | None = None) -> float | None:
    if key in nc.attrs:
        try:
            return float(nc.attrs[key])
        except (TypeError, ValueError):
            return default
    if key in nc.variables and nc.variables[key].data.size == 1:
        return float(np.asarray(nc.variables[key].data).ravel()[0])
    return default


def import_netcdf(filepath: str | Path) -> DataStruct:
    """Import a NetCDF ``.nc``/``.cdf`` into a DataStruct.

    ANDI/AIA chromatography files yield the total-ion-current (or single
    detector) trace vs retention time; generic files use the monotonic
    coordinate variable as x and the remaining 1-D numeric variables as
    channels.
    """
    path = Path(filepath)
    with path.open("rb") as fh:
        magic = fh.read(4)
    if magic not in _CDF_MAGICS and magic != _HDF5_MAGIC:
        raise ValueError(f"not a NetCDF/HDF5 file (magic {magic!r}): {path.name}")
    try:
        nc = _read_netcdf3(path) if magic in _CDF_MAGICS else _read_netcdf4(path)
    except (IndexError, TypeError, KeyError, RuntimeError, OSError) as exc:
        # what scipy / h5py raise for a cut-off or damaged file
        raise ValueError(f"damaged or truncated NetCDF file ({exc}): {path.name}") from exc

    andi = _andi_axes(nc)
    if andi is not None:
        x, y, x_name, x_unit, y_label, y_unit = andi
        ds = _build(path, x, y[:, None], [y_label], [y_unit], x_name, x_unit, nc, "ANDI")
        times = nc.variables.get("raw_data_retention")
        if "total_intensity" in nc.variables or times is None:
            return ds
        if _is_time_axis(times.data, y.shape):
            return ds
        note = (
            "raw_data_retention was not used as the time axis: it does not hold one "
            "increasing time per point."
        )
        return dataclasses.replace(ds, metadata={**ds.metadata, "notes": [note]})

    numeric = _numeric_1d(nc)
    if not numeric:
        raise ValueError(f"no 1-D numeric variables to import: {path.name}")

    # x comes from the longest length that two or more variables share: a data
    # trace outweighs any number of short bounds / calibration arrays, and a
    # lone array (of any length) has nothing to be plotted against.
    sizes = [v.data.size for v in numeric.values()]
    n = max(sizes, key=lambda size: (sizes.count(size) > 1, size))
    names = [name for name, v in numeric.items() if v.data.size == n]
    monotonic = [name for name in names if _is_monotonic(numeric[name].data)]
    coords = [name for name in monotonic if numeric[name].coordinate]
    x_key = (coords or monotonic or names)[0]
    x = np.asarray(numeric[x_key].data, float)
    channels = [name for name in names if name != x_key]
    left_out = [name for name, v in numeric.items() if v.data.size != n]
    if not channels:  # a single variable: index it
        return _build(path, np.arange(x.size, dtype=float), x[:, None],
                      [_titlecase(x_key)], [numeric[x_key].units], "Index", "", nc, "generic")

    values = np.column_stack([numeric[n].data for n in channels])
    ds = _build(path, x, values, [_titlecase(n) for n in channels],
                [numeric[n].units for n in channels], _titlecase(x_key),
                numeric[x_key].units, nc, "generic")
    if not left_out:
        return ds
    note = f"Not imported (length differs from the {x.size}-point x axis): {', '.join(left_out)}."
    return dataclasses.replace(ds, metadata={**ds.metadata, "notes": [note]})


def _titlecase(name: str) -> str:
    return name.replace("_", " ").title()


def _build(
    path: Path, x: np.ndarray, values: np.ndarray, labels: list[str], units: list[str],
    x_name: str, x_unit: str, nc: _NcData, kind: str,
) -> DataStruct:
    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": "import_netcdf",
        "netcdf_kind": kind,
        "x_column_name": x_name,
        "x_column_unit": x_unit,
        "num_points": int(x.size),
    }
    for k in ("aia_template_revision", "netcdf_revision", "experiment_type", "title"):
        if k in nc.attrs:
            metadata[k] = nc.attrs[k]
    return DataStruct.create(x, values, labels=labels, units=units, metadata=metadata)
